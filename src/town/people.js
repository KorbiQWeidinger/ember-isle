// The people of the town: where they stand, whom they look at, and what they say when she comes close.
// Nothing is chosen: they speak, she answers, and she may walk away at any time. They go on when she comes back.
import * as THREE from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { PEOPLE } from "./plan.js";

const HEAR = 3; // m from which they speak to her
const LOSE = 5.5; // m from which they stop
const { clamp, degToRad } = THREE.MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const PACE = { walk: 1.35, run: 3.9 }; // m/s of the recorded steps of someone 1.8 m tall

/** The same body in other clothes: only green cloth and strong yellow and orange change, never skin, hair or leather. */
function dyed(material, color) {
  const other = material.clone();
  const dye = { value: new THREE.Color(color) };
  other.onBeforeCompile = (shader) => {
    shader.uniforms.dye = dye;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 dye;")
      .replace("#include <map_fragment>", /* glsl */ `#include <map_fragment>
        {
          vec3 c = diffuseColor.rgb;
          float cloth = max(smoothstep(1.0, 1.15, c.g / max(c.r, 0.003)), smoothstep(0.09, 0.05, c.b / max(c.r, 0.003)) * smoothstep(0.08, 0.2, c.r));
          diffuseColor.rgb = mix(c, dye * dot(c, vec3(0.45, 0.9, 0.2)) * 2.4, cloth);
        }`);
  };
  other.customProgramCacheKey = () => "dyed";
  return other;
}

/** Everybody of one sheet from people.py: who -> { scene, animations }. */
export function openPeople({ scene, animations }) {
  const people = {};
  for (const clip of animations) {
    const [who, move] = clip.name.split("|");
    people[who] ??= { scene: scene.getObjectByName(who), animations: [] };
    people[who].animations.push(Object.assign(clip.clone(), { name: move }));
  }
  return people;
}

