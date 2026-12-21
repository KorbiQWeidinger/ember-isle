import { MathUtils } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const { sin, cos, atan2, acos, hypot } = Math;
const { lerp, smoothstep, clamp, damp } = MathUtils;
const TAU = 2 * Math.PI;

// Solve in the fox's sagittal plane, measuring angles from straight down
// toward +Z. Positive rotations around Three's X axis go the other way.
function leg(node, front, side) {
  const upper = node((front ? "Fore" : "Hind") + side);
  const lower = node((front ? "Elbow" : "Knee") + side);
  const ankle = node((front ? "Wrist" : "Hock") + side);
  const paw = node((front ? "PawF" : "PawH") + side);
  const a = lower.position.length();
  const b = ankle.position.length();
  const c = paw.position.length();
  const angle = ({ y, z }) => atan2(z, -y);
  const restA = angle(lower.position);
  const restB = angle(ankle.position);
  const restC = angle(paw.position);
  const hip = upper.position.clone();
  const foot = hip.clone().add(lower.position).add(ankle.position).add(paw.position);
  const bend = front ? -1 : 1;

  function plant(rise, reach, fold, toe, bob, pitch) {
    // Remove torso motion and the last segment to find the wrist/hock target.
    const end = restC - fold;
    const y = foot.y + rise - bob - hip.y * cos(pitch) + hip.z * sin(pitch) + c * cos(end);
    const z = foot.z + reach - hip.y * sin(pitch) - hip.z * cos(pitch) - c * sin(end);
    const distance = hypot(y, z);
    // The shoulder blade slides down the rib cage at full extension.
    const slide = Math.min(0, a + b - distance - 0.001);
    upper.position.y = hip.y + slide * cos(pitch);
    upper.position.z = hip.z - slide * sin(pitch);
    const dy = y - slide;
    const d = hypot(dy, z);
    const axis = atan2(z, -dy);
    const joint = (u, v) => acos(clamp((d * d + u * u - v * v) / (2 * d * u), -1, 1));
    const thigh = restA - axis - bend * joint(a, b);
    const shin = restB - axis + bend * joint(b, a);
    upper.rotation.x = thigh - pitch;
    lower.rotation.x = shin - thigh;
    ankle.rotation.x = fold - shin;
    paw.rotation.x = toe - fold;
  }

  return function step(phase, stride, move, run, air, jump, bob, pitch) {
    // Four evenly spaced footfalls at a walk. At speed the hind pair
    // leads, then the fore pair catches the body before a suspended beat.
    const start = (front ? lerp(0.25, 0.36, run) : 0) +
      (side === "R" ? lerp(0.5, 0.12, run) : 0);
    const t = (phase + 1 - start) % 1;
    const stance = lerp(0.57, 0.30, run);
    const swing = Math.max(0, (t - stance) / (1 - stance));
    // Linear travel against player velocity on the ground. Ease the paw
    // through its recovery arc with matching velocity at both ends.
    const reach = stride * (stance / 2 - t + smoothstep(swing, 0, 1));
    const lift = sin(Math.PI * swing) ** 2 * move;
    const rise = lift * lerp(0.14, 0.26, run);
    const extend = front ? smoothstep(jump, 0.16, 0.62) : 1 - smoothstep(jump, 0.45, 0.9);
    const lead = side === "L" ? 0.075 : -0.075;
    const leap = front ? 0.12 + 0.34 * extend + lead : -0.19 - 0.45 * extend - lead;
    const fold = lerp(lift * (front ? 0.95 : 0.45), front ? 1.15 - extend : 0.85 + 0.4 * extend, air);
    plant(lerp(rise, 0.32 - (front ? 0.12 : 0.025) * extend, air), lerp(reach, leap, air),
      fold, lerp(lift * (1 - swing), 0.85 - 0.55 * extend, air), bob, pitch);
  };
}

export async function loadCharacter(url = "./fox.glb") {
  const { scene: root } = await new GLTFLoader().loadAsync(url);
  root.traverse((object) => {
    if (object.isMesh) object.castShadow = true;
  });
  const node = (name) => {
    const pivot = root.getObjectByName(name);
    if (!pivot) throw new Error(`Missing fox pivot: ${name}`);
    return pivot;
  };
  const body = node("Body");
  const height = body.position.y;
  const neck = node("Neck");
  const head = node("Head");
  const ears = [node("EarL"), node("EarR")];
  const tail = ["Tail", "TailMid", "TailTip"].map(node);
  const legs = ["L", "R"].flatMap(side => [leg(node, true, side), leg(node, false, side)]);
  let time = 0;
  let phase = 0;
  let turn = 0;
  let landing = 1;
  let jumping = false;

  // Translation (including the ballistic arc) and heading belong to main.
  function update(dt, speed = 0, turnRate = 0, jump = 0) {
    time += dt;
    turn = damp(turn, clamp(turnRate / 5, -1, 1), 9, dt);
    landing = jumping && !jump ? 0 : landing + dt;
    jumping = jump > 0;
    const recoil = sin(Math.PI * Math.min(1, landing / 0.22)) ** 2;
    const air = smoothstep(jump, 0, 0.22) * (1 - smoothstep(jump, 0.74, 1));
    const move = Math.min(1, speed / 0.8);
    const run = smoothstep(speed, 1.5, 4.6);
    const stride = lerp(1, 2.22, run);
    // Shorter steps at low stick deflection keep the stance speed matched.
    if (move > 0) phase = (phase + dt * speed / (stride * move)) % 1;

    const cycle = phase * TAU;
    const bound = cos(cycle + 0.8);
    const breath = sin(time * 2.5);
    const idle = (1 - move) * (1 - air);
    const walkBob = -0.043 + 0.018 * cos(2 * cycle - 0.45);
    const bob = lerp(walkBob, -0.044 + 0.085 * bound, run) * move * (1 - air)
      + 0.008 * breath * idle - 0.105 * recoil;
    const pitch = lerp(0.085 * sin(cycle - 1.85) * run, -0.32 * cos(Math.PI * jump), air)
      + 0.04 * recoil;
    body.position.y = height + bob;
    body.rotation.x = pitch;
    for (const step of legs) step(phase, stride * move, move, run, air, jump, bob, pitch);

    neck.rotation.set(0.13 * run + 0.015 * breath - pitch * 0.45, turn * 0.17, -turn * 0.16);
    head.rotation.set(-0.09 * run - pitch * 0.36 + bob * 0.35,
      idle * 0.27 * sin(time * 0.82) + turn * 0.16, idle * 0.05 * sin(time * 1.4));
    ears.forEach((ear, i) => {
      const flick = Math.max(0, cos(time * 1.8 + i * 0.47)) ** 36;
      ear.rotation.x = -0.35 * run - 0.23 * air - 0.28 * flick;
    });
    tail.forEach((part, i) => {
      const sway = lerp(sin(time * 2 - i * 0.7), sin(cycle - i * 0.6) * 0.55, move);
      part.rotation.y = 0.19 * sway + turn * 0.22;
      part.rotation.x = (i === 0 ? 0.36 * run + 0.38 * air : 0.04)
        + 0.05 * sin(time * 3 - i) + 0.095 * move * sin(cycle - i * 0.9);
    });
  }

  return { root, update };
}
