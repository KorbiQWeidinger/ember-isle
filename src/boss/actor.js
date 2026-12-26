// A character on the stage: stands, walks and runs by its speed, and plays one move over that at a time.
import { clipOf, lengthOf, moves, RATE, thin } from "../core/clips.js";
import { clamp, lerp, smoothstep } from "../core/numbers.js";
import { holder, show } from "../core/space.js";

const UPPER = moves(/Spine|Neck|Head|Shoulder|Arm|Hand/);
const LEAST = 1e-3; // less than this of a move is not seen

/** One move that Babylon blends with the others: how strongly it is played, and where in it she is. */
function createMove(clip) {
  let runs = false;
  return {
    clip,
    weight: 0,
    time: 0, // s
    /** Hands its share to the engine. */
    give() {
      const seen = this.weight > LEAST;
      if (seen !== runs) {
        runs = seen;
        if (seen) clip.start(true).pause(); // this file moves every clip itself, the engine only blends
        else clip.stop();
      }
      if (!seen) return;
      clip.setWeightForAllAnimatables(this.weight);
      clip.goToFrame(this.time * RATE, true);
    },
  };
}

/**
 * model: the object the clips move. paces: { walk, run }, m/s at which the feet of these clips stand still on the ground.
 * quickest: how many times faster than recorded its legs may go at most.
 * upper: clips that only move the upper body, so that the legs go on walking.
 * guards: { name: { still, walk, back, side } }: names of the clips behind a shield or with a drawn bow, one set for each. side goes to
 * the left; without back she walks backwards by playing walk the other way round.
 */
