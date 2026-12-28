// The people of the town: where they stand, whom they look at, and what they say when she comes close.
// Nothing is chosen: they speak, she answers, and she may walk away at any time. They go on when she comes back.
import { createActor } from "../boss/actor.js";
import { Vector3 } from "../core/babylon.js";
import { FADES } from "../core/fade.js";
import { clamp, flat, lerp, rad, wrap } from "../core/numbers.js";
import { shade, twin, uniform } from "../core/shade.js";
import { boxOf, copyOf, find, whereIs } from "../core/space.js";
import { PEOPLE } from "./plan.js";

const HEAR = 3; // m from which they speak to her
const LOSE = 5.5; // m from which they stop
const BROAD = 0.3; // m, half of them
const PACE = { walk: 1.35, run: 3.9 }; // m/s of the recorded steps of someone 1.8 m tall

/** Lets a body fade out in a fine pattern, without a second shader. Returns the uniform: 0 all of it is there, 1 nothing. */
function fading(meshes) {
  const gone = uniform(0);
  for (const mesh of meshes) mesh.material = shade(twin(mesh.material, mesh.material.name), "fading", { uniforms: { gone }, fragment: { begin: `if ${FADES} discard;` } });
  return gone;
}

/** make(id): one more body, see copy() in stage.js. scenes: talk -> [{ id, who, text }]. voice: from talk.js. pole: Berta's, to light the lamps with. */
export function createPeople({ light }, { make, scenes, place, voice, pole }) {
  const { houses } = place;
  const said = new Map(Object.values(scenes).flat().map((line) => [line.id, line]));
  const people = PEOPLE.map((plan, i) => {
    const house = plan.house && houses.find(plan.house);
    const pos = house ? house.toWorld(plan.x, plan.z) : new Vector3(plan.x, plan.y ?? 0, plan.z);
    const rest = rad(plan.turn);
    const { root: body, meshes, moves } = make(plan.model ?? plan.id);
    const own = find(body, plan.model ?? plan.id);
    if (own) own.position.x = own.position.z = 0; // on their sheet they stand side by side
    body.scaling.scaleInPlace(plan.size ?? 1);
    light.shade(meshes);
    for (const mesh of meshes) mesh.alwaysSelectAsActiveMesh = true; // its box does not follow the moves
    const longer = Math.sqrt((boxOf(body).max.y - body.position.y) / 1.8);
    for (const move of moves) if (move.name === "stand" && !moves.some(({ name }) => name === "idle")) move.name = "idle";
    const actor = createActor(body, moves, { paces: { walk: PACE.walk * longer, run: PACE.run * longer } });
    const person = {
      ...plan, pos, actor, rest, heading: rest, speed: 0, lines: scenes[plan.talk] ?? [], again: plan.again && { ...said.get(plan.again) }, next: 0,
      fade: fading(meshes), walker: place.walker(BROAD, undefined, true),
      /** Does something over and over, until told otherwise: "stand". */
      play(name) {
        if (name !== "stand" && actor.has(name)) actor.play(name, { loop: true, fade: 0.35, out: 0.35 });
        else actor.stop(0.35);
      },
      /** Goes there at once, or as near to it as there is room. */
      stand(x, z, y = 0) {
        const spot = y ? { x, z } : place.solids.room(x, z, BROAD, place.floor(x, z));
        pos.set(spot.x, y, spot.z);
        person.walker.put(place.floor(x, z));
        person.walker.move(pos, 0);
      },
    };
    if (plan.id === "berta") {
      person.hand = find(body, /RightHand$/);
      person.pole = copyOf(pole, actor.root);
      person.pole.position.setAll(0);
    }
    person.stand(pos.x, pos.z, pos.y);
    person.play(plan.busy ?? "stand");
    actor.update(i * 0.7);
    return person;
  });

  const roomOf = (p) => p.house ?? null;
  const at = new Vector3();
  let partner = null; // whom she talks to
  let pause = 0; // s until the next line
  let speaking = null; // the line

  /** Sends someone somewhere, over the stairs if need be, sliding along walls. then: at the end. */
  function send(person, x, z, pace = 1.6, then = null) {
    person.goal = { x, z, pace, then, time: 0 };
    person.play("stand");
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
    blind: false, // she is not there: nobody looks at her
    greets: false, // who has said everything has a word for her each time she comes back
    /** Puts someone somewhere at once. */
    put(id, x, z, turn = 0, y = 0) {
      const p = this.find(id);
      Object.assign(p, { goal: null, rest: turn, heading: turn, speed: 0, gone: false, led: false, lying: 0, fallen: false, house: undefined });
      p.stand(x, z, y);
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
    /** Nobody walks through them: rounds on the ground. */
    get solid() {
      return people.filter((p) => p.pos.y < 0.3 && !p.gone && !p.lying).map(({ pos: { x, z } }) => ({ x, z, r: BROAD }));
    },
    /** Who stands between the camera and her fades out, a little further than 1 so that no dots stay. off: a scene shows them, so all are there. */
    clear(dt, camera, her, off) {
      const [sx, sz] = [her.pos.x - camera.position.x, her.pos.z - camera.position.z];
      const long = Math.hypot(sx, sz) || 1;
      for (const p of people) {
        if (!p.actor.seen) continue;
        const [dx, dz] = [p.pos.x - camera.position.x, p.pos.z - camera.position.z];
        const along = (dx * sx + dz * sz) / long;
        const eye = lerp(camera.position.y, her.ground + 0.8, clamp(along / long, 0, 1)); // height of the line of sight there
        const hides = !off && p !== partner && !p.lying && along > -0.3 && along < long - 0.25 && Math.abs(dx * sz - dz * sx) / long < 0.55 && eye < p.actor.root.position.y + 2;
        p.fade.value += ((hides ? 1.05 : 0) - p.fade.value) * Math.min(1, dt * 9);
      }
    },
    update(dt, her) {
      const { inside } = houses;
      const far = (p) => Math.hypot(p.pos.x - her.pos.x, p.pos.z - her.pos.z, (p.walker.ground - her.ground) * 2); // nobody talks up to another ledge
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
        if (p.led) continue; // a sequence moves them
        if (p.goal) {
          const { goal } = p;
          const way = place.next(p.pos, goal);
          p.rest = Math.atan2(way.x - p.pos.x, way.z - p.pos.z);
          goal.time += dt;
          if (flat(goal, p.pos) < 0.4 || goal.time > 45) {
            Object.assign(p, { goal: null, speed: 0 });
            goal.then?.(p);
          } else {
            p.speed = goal.pace;
            const go = Math.min(flat(way, p.pos), goal.pace * dt);
            p.pos.x += Math.sin(p.rest) * go;
            p.pos.z += Math.cos(p.rest) * go;
            p.walker.move(p.pos, dt);
            p.pos.y = 0; // over an edge they do not fall, they step down
          }
        }
        // Whoever is near looks at her
        const d = far(p);
        const want = !p.lying && p === partner || (d < 3 && !this.blind && !partner && !p.goal && !p.lying) ? Math.atan2(her.pos.x - p.pos.x, her.pos.z - p.pos.z) : p.rest;
        p.heading += clamp(wrap(want - p.heading), -dt * 3.2, dt * 3.2);
        const { actor, walker } = p;
        actor.root.position.set(p.pos.x, walker.ground, p.pos.z);
        if (p.lying && !p.fallen) {
          p.fallen = true;
          actor.play("fall", { fade: 0.12, hold: true });
        }
        actor.root.rotation.y = p.heading;
        actor.seen = !p.gone && (inside ? p.house === inside.id : d < (roomOf(p) ? 0 : 60));
        if (!actor.seen) continue;
        actor.update(dt, p.goal ? p.speed : 0);
        if (p.pole) { // stands upright on the ground wherever her hand is
          whereIs(p.hand, at);
          Vector3.TransformCoordinatesToRef(at, actor.root.computeWorldMatrix(true).clone().invert(), at);
          p.pole.position.set(at.x, 0, at.z);
        }
      }
    },
  };
}
