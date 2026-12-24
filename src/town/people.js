// The people of the town: where they stand, whom they look at, and what they say when she comes close.
// Nothing is chosen: they speak, she answers, and she may walk away at any time. They go on when she comes back.
import * as THREE from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { PEOPLE } from "./plan.js";

const HEAR = 3; // m from which they speak to her
const LOSE = 5.5; // m from which they stop
const { clamp, degToRad } = THREE.MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** A wooden pawn, for everybody who has no model yet. */
function pawn(tall, color) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
  const group = new THREE.Group();
  const head = tall * 0.13;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(tall * 0.1, tall * 0.19, tall - head * 2, 16).translate(0, (tall - head * 2) / 2, 0), material);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(head, 20, 14).translate(0, tall - head, 0), material);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(head * 0.22, 10, 8).translate(0, tall - head, head), material);
  group.add(body, ball, nose);
  group.traverse((o) => (o.castShadow = o.receiveShadow = o.isMesh));
  return group;
}

/** models: id -> loaded glTF. scenes: talk -> [{ id, who, text }]. voice: from talk.js. */
export function createPeople(scene, { models, scenes, houses, voice }) {
  const people = PEOPLE.map((plan, i) => {
    const house = plan.house && houses.find(plan.house);
    const pos = house ? house.toWorld(plan.x, plan.z) : new THREE.Vector3(plan.x, plan.y ?? 0, plan.z);
    const rest = degToRad(plan.turn) + (house?.turn ?? 0);
    const root = new THREE.Group();
    const person = { ...plan, pos, root, rest, heading: rest, lines: scenes[plan.talk] ?? [], next: 0, mixer: null };
    const gltf = models[plan.id];
    if (gltf) {
      const body = clone(gltf.scene);
      body.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = o.receiveShadow = true;
        o.frustumCulled = false;
      });
      root.add(body);
      person.mixer = new THREE.AnimationMixer(body);
      person.moves = Object.fromEntries(gltf.animations.map((clip) => [clip.name, person.mixer.clipAction(clip)]));
      person.play = (name, fade = 0.35) => {
        const next = person.moves[name] ?? person.moves.stand ?? person.moves.idle;
        if (next === person.now) return;
        next.reset().fadeIn(fade).play();
        person.now?.fadeOut(fade);
        person.now = next;
      };
      person.play(gltf.animations.some((c) => c.name === "stand") ? "stand" : "idle", 0.01);
      person.mixer.update(i * 0.7);
    } else root.add(pawn(plan.tall, [0x9a7b62, 0x7f8799, 0xa08a5c, 0x8c6f78][i % 4]));
    scene.add(root);
    return person;
  });

  let partner = null; // whom she talks to
  let pause = 0; // s until the next line
  let speaking = null; // the line

  /** Sends someone somewhere, in a straight line that slides along walls. then: at the end. */
  function send(person, x, z, pace = 1.6, then = null) {
    person.goal = { x, z, pace, then, time: 0 };
    person.play?.(pace > 2.5 && person.moves.run ? "run" : "walk");
  }

  function stop() {
    voice.stop();
    partner?.play?.("idle");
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
      Object.assign(p, { goal: null, rest: turn, heading: turn, gone: false, lying: 0, house: undefined });
      p.pos.set(x, y, z);
      p.play?.("idle");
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
          partner.play?.("idle");
        }
        if (!speaking && (pause -= dt) <= 0) {
          const line = partner.lines[partner.next];
          if (!line) stop();
          else {
            partner.next++;
            speaking = line;
            voice.say(line);
            if (line.who !== "hero") partner.play?.(["talkhands", "talkright", "talklong"][partner.next % 3]);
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
            p.play?.("idle");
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
        const want = p === partner || (d < 3 && !partner && !p.goal && !p.lying) ? Math.atan2(her.pos.x - p.pos.x, her.pos.z - p.pos.z) : p.rest;
        p.heading += clamp(wrap(want - p.heading), -dt * 3.2, dt * 3.2);
        p.root.position.copy(p.pos);
        p.fallen = (p.fallen ?? 0) + ((p.lying ?? 0) - (p.fallen ?? 0)) * Math.min(1, dt * 6);
        p.root.rotation.set(-p.fallen * 1.5, p.heading, 0, "YXZ");
        p.root.visible = d < 60 && !p.gone;
        if (d < 45) p.mixer?.update(dt);
      }
    },
  };
}
