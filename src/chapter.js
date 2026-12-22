// Chapter one, "Frost at the gate", told without a word. The moments, in order:
//   evening   a golden evening; the last crystal burns in its clearing
//   dying     she comes close: its fire flickers and goes out
//   frost     ice breaks out of the ground around it, frost runs over the island, the golem wakes
//   fight     he is after her; the first time he knocks her down she gets up as the fox
//   thaw      he has fallen: the crystal burns again, the ice melts, warmth drives the snow back
//   free      the island is hers to walk; but something with wings passes over her, and the winter is not beaten
import * as THREE from "three";
import { AGAIN, SHRINE } from "./layout.js";
import { ember } from "./crystal.js";
import { winter } from "./winter.js";

const NEAR = 9.5; // m from the crystal at which its fire dies
const CROWN_UP = -1.22; // so far the ice crown's foot stays in the ground
const CROWN_DOWN = -5;
const CROWN_RADIUS = 4.0;
const FROST_ALL = 78; // m, all of the walkable ground and what is seen around it
const MUSIC = { evening: "calm", dying: "frost", frost: "frost", fight: "fight", thaw: "warm", free: "calm" };

const KNEELING = 3.2; // s he stays down in the cold before the crystal answers
const WINGS_AFTER = 2.5; // s of peace
const LOOK_UP = 0.37; // how far the view lifts after them

const { clamp, smoothstep, lerp } = THREE.MathUtils;

/**
 * onShake(power), onRumble(power, ms): as for the golem. Returns update(dt, player), which moves the story on.
 */