export function createActor(model, clips, { paces = {}, upper = [], quickest = Infinity, guards = {} } = {}) {
  const scene = model.getScene();
  const root = holder("actor", scene, model);
  const parts = clips.map((clip) => (upper.includes(clip.name) ? clipOf(clip.name, scene, clip.targetedAnimations.filter(UPPER)) : clip));
  const actions = Object.fromEntries(thin(parts).map((clip) => [clip.name, createMove(clip)]));
  const length = (name) => (actions[name] ? lengthOf(actions[name].clip) : 0);
  const gaits = ["idle", "walk", "run"].filter((name) => actions[name]).map((name) => ({ name, action: actions[name], pace: paces[name] ?? { idle: 0, walk: 1.3, run: 3.6 }[name] }));
  const behind = Object.entries(guards).map(([name, guard]) => ({
    name,
    clips: Object.fromEntries(Object.entries(guard).map(([way, clip]) => [way, { name: clip, action: actions[clip], pace: Math.abs(paces[clip] ?? 1) }])),
    cover: 0, // how far she is in it
  }));
  let tread = 0; // her steps there, 0 to 1

  let phase = 0;
  let idle = 0;
  let going = 0; // smoothed speed
  let shot = null; // { name, time, rate, to, hold, loop, fade, out, w }
  const past = []; // the moves before, fading out

  function drop(fade) {
    if (!shot) return;
    past.push({ ...shot, out: fade });
    shot = null;
  }

  const actor = {
    root,
    stance: { on: null, ahead: 0, aside: 0 }, // on: the name of a guard; m/s forwards and to the left
    model,
    actions,
    /** Is anything of it to be seen? */
    get seen() {
      return root.isEnabled(false);
    },
    set seen(on) {
      show(root, on);
    },
    has: (name) => name in actions,
    length,
    get move() {
      return shot?.name ?? null;
    },
    /** It stays in the last pose of a move until something ends it. */
    get held() {
      return Boolean(shot?.hold);
    },
    /** s into the move, in the clip's own time. */
    get time() {
      return shot?.time ?? 0;
    },
    /**
     * Plays a move once. from, to: s in the clip. hold: stays in its last pose. loop: goes round until stop().
     * Returns the s it takes; 0 if there is no such clip.
     */
    play(name, { rate = 1, from = 0, to = length(name), hold = false, loop = false, fade = 0.15, out = 0.25 } = {}) {
      const action = actions[name];
      if (!action) return 0;
      drop(fade);
      // The same clip cannot blend with itself.
      const twin = past.findIndex((p) => p.name === name);
      if (twin >= 0) past.splice(twin, 1);
      shot = { name, action, time: from, from, rate, to, hold, loop, fade, end: out, w: 0 };
      return (to - from) / rate;
    },
    stop(fade = 0.25) {
      drop(fade);
    },
    set rate(rate) {
      if (shot) shot.rate = rate;
    },
    update(dt, speed = 0) {
      going += (speed - going) * Math.min(1, dt * 10);
      // Standing, walking, running
      const v = Math.abs(going);
      idle += dt;
      const [, walk, run] = gaits;
      const weights = [1, 0, 0];
      if (walk) {
        const moving = smoothstep(v, 0.05, Math.min(walk.pace * 0.6, 0.8));
        const fast = run ? smoothstep(v, walk.pace * 1.15, walk.pace + (run.pace - walk.pace) * 0.55) : 0;
        weights[0] = 1 - moving;
        weights[1] = moving * (1 - fast);
        weights[2] = moving * fast;
        const cycle = (g) => g.pace * length(g.name); // metres per round
        const metres = run ? lerp(cycle(walk), cycle(run), fast) : cycle(walk);
        const most = quickest * lerp(walk.pace, run?.pace ?? walk.pace, fast);
        phase = (phase + (dt * clamp(going, -most, most)) / metres + 1) % 1;
      }
      let left = 1;
      if (shot) {
        shot.time += dt * shot.rate;
        shot.w = Math.min(1, shot.w + dt / Math.max(shot.fade, 1e-3)); // the first frame of a page lasts 0 s, and 0 / 0 would stop her legs for good
        if (shot.loop) shot.time = shot.from + ((shot.time - shot.from) % (shot.to - shot.from));
        else if (shot.time >= shot.to - (shot.hold ? 1e-3 : shot.end * shot.rate)) {
          if (shot.hold) shot.time = shot.to - 1e-3;
          else drop(shot.end);
        }
      }
      for (const { action } of gaits) action.weight = 0;
      const give = (move, w) => {
        const isUpper = upper.includes(move.name);
        move.action.time = clamp(move.time, 0, length(move.name) - 1e-3);
        // The engine shares out by weight, so a heavy upper body wins over the walk below it.
        move.action.weight = isUpper ? w * w * 30 : w * left;
        if (!isUpper) left *= 1 - w;
      };
      if (shot) give(shot, shot.w * shot.w * (3 - 2 * shot.w));
      for (let i = past.length - 1; i >= 0; i--) {
        const move = past[i];
        move.time = Math.min(move.time + dt * move.rate, move.to - 1e-3);
        move.w -= dt / Math.max(move.out, 0.01);
        if (move.w <= 0) {
          move.action.weight = 0;
          past.splice(i, 1);
        } else give(move, move.w * move.w * (3 - 2 * move.w));
      }
      const { on, ahead, aside } = actor.stance;
      for (const one of behind) {
        one.cover = clamp(one.cover + (on === one.name ? dt : -dt) / 0.14, 0, 1);
        for (const { action } of Object.values(one.clips)) action.weight = 0;
        if (!one.cover) continue;
        const share = smoothstep(one.cover, 0, 1) * left;
        const { still, walk: forth, back, side } = one.clips;
        const front = ahead < 0 && back ? back : forth;
        const [a, s] = [Math.abs(ahead), Math.abs(aside)];
        tread = (tread + dt * (a / (front.pace * length(front.name)) + s / (side.pace * length(side.name)))) % 1;
        const moving = smoothstep(a + s, 0.05, 0.4);
        const parts = [1 - moving, (moving * a) / (a + s || 1), (moving * s) / (a + s || 1)];
        still.action.time = idle % length(still.name);
        front.action.time = (ahead < 0 && !back ? 1 - tread : tread) * (length(front.name) - 1e-3);
        side.action.time = (aside < 0 ? 1 - tread : tread) * (length(side.name) - 1e-3);
        [still, front, side].forEach(({ action }, i) => action.weight = parts[i] * share);
        left -= share;
      }
      gaits.forEach(({ name, action }, i) => {
        action.time = (name === "idle" ? idle : phase * length(name)) % length(name);
        action.weight = weights[i] * left;
      });
      for (const name in actions) actions[name].give();
      scene.animate(); // blends them, now
    },
  };
  return actor;
}
