// The arrows of her bow: where one has to be aimed, how it flies, and what it meets on its way.
import { FIRE, ICE } from "../boss/effects.js";
import { Quaternion, Vector3 } from "../core/babylon.js";
import { angleBetween, go } from "../core/numbers.js";
import { copyOf, meshesOf, show } from "../core/space.js";

export const SPEED = 30; // m/s
const FALL = 5; // m/s², less than in the world, so that far shots stay easy to judge
const LONG = 0.64; // m, from the nock to the tip
const LIFE = 4; // s in the air
const STAYS = 5; // s it sticks where it hit the ground
const WALL = 4; // m, above this nothing of the temple is in the way
const KEEN = 0.3; // rad around her aim in which a target draws it
const BEND = 0.5; // rad/s an aimed arrow follows its target
const FLAME = { r: 0.55, from: 0.8, to: 2.3 }; // m, the flames above a fire bowl
const NOSE = new Vector3(-1, 0, 0); // the way Meshy's arrow points

/**
 * Where on its way a point enters a ball or an upright pillar, 0 to 1, or null. from, to: its way in this frame.
 * target: { x, y, z, r }, with high instead of a middle: a pillar that stands on y.
 */
export function meets(from, to, { x, y, z, r, high }) {
  const pillar = high !== undefined;
  const [dx, dy, dz] = [to.x - from.x, to.y - from.y, to.z - from.z];
  const [fx, fy, fz] = [from.x - x, from.y - y, from.z - z];
  const a = dx * dx + dz * dz + (pillar ? 0 : dy * dy);
  const b = fx * dx + fz * dz + (pillar ? 0 : fy * dy);
  const c = fx * fx + fz * fz + (pillar ? 0 : fy * fy) - r * r;
  let [enter, leave] = [0, 1];
  if (a < 1e-9) {
    if (c > 0) return null;
  } else {
    const root = b * b - a * c;
    if (root < 0) return null;
    enter = Math.max(enter, (-b - Math.sqrt(root)) / a);
    leave = Math.min(leave, (-b + Math.sqrt(root)) / a);
  }
  if (pillar) {
    if (Math.abs(dy) < 1e-9) {
      if (fy < 0 || fy > high) return null;
    } else {
      const [k0, k1] = [-fy / dy, (high - fy) / dy];
      enter = Math.max(enter, Math.min(k0, k1));
      leave = Math.min(leave, Math.max(k0, k1));
    }
  }
  return enter <= leave ? enter : null;
}

/** What an arrow can hit: the dragon names his own targets, the others are pillars. */
function targetsOf(foe) {
  if (!foe?.alive) return [];
  if (foe.targets) return foe.targets();
  return foe.solid().map(({ x, z, r }) => ({ x, y: foe.pos.y, z, r, high: foe.high }));
}
const middleOf = (t) => (t.high === undefined ? t.y : t.y + t.high * 0.6);

