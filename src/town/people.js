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

/** Lets a body fade out in a fine pattern, without a second shader. Returns the uniform, 1: all of it is there. */
function fading(body) {
  const shown = { value: 1 };
  body.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    o.material.onBeforeCompile = (shader) => {
      shader.uniforms.shown = shown;
      shader.fragmentShader = `uniform float shown;\n${shader.fragmentShader}`.replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
        if (shown < 0.999 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) >= shown) discard;`,
      );
    };
    o.material.customProgramCacheKey = () => "fading";
  });
  return shown;
}

/** models: id -> loaded glTF. scenes: talk -> [{ id, who, text }]. voice: from talk.js. pole: Berta's, to light the lamps with. */
export function createPeople(scene, { models, scenes, houses, voice, pole }) {
  const said = new Map(Object.values(scenes).flat().map((line) => [line.id, line]));
  const people = PEOPLE.filter((plan) => models[plan.model ?? plan.id]).map((plan, i) => {
    const house = plan.house && houses.find(plan.house);
    const pos = house ? house.toWorld(plan.x, plan.z) : new THREE.Vector3(plan.x, plan.y ?? 0, plan.z);
    const rest = degToRad(plan.turn);
    const root = new THREE.Group();
    const person = { ...plan, pos, root, rest, heading: rest, lines: scenes[plan.talk] ?? [], again: plan.again && { ...said.get(plan.again) }, next: 0, mixer: null };
    const gltf = models[plan.model ?? plan.id];
    const body = clone(gltf.scene);
    body.position.set(0, body.position.y, 0);
    body.scale.multiplyScalar(plan.size ?? 1);
    body.traverse((o) => {
      if (o.isMesh) o.castShadow = o.receiveShadow = true;
    });
    root.add(body);
    if (plan.id === "berta") {
      body.traverse((o) => /RightHand(_\d+)?$/.test(o.name) && (person.hand = o));
      person.pole = new THREE.Group().add(pole.clone());
      root.add(person.pole);
    }
    person.shown = fading(root);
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

  const roomOf = (p) => p.house ?? null;
  let partner = null; // whom she talks to
  let pause = 0; // s until the next line
  let speaking = null; // the line

  /** Sends someone somewhere, over the stairs if need be, sliding along walls. then: at the end. */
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
    greets: false, // who has said everything has a word for her each time she comes back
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
      return people.filter((p) => !p.small && p.lines.length && p.next >= p.lines.length).length;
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
    /** Who stands between the camera and her fades out, a little further than 0 so that no dots stay. off: a scene shows them, so all are there. */
    clear(dt, camera, her, off) {
      const [sx, sz] = [her.pos.x - camera.position.x, her.pos.z - camera.position.z];
      const long = Math.hypot(sx, sz) || 1;
      for (const p of people) {
        if (!p.root.visible) continue;
        const [dx, dz] = [p.pos.x - camera.position.x, p.pos.z - camera.position.z];
        const along = (dx * sx + dz * sz) / long;
        const eye = THREE.MathUtils.lerp(camera.position.y, her.ground + 0.8, clamp(along / long, 0, 1)); // height of the line of sight there
        const hides = !off && p !== partner && !p.lying && along > -0.3 && along < long - 0.25 && Math.abs(dx * sz - dz * sx) / long < 0.55 && eye < p.root.position.y + 2;
        p.shown.value += ((hides ? -0.05 : 1) - p.shown.value) * Math.min(1, dt * 9);
      }
    },
    update(dt, her, { inside }, place = null) {
      const far = (p) => Math.hypot(p.pos.x - her.pos.x, p.pos.z - her.pos.z, place ? (place.floor(p.pos.x, p.pos.z) - place.floor(her.pos.x, her.pos.z)) * 2 : 0); // nobody talks up to another ledge
      if (partner && (far(partner) > LOSE || roomOf(partner) !== (inside?.id ?? null))) {
        if (speaking && speaking !== partner.again) partner.next = partner.lines.indexOf(speaking); // said again when she comes back
        stop();
      }
      for (const p of people) if (p !== partner && p.next >= p.lines.length && far(p) > LOSE) p.missed = true;
      const words = (p) => p.lines[p.next] ?? (this.greets && p.missed ? p.again : undefined);
      if (!partner) {
        const near = people.filter((p) => !this.quiet && !p.gone && !p.goal && words(p) && far(p) < HEAR + (p.pos.y > 0.3 ? 0.9 : 0) && (inside?.id ?? null) === roomOf(p)).sort((a, b) => far(a) - far(b))[0];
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
          const line = words(partner);
          if (!line) stop();
          else {
            if (line === partner.again) partner.missed = false;
            else partner.next++;
            speaking = line;
            voice.say(line);
            if (line.who !== "hero") partner.play(["talkhands", "talkright"][partner.next % 2]);
          }
        }
      }
      for (const p of people) {
        if (p.goal) {
          const { goal } = p;
          const way = place ? place.next(p.pos, goal) : goal;
          const [dx, dz] = [way.x - p.pos.x, way.z - p.pos.z];
          const left = Math.hypot(dx, dz);
          p.rest = Math.atan2(dx, dz);
          goal.time += dt;
          if (Math.hypot(goal.x - p.pos.x, goal.z - p.pos.z) < 0.4 || goal.time > 45) {
            p.goal = null;
            p.play("stand");
            goal.then?.(p);
          } else {
            const go = Math.min(left, goal.pace * dt) || 0;
            p.pos.x += (dx / (left || 1)) * go;
            p.pos.z += (dz / (left || 1)) * go;
            place?.keepInside(p.pos, 0.25);
          }
        }
        // Whoever is near looks at her
        const d = far(p);
        const want = !p.lying && p === partner || (d < 3 && !partner && !p.goal && !p.lying) ? Math.atan2(her.pos.x - p.pos.x, her.pos.z - p.pos.z) : p.rest;
        p.heading += clamp(wrap(want - p.heading), -dt * 3.2, dt * 3.2);
        p.root.position.copy(p.pos);
        p.root.position.y += place?.floor(p.pos.x, p.pos.z) ?? 0;
        if (p.lying && !p.fallen) {
          p.fallen = true;
          p.play("fall", { fade: 0.12, once: true });
        }
        p.root.rotation.y = p.heading;
        p.root.visible = !p.gone && (inside ? p.house === inside.id : d < (roomOf(p) ? 0 : 60));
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
