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

/**
 * A coat: how much colour is left of Meshy's, what it is dyed with, and what the eyes, the black paws and the tips of the ears become, as light.
 * The white of the chest stays. Meshy's own colours are those of a fox, and Ylvi is one, so no cat wears them.
 */
const COATS = {
  magpie: { left: 0.03, dye: [0.17, 0.17, 0.19], paws: [0.72, 0.7, 0.67], ears: [0.03, 0.03, 0.035], eyes: [0.5, 1.6, 0.35] },
  cream: { left: 0.1, dye: [2.55, 2.4, 1.7], paws: [0.74, 0.7, 0.62], ears: [0.42, 0.34, 0.24], eyes: [0.5, 1.6, 0.35] },
};
const vec3 = (list) => `vec3(${list.map((v) => v.toFixed(3))})`;
const coat = (material, name) => {
  const { left, dye, paws, ears, eyes } = COATS[name];
  return shade(twin(material, `${material.name} ${name}`), `coat ${name}`, {
    vertex: { pars: "varying vec3 furAt;", end: "furAt = position;" }, // y: from the paws, -0.88, to the ears, 0.88. z: to the nose, 1
    fragment: {
      pars: "varying vec3 furAt;",
      albedo: /* glsl */ `{
        float grey = dot(surfaceAlbedo, vec3(0.35, 0.55, 0.1));
        float fur = smoothstep(0.35, 0.7, (surfaceAlbedo.r - surfaceAlbedo.b) / max(surfaceAlbedo.r, 0.02)); // what is orange
        float black = 1.0 - smoothstep(0.02, 0.09, grey);
        float eye = step(0.78, furAt.z) * step(length(vec2(abs(furAt.x - 0.1) - 0.129, furAt.y - 0.426) / vec2(0.052, 0.042)), 1.0);
        vec3 dyed = mix(vec3(grey), surfaceAlbedo, ${left.toFixed(2)}) * mix(${vec3(dye)}, ${vec3(eyes)}, eye);
        surfaceAlbedo = mix(surfaceAlbedo, dyed, fur);
        surfaceAlbedo = mix(surfaceAlbedo, ${vec3(paws)}, black * (1.0 - smoothstep(-0.4, -0.3, furAt.y)));
        surfaceAlbedo = mix(surfaceAlbedo, ${vec3(ears)}, black * smoothstep(0.55, 0.62, furAt.y));
      }`,
    },
  });
};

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