export function createChapter({ crown, props, golem, wings, onShake, onRumble }) {
  let moment = "evening";
  let since = 0;
  let beaten = 0; // s since he went down
  let solid = null;
  let chill = 0;
  let woken = false;
  let flown = false;

  function enter(name) {
    moment = name;
    since = 0;
  }

  // Three hard thrusts, each a little higher, as if something were pushing from below.
  function rise(t) {
    const push = (from, to, a, b) => lerp(a, b, 1 - (1 - clamp((t - from) / (to - from), 0, 1)) ** 3);
    if (t < 0.35) return push(0, 0.35, 0, 0.34);
    if (t < 0.8) return push(0.42, 0.72, 0.34, 0.62);
    return push(0.86, 1.25, 0.62, 1);
  }

  const chapter = {
    get moment() {
      return moment;
    },
    get music() {
      return MUSIC[moment];
    },
    /** 0 golden evening, 1 deep winter, where the player is. */
    get chill() {
      return chill;
    },
    /** Where she comes to after a defeat; null = at the start. */
    get checkpoint() {
      return moment === "evening" ? null : AGAIN;
    },
    golemBeaten() {
      beaten = 1e-3;
    },
    /** How far the view lifts by itself, in radians. */
    get lookUp() {
      const w = wings.way;
      return Number.isFinite(w) ? LOOK_UP * smoothstep(w, 2, 24) * (1 - smoothstep(w, 105, 133)) : 0;
    },
    /** For looking at a moment: ?moment=frost, fight, thaw or free. */
    jump(name) {
      enter(name);
      if (name === "evening" || name === "dying") return;
      winter.frost = name === "frost" ? -20 : FROST_ALL;
      ember.power = 0;
      if (name === "free") {
        winter.thaw = FROST_ALL;
        ember.power = 1;
      } else {
        crown.visible = true;
        crown.position.y = name === "frost" ? CROWN_DOWN : CROWN_UP;
        solid ??= props.addSolid(SHRINE.x, SHRINE.z, CROWN_RADIUS, 1.6);
        if (name === "fight") golem?.wake();
        else if (name === "thaw") golem?.kneel();
      }
      if (name === "free" && golem) {
        golem.kneel();
        golem.free();
      }
      chill = name === "fight" || name === "thaw" ? 1 : 0;
    },
    update(dt, player, heading) {
      since += dt;
      const away = Math.hypot(player.x - SHRINE.x, player.z - SHRINE.z);

      if (moment === "evening") {
        ember.power = 1;
        if (away < NEAR) enter("dying");
      } else if (moment === "dying") {
        // It fights for its life: flares, sinks, flares once more, and is gone.
        const flutter = 0.5 + 0.5 * Math.sin(since * 31) * Math.sin(since * 17 + 1);
        const life = 1 - smoothstep(since, 0.15, 2.5);
        const last = Math.exp(-((since - 2.15) ** 2) * 40) * 0.9;
        ember.power = clamp(life * (0.35 + 0.95 * flutter) + last, 0, 1.6);
        if (since > 2.9) {
          ember.power = 0;
          crown.visible = true;
          solid = props.addSolid(SHRINE.x, SHRINE.z, 0.6, 1.6);
          onShake(0.9);
          onRumble(0.8, 500);
          enter("frost");
        }
      } else if (moment === "frost") {
        crown.position.y = lerp(CROWN_DOWN, CROWN_UP, rise(since));
        solid.r = lerp(0.6, CROWN_RADIUS, clamp(since / 1.0, 0, 1)); // it pushes her away as it grows
        for (const beat of [0.42, 0.86]) if (since >= beat && since - dt < beat) onShake(0.75);
        // It leaps at first, then creeps on.
        winter.frost = Math.max(winter.frost, -3 + 9 * smoothstep(since, 0.1, 1.6) + 5.2 * Math.max(0, since - 1));
        if (!woken && since > 2.6) {
          woken = true;
          golem?.wake();
        }
        if (since > 5) enter("fight");
      } else if (moment === "fight") {
        winter.frost = Math.min(FROST_ALL, winter.frost + dt * 5.2);
        if (beaten) beaten += dt;
        if (golem ? beaten > KNEELING : since > 8) enter("thaw"); // without him (?golem=off) it passes by itself
      } else if (moment === "thaw") {
        // A spark, a breath, then all of its fire at once.
        const spark = smoothstep(since, 0.6, 2.2) * (0.25 + 0.1 * Math.sin(since * 23));
        const blaze = smoothstep(since, 2.4, 2.7);
        ember.power = lerp(spark, 1 + 1.6 * Math.exp(-Math.max(0, since - 2.7) * 0.7), blaze);
        if (since >= 2.4 && since - dt < 2.4) {
          onShake(0.7);
          onRumble(0.6, 700);
        }
        const melt = smoothstep(since, 2.5, 6.5);
        crown.position.y = lerp(CROWN_UP, CROWN_DOWN, melt * melt);
        crown.scale.set(1 - 0.25 * melt, 1, 1 - 0.25 * melt);
        if (since > 4.5 && solid) {
          solid.r = -1;
          solid = null;
        }
        if (since > 2.6) winter.thaw = Math.min(FROST_ALL, Math.max(winter.thaw, 0) + dt * (3 + since));
        if (melt === 1) crown.visible = false;
        if (golem && !golem.freed && winter.thaw > Math.hypot(golem.pos.x - SHRINE.x, golem.pos.z - SHRINE.z)) golem.free();
        if (winter.thaw >= FROST_ALL && since > 14) {
          winter.frost = winter.thaw = -20;
          ember.power = 1;
          enter("free");
        }
      } else if (moment === "free" && !flown && since > WINGS_AFTER) {
        flown = true;
        wings.fly(player, heading);
      }
      const passed = wings.way;
      wings.update(dt);
      if (passed < 0 && wings.way >= 0) {
        onShake(0.45);
        onRumble(0.35, 600);
      }
      // The light in the sky follows a little behind the frost on the ground.
      const breath = Number.isFinite(wings.way) ? 0.3 * smoothstep(wings.way, -15, 5) * (1 - smoothstep(wings.way, 50, 120)) : 0; // a cold gust in its wake
      const cold = Math.max(breath, smoothstep(winter.frost - away, -6, 14) * (1 - smoothstep(winter.thaw - away, -4, 10)));
      chill += (cold - chill) * Math.min(1, dt * 0.9);
    },
  };
  return chapter;
}
