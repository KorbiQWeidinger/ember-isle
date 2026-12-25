// The camera behind her. In a house it looks in from the front, over the walls that are taken away for it.
// While people talk it comes a little closer and takes them both into the picture.
import * as THREE from "three";
import { BEHIND, createSwing } from "../boss/camera.js";

const { clamp, lerp } = THREE.MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const near = (rate, dt) => 1 - Math.exp(-rate * dt);

export function createCamera(camera, place) {
  const target = new THREE.Vector3();
  const seat = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const swing = createSwing(camera, place);
  const aside = new THREE.Vector2(); // m the middle of the picture lies beside her, towards a wolf
  let foe = null; // the wolf it looks at
  const led = { from: new THREE.Vector3(), at: new THREE.Vector3() };
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let yaw = 0;
  let pitch = 0.2;
  let dist = 4.4;
  let short = 1;
  let raised = 0; // m, where the ground rises behind her
  let scene = null;
  let lead = 0;
  let trauma = 0;
  let time = 0;

  /** How much higher it has to be to look down over the ground behind her, which may be a flight of stairs. */
  function rise() {
    let most = 0;
    if (!place.houses.inside) for (const k of [0.35, 0.6, 0.8, 1]) {
      const ground = place.top(lerp(target.x, seat.x, k), lerp(target.z, seat.z, k));
      if (ground < target.y + 3) most = Math.max(most, (ground + 0.85 - lerp(target.y, seat.y, k)) / k); // a cliff is a wall, not a slope
    }
    return Math.min(most, 3.2);
  }

  /** Stays with one wolf until it is beaten or gone, or another is much nearer. */
  function choose(wolves, { pos }) {
    const far = (wolf) => Math.hypot(wolf.pos.x - pos.x, wolf.pos.z - pos.z);
    if (foe && (!wolves.includes(foe) || far(foe) > 12)) foe = null;
    const nearest = wolves.reduce((a, b) => (a && far(a) < far(b) ? a : b), null);
    if (nearest && far(nearest) < (foe ? far(foe) - 2 : 9)) foe = nearest;
    return foe;
  }

  return {
    get yaw() {
      return yaw;
    },
    place(player, turn = player.heading + Math.PI) {
      yaw = turn;
      pitch = place.houses.inside ? 0.62 : 0.2;
      dist = place.houses.inside ? 6.4 : BEHIND.hero;
      target.set(player.pos.x, player.ground + 0.95, player.pos.z);
      seat.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(target);
      raised = rise();
      seat.y += raised;
      short = place.houses.inside ? 1 : place.clearView(target, seat);
      scene = foe = null;
      aside.set(0, 0);
      lead = 0;
    },
    /** The story shows something, see the camera of the final fight. */
    show(next, cut = false) {
      if (next && (cut || !scene)) {
        led.from.copy(cut ? next.from : camera.position);
        if (cut) led.at.copy(next.at);
        else led.at.copy(camera.position).addScaledVector(camera.getWorldDirection(aim), 5);
        lead = 1;
      }
      scene = next;
    },
    shake(power, at) {
      const far = at ? Math.hypot(at.x - target.x, (at.z ?? 0) - target.z) : 0;
      trauma = Math.min(1, trauma + power * clamp(1.4 - far / 12, 0.15, 1));
    },
    /** partner: { pos } of whom she talks to, or null. wolves: those she can fight. */
    update(dt, { player, input, partner = null, wolves = [] }) {
      time += dt;
      const house = place.houses.inside;
      yaw -= input.turn;
      pitch = clamp(pitch + input.tilt, -0.05, 1.05);
      let far = BEHIND[player.form];
      let high = player.form === "fox" ? 0.75 : 1;
      const mid = [player.pos.x, player.pos.z];
      const wolf = house ? null : choose(wolves, player);
      let mix = 0;
      if (house) {
        far = 6.4;
        // Looks in over the front; a little to both sides is allowed
        const off = wrap(-yaw);
        yaw += (input.looking ? off - clamp(off, -0.6, 0.6) : off) * near(3.5, dt);
        pitch += (0.62 - pitch) * near(input.looking ? 0.3 : 3, dt);
      } else if (wolf) {
        ({ far, mix, high, yaw, pitch } = swing(dt, { player, foe: wolf, target, dist, yaw, pitch, far, high, looking: input.looking }));
      } else if (partner && !input.looking) {
        far = 3.5;
        const between = Math.atan2(partner.pos.x - player.pos.x, partner.pos.z - player.pos.z);
        // Over the shoulder that is nearer
        const sides = [between + Math.PI - 0.75, between + Math.PI + 0.75].map((a) => wrap(a - yaw));
        yaw += (Math.abs(sides[0]) < Math.abs(sides[1]) ? sides[0] : sides[1]) * near(1.6, dt);
        pitch += (0.12 - pitch) * near(1.2, dt);
      } else if (!input.looking && player.speed > 0.5) {
        yaw += wrap(player.heading + Math.PI - yaw) * near(BEHIND.turn, dt) * Math.min(1, player.speed / 4);
        pitch += (0.2 - pitch) * near(BEHIND.tilt, dt);
      }
      // Slowly, because the next wolf may stand on her other side
      aside.x += ((wolf ? (wolf.pos.x - player.pos.x) * mix : 0) - aside.x) * near(3, dt);
      aside.y += ((wolf ? (wolf.pos.z - player.pos.z) * mix : 0) - aside.y) * near(3, dt);
      mid[0] += aside.x;
      mid[1] += aside.y;
      if (partner && !wolf) {
        mid[0] = lerp(mid[0], partner.pos.x, 0.42);
        mid[1] = lerp(mid[1], partner.pos.z, 0.42);
        high += 0.12;
      }
      if (camera.aspect < 1) far *= BEHIND.slim;
      dist += (far - dist) * near(BEHIND.reach, dt);
      target.x += (mid[0] - target.x) * near(partner ? 3 : 9, dt);
      target.z += (mid[1] - target.z) * near(partner ? 3 : 9, dt);
      target.y += (player.ground + player.pos.y * 0.55 + high - target.y) * near(6, dt);
      seat.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(target);
      raised += (rise() - raised) * near(5, dt);
      seat.y += raised;
      const clear = house ? 1 : place.clearView(target, seat);
      short += (clear - short) * near(clear < short ? 18 : 3, dt);
      if (short < 0.999) {
        seat.lerpVectors(target, seat, short);
        seat.y += (1 - short) * 0.7;
      }
      seat.y = Math.max(seat.y, place.floor(seat.x, seat.z) + 0.25);
      if (scene) {
        const k = near(scene.rate ?? 1.6, dt);
        led.from.lerp(scene.from, k);
        led.at.lerp(scene.at, k);
        lead = Math.min(1, lead + dt * 1.2);
      } else lead = Math.max(0, lead - dt * 1.1);
      const k = lead * lead * (3 - 2 * lead);
      camera.position.lerpVectors(seat, led.from, k);
      camera.lookAt(aim.copy(target).lerp(led.at, k));
      if (trauma > 0) {
        const s = trauma * trauma * (still.matches ? 0 : 1);
        camera.position.x += s * 0.2 * Math.sin(time * 61);
        camera.position.y += s * 0.24 * Math.sin(time * 73 + 1);
        trauma = Math.max(0, trauma - dt * 1.7);
      }
      camera.updateMatrixWorld();
    },
  };
}
