// The cats of the village: one of Meshy's with joints and moves of its own, in several coats. They stroll, sit and look about, or sleep.
import { createActor } from "../boss/actor.js";
import { Vector3 } from "../core/babylon.js";
import { clamp, lerp, near, rad, wrap } from "../core/numbers.js";
import { shade, twin } from "../core/shade.js";
import { CATS, PAVED } from "./plan.js";
import { floorAt } from "./levels.js";

const PACE = 0.38; // m/s at which the paws of the recorded steps stand still
const STROLL = 0.62; // m/s
const FAR = 45; // m from which nobody sees a cat

/** A coat: how much colour is left of Meshy's, and what it is dyed with. The black of the paws and the white of the chest stay. */
const COATS = {
  ash: { left: 0.12, dye: [0.86, 0.9, 1], bright: 0.95 },
  sand: { left: 0.4, dye: [1.05, 1, 0.78], bright: 1.3 },
};
const coat = (material, name) => shade(twin(material, `${material.name} ${name}`), `coat ${name}`, {
  fragment: {
    albedo: /* glsl */ `{
      float grey = dot(surfaceAlbedo, vec3(0.35, 0.55, 0.1));
      float fur = smoothstep(0.35, 0.7, (surfaceAlbedo.r - surfaceAlbedo.b) / max(surfaceAlbedo.r, 0.02)); // what is orange
      surfaceAlbedo = mix(surfaceAlbedo, mix(vec3(grey), surfaceAlbedo, ${COATS[name].left.toFixed(2)}) * vec3(${COATS[name].dye.map((v) => (v * COATS[name].bright).toFixed(3))}), fur);
    }`,
  },
});

/** make(): one more cat, see copy() in stage.js. Returns { out, find, solid, update }. */
export function createCats({ light }, make) {
  const cats = CATS.map((plan, i) => {
    const { root: body, meshes, moves } = make();
    const materials = new Map(meshes.map(({ material }) => [material, plan.coat ? coat(material, plan.coat) : material]));
    for (const mesh of meshes) {
      mesh.material = materials.get(mesh.material);
      mesh.alwaysSelectAsActiveMesh = true; // its box does not follow the moves
    }
    light.shade(meshes);
    const actor = createActor(body, moves, { paces: { walk: PACE } });
    body.scaling.scaleInPlace(plan.size ?? 1);
    const [x, z] = plan.spots[0];
    const cat = { ...plan, actor, lids: meshes.find(({ name }) => /Lids/.test(name)), x, z, heading: rad(plan.turn ?? 0), next: 0, rest: 8 + i, blink: 2, way: null };
    if (plan.sleeps) actor.play("sleep", { loop: true, fade: 0 });
    actor.update(i * 1.3);
    return cat;
  });

  /** Goes from one of its spots to the next, and sits there for a while. Returns its speed. */
  function live(cat, dt) {
    if (cat.sleeps || (cat.rest -= dt) > 0) return 0;
    const [x, z] = cat.spots[(cat.next + 1) % cat.spots.length];
    const [dx, dz] = [x - cat.x, z - cat.z];
    const far = Math.hypot(dx, dz);
    if (far < 0.15) {
      cat.next = (cat.next + 1) % cat.spots.length;
      cat.rest = 14 + 9 * cat.next;
      return 0;
    }
    const turn = wrap(Math.atan2(dx, dz) - cat.heading);
    cat.heading += clamp(turn, -dt * 2.5, dt * 2.5);
    const go = Math.min(far, STROLL * dt * clamp(1.4 - Math.abs(turn), 0.15, 1));
    cat.x += (dx / far) * go;
    cat.z += (dz / far) * go;
    return dt ? go / dt : 0;
  }
  /** Where a sequence wants it. way: a curve over the time. */
  const [at, soon] = [new Vector3(), new Vector3()];
  function led(cat, dt) {
    const { way: { curve, from, to }, time } = cat;
    curve(clamp(time, from, to), at);
    curve(clamp(time + 0.2, from, to), soon);
    const speed = Math.hypot(soon.x - at.x, soon.z - at.z) / 0.2;
    Object.assign(cat, { x: at.x, z: at.z });
    if (speed > 0.05) cat.heading += wrap(Math.atan2(soon.x - at.x, soon.z - at.z) - cat.heading) * near(8, dt);
    return speed;
  }

  return {
    out: false, // whether they are about at all
    find: (id) => cats.find((cat) => cat.id === id),
    /** Nobody walks through them: rounds on the ground. */
    get solid() {
      return this.out ? cats.map(({ x, z }) => ({ x, z, r: 0.2 })) : [];
    },
    update(dt, { x, z }) {
      for (const cat of cats) {
        const { actor, lids } = cat;
        const speed = cat.way ? led(cat, dt) : live(cat, dt);
        actor.seen = this.out && Math.hypot(cat.x - x, cat.z - z) < FAR;
        if (!actor.seen) continue;
        if (!cat.sleeps) {
          if (speed > 0.05) actor.stop(0.4);
          else if (actor.move !== "sit") actor.play("sit", { loop: true, fade: 0.6, out: 0.5 });
        }
        const ground = floorAt(cat.x, cat.z) + PAVED + (cat.y ?? 0);
        cat.ground = cat.ground === undefined ? ground : lerp(cat.ground, ground, near(10, dt));
        actor.root.position.set(cat.x, cat.ground, cat.z);
        actor.root.rotation.y = cat.heading;
        actor.update(dt, speed);
        cat.blink = cat.blink < -0.13 ? 2.5 + 3 * Math.random() : cat.blink - dt;
        lids?.setEnabled(Boolean(cat.sleeps) || cat.blink < 0);
      }
    },
  };
}