/** models: id -> loaded glTF. scenes: talk -> [{ id, who, text }]. voice: from talk.js. pole: Berta's, to light the lamps with. */
export function createPeople(scene, { models, scenes, houses, voice, pole }) {
  const people = PEOPLE.filter((plan) => models[plan.model ?? plan.id]).map((plan, i) => {
    const house = plan.house && houses.find(plan.house);
    const pos = house ? house.toWorld(plan.x, plan.z) : new THREE.Vector3(plan.x, plan.y ?? 0, plan.z);
    const rest = degToRad(plan.turn) + (house?.turn ?? 0);
    const root = new THREE.Group();
    const person = { ...plan, pos, root, rest, heading: rest, lines: scenes[plan.talk] ?? [], next: 0, mixer: null };
    const gltf = models[plan.model ?? plan.id];
    const body = clone(gltf.scene);
    body.position.set(0, body.position.y, 0);
    body.scale.multiplyScalar(plan.size ?? 1);
    body.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      if (plan.dye) o.material = dyed(o.material, plan.dye);
    });
    root.add(body);
    if (plan.id === "berta") {
      body.traverse((o) => /RightHand(_\d+)?$/.test(o.name) && (person.hand = o));
      person.pole = new THREE.Group().add(pole.clone());
      root.add(person.pole);
    }
    person.mixer = new THREE.AnimationMixer(body);
    person.moves = Object.fromEntries(gltf.animations.map((clip) => [clip.name, person.mixer.clipAction(clip)]));
    const tall = new THREE.Box3().setFromObject(body).max.y;
    person.play = (name, { fade = 0.35, pace = 0, once = false } = {}) => {
      const next = person.moves[name] ?? person.moves.stand ?? person.moves.idle;
      if (pace) next.timeScale = pace / (PACE[name] * Math.sqrt(tall / 1.8));
      if (next === person.now) return;
      next.reset().fadeIn(fade).play();
      next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat);
      next.clampWhenFinished = once;
      person.now?.fadeOut(fade);
      person.now = next;
    };
    person.play(plan.busy ?? "stand", { fade: 0.01 });
    person.mixer.update(i * 0.7);
    scene.add(root);
    return person;
  });

  let partner = null; // whom she talks to
  let pause = 0; // s until the next line
  let speaking = null; // the line

  /** Sends someone somewhere, in a straight line that slides along walls. then: at the end. */
  function send(person, x, z, pace = 1.6, then = null) {
    person.goal = { x, z, pace, then, time: 0 };
    person.play(pace > 2.5 ? "run" : "walk", { pace });
  }

  function stop() {
    voice.stop();
    partner?.play(partner.busy ?? "stand");
    partner = speaking = null;
  }
  return {
    people,
    find: (id) => people.find((p) => p.id === id),
    send,
    quiet: false, // nobody starts to talk by themselves
    /** Puts someone somewhere at once. */
    put(id, x, z, turn = 0, y = 0) {
      const p = this.find(id);
      Object.assign(p, { goal: null, rest: turn, heading: turn, gone: false, lying: 0, fallen: false, house: undefined });
      p.pos.set(x, y, z);
      p.play("stand");
      return p;
    },
    get partner() {
      return partner;
    },
    get line() {
      return speaking;
    },
    /** People who tell her something, and to how many she has listened to the end. */
    get heard() {
      return people.filter((p) => p.lines.length && p.next >= p.lines.length).length;
    },
    stop,
    /** Nobody walks through them. */
    keepApart(pos, room) {
      for (const p of people) {
        const [dx, dz] = [pos.x - p.pos.x, pos.z - p.pos.z];
        const d = Math.hypot(dx, dz);
        if (p.pos.y < 0.3 && !p.gone && !p.lying && d < 0.3 + room && d > 1e-4) {
          pos.x = p.pos.x + (dx / d) * (0.3 + room);
          pos.z = p.pos.z + (dz / d) * (0.3 + room);
        }
      }
    },
    update(dt, her, { inside }, place = null) {
      const far = (p) => Math.hypot(p.pos.x - her.pos.x, p.pos.z - her.pos.z);
      if (partner && far(partner) > LOSE) {
        if (speaking) partner.next = partner.lines.indexOf(speaking); // said again when she comes back
        stop();
      }
      if (!partner) {
        const near = people.filter((p) => !this.quiet && !p.gone && !p.goal && p.next < p.lines.length && far(p) < HEAR + (p.pos.y > 0.3 ? 0.9 : 0) && (inside?.id ?? null) === (p.house ?? null)).sort((a, b) => far(a) - far(b))[0];
        if (near) {
          partner = near;
          pause = 0.25;
        }
      }
      if (partner) {
        if (speaking && !voice.speaking) {
          speaking = null;
          pause = 0.35;
          partner.play("stand");
        }
        if (!speaking && (pause -= dt) <= 0) {
          const line = partner.lines[partner.next];
          if (!line) stop();
          else {
            partner.next++;
            speaking = line;
            voice.say(line);
            if (line.who !== "hero") partner.play(["talkhands", "talkright"][partner.next % 2]);
          }
        }
      }
      for (const p of people) {
        if (p.goal) {
          const { goal } = p;
          const [dx, dz] = [goal.x - p.pos.x, goal.z - p.pos.z];
          const left = Math.hypot(dx, dz);
          p.rest = Math.atan2(dx, dz);
          goal.time += dt;
          if (left < 0.4 || goal.time > 20) {
            p.goal = null;
            p.play("stand");
            goal.then?.(p);
          } else {
            const go = Math.min(left, goal.pace * dt);
            p.pos.x += (dx / left) * go;
            p.pos.z += (dz / left) * go;
            place?.keepInside(p.pos, 0.25);
          }
        }
        // Whoever is near looks at her
        const d = far(p);
        const want = !p.lying && p === partner || (d < 3 && !partner && !p.goal && !p.lying) ? Math.atan2(her.pos.x - p.pos.x, her.pos.z - p.pos.z) : p.rest;
        p.heading += clamp(wrap(want - p.heading), -dt * 3.2, dt * 3.2);
        p.root.position.copy(p.pos);
        if (p.lying && !p.fallen) {
          p.fallen = true;
          p.play("fall", { fade: 0.12, once: true });
        }
        p.root.rotation.y = p.heading;
        p.root.visible = d < 45 && !p.gone;
        if (!p.root.visible) continue;
        p.mixer.update(dt);
        if (p.pole) { // stands upright on the ground wherever her hand is
          p.root.updateMatrixWorld(true);
          const at = p.root.worldToLocal(p.hand.getWorldPosition(new THREE.Vector3()));
          p.pole.position.set(at.x, 0, at.z);
        }
      }
    },
  };
}