/** model: Meshy's arrow, its nock at the origin. light: from createLight(). onHit(through, at): for the shake and the moment of standstill. */
export function createArrows({ light, model, fx, sound, place, onHit }) {
  const flying = [];
  const idle = [];
  const [next, tip, tipNext, at, want] = Array.from({ length: 5 }, () => new Vector3());
  const seen = new Map(); // name of a target -> where it was, and how fast it is
  let whose = null;

  function newOne() {
    const root = copyOf(model.root);
    root.rotationQuaternion = new Quaternion();
    light.shade(meshesOf(root));
    return root;
  }
  function lay({ root, pos, speed }) {
    root.position.copyFrom(pos);
    Quaternion.FromUnitVectorsToRef(NOSE, want.copyFrom(speed).normalize(), root.rotationQuaternion);
  }
  function land(arrow) {
    arrow.stuck = STAYS;
    arrow.lit = false;
    sound.play("sword-hit", { at: arrow.pos, volume: 0.35, rate: 1.7 });
  }
  function strike(arrow, foe, target) {
    const through = foe.shot ? foe.shot(target, arrow.strong || arrow.lit) : foe.hurt(arrow.strength * (arrow.strong ? 1 : 0.5) + arrow.lit, at);
    const away = Math.hypot(arrow.speed.x, arrow.speed.z) || 1;
    if (through) fx.scorch(at, { x: -arrow.speed.x / away, z: -arrow.speed.z / away }, arrow.lit ? 1 : 0.6);
    else fx.burst(at, 8, 2, ICE);
    fx.flash(at, through ? FIRE : ICE, through ? 3 : 1);
    sound.play(through ? "sword-hit-full" : "sword-hit", { at, rate: 1.35 });
    onHit?.(through, at);
  }
  /** An aimed arrow bends a little after its target, for he flies in curves. */
  function follow(arrow, targets, dt) {
    const t = targets.find((one, i) => (one.name ?? i) === arrow.after);
    if (!t) return;
    const { pos, speed } = arrow;
    const v = seen.get(arrow.after);
    const time = want.set(t.x - pos.x, middleOf(t) - pos.y, t.z - pos.z).length() / SPEED;
    want.x += (v?.vx ?? 0) * time;
    want.y += (v?.vy ?? 0) * time + (FALL * time * time) / 2;
    want.z += (v?.vz ?? 0) * time;
    const off = angleBetween(want, speed);
    if (off > 1 || off < 1e-4) return; // past him already
    const fast = speed.length();
    go(speed.normalize(), want.normalize(), Math.min(1, (BEND * dt) / off));
    speed.normalize().scaleInPlace(fast);
  }
  /** Notes how fast each target moves, so that she can aim ahead of it. */
  function watch(dt, foe, targets) {
    if (whose !== foe) seen.clear();
    whose = foe;
    targets.forEach((t, i) => {
      const key = t.name ?? i;
      const y = middleOf(t);
      const one = seen.get(key);
      if (!one) return seen.set(key, { x: t.x, y, z: t.z, vx: 0, vy: 0, vz: 0 });
      const k = Math.min(1, dt * 10);
      one.vx += ((t.x - one.x) / dt - one.vx) * k;
      one.vy += ((y - one.y) / dt - one.vy) * k;
      one.vz += ((t.z - one.z) / dt - one.vz) * k;
      Object.assign(one, { x: t.x, y, z: t.z });
    });
  }

  return {
    get count() {
      return flying.length;
    },
    /**
     * Turns her aim a little towards what she most likely means. from: the bow. dir: length 1, becomes the way to shoot.
     * keen: rad to the left and right within which a target draws it; Infinity for a quick shot without aiming. Returns the target's key for shoot(), or null.
     */
    aim(from, dir, foe, keen = KEEN) {
      let best = null;
      let least = keen;
      targetsOf(foe).forEach((t, i) => {
        if (t.name?.startsWith("wing")) return; // they beat too fast, and an arrow does little there
        want.set(t.x - from.x, middleOf(t) - from.y, t.z - from.z);
        // The camera looks down on her from behind, more or less steeply: only its left and right say whom she means
        const turn = Math.atan2(want.x, want.z) - Math.atan2(dir.x, dir.z);
        const off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) + 0.05 * angleBetween(want, dir);
        if (off < least) [best, least] = [{ t, key: t.name ?? i }, off];
      });
      if (!best) return null;
      const { t, key } = best;
      const v = whose === foe ? seen.get(key) : null;
      let time = want.set(t.x - from.x, middleOf(t) - from.y, t.z - from.z).length() / SPEED;
      for (let i = 0; i < 4; i++) {
        want.set(t.x - from.x + (v?.vx ?? 0) * time, middleOf(t) - from.y + (v?.vy ?? 0) * time + (FALL * time * time) / 2, t.z - from.z + (v?.vz ?? 0) * time);
        time = Math.max(0, want.length() - LONG) / SPEED;
      }
      dir.copyFrom(want).normalize();
      return key;
    },
    /** strength: 1 to 3, of the bow. strong: fully drawn. lit: it burns from the start. after: what aim() returned. */
    shoot(from, dir, { strength = 1, strong = true, lit = false, after = null } = {}) {
      const root = idle.pop() ?? newOne();
      show(root, true);
      const arrow = { root, pos: from.clone(), speed: dir.clone().normalize().scaleInPlace(SPEED), strength, strong, lit, after, age: 0, stuck: 0 };
      flying.push(arrow);
      lay(arrow);
      return arrow;
    },
    clear() {
      for (const { root } of flying.splice(0)) idle.push(root), show(root, false);
    },
    update(dt, foe) {
      if (dt <= 0) return;
      const targets = targetsOf(foe);
      watch(dt, foe, targets);
      for (let i = flying.length - 1; i >= 0; i--) {
        const arrow = flying[i];
        const { pos, speed } = arrow;
        let gone = false;
        if (arrow.stuck > 0) gone = (arrow.stuck -= dt) <= 0;
        else {
          arrow.age += dt;
          if (arrow.after !== null) follow(arrow, targets, dt);
          // The tip goes ahead; its whole way in this frame counts, not only where it ends
          pos.addToRef(want.copyFrom(speed).normalize().scaleInPlace(LONG), tip);
          if (arrow.age <= dt * 1.5) tip.copyFrom(pos); // nothing is skipped right in front of the bow
          speed.scaleAndAddToRef(dt, next.copyFrom(pos));
          next.y -= (FALL * dt * dt) / 2;
          speed.y -= FALL * dt;
          next.addToRef(want.copyFrom(speed).normalize().scaleInPlace(LONG), tipNext);
          if (!arrow.lit && place.bowls.some((b) => b.fire > 0.5 && meets(tip, tipNext, { x: b.x, y: FLAME.from, z: b.z, r: FLAME.r, high: FLAME.to - FLAME.from }) !== null)) {
            arrow.lit = true;
            sound.play("fire-bowl-light", { at: next, volume: 0.4, rate: 1.6 });
          }
          let [first, hit] = [2, null];
          for (const t of targets) {
            const k = meets(tip, tipNext, t);
            if (k !== null && k < first) [first, hit] = [k, t];
          }
          const floor = tipNext.y < 0 ? tip.y / Math.max(tip.y - tipNext.y, 1e-6) : 2;
          const wall = Math.min(tip.y, tipNext.y) < WALL ? place.clearView(tip, tipNext) : 1;
          if (hit && first <= floor && (wall === 1 || first <= wall)) {
            Vector3.LerpToRef(tip, tipNext, first, at);
            strike(arrow, foe, hit);
            gone = true;
          } else if (floor <= 1 || wall < 1) {
            go(pos, next, Math.min(Math.max(floor, 0), wall));
            lay(arrow);
            land(arrow);
          } else {
            pos.copyFrom(next);
            lay(arrow);
            if (arrow.lit) fx.particles.emit(1, tipNext.x, tipNext.y, tipNext.z, 0, 0.4, 0, 0.09, 0.3, FIRE);
            gone = arrow.age > LIFE;
          }
        }
        if (!gone) continue;
        show(arrow.root, false);
        idle.push(arrow.root);
        flying.splice(i, 1);
      }
    },
  };
}
