// Each: query, seconds, shots (s at which a picture is taken) or film + fps, setup(boss), pilot(boss, t) -> what the player presses.

/** Plays by itself: goes to the enemy, gets away from warnings, strikes when he is open. */
const bot = `(boss, t) => {
  const { player, story, cam, foes, place } = boss;
  const f = story.foe;
  const go = (x, z, much = 1) => {
    const a = Math.atan2(x - player.pos.x, z - player.pos.z) - cam.yaw;
    return { x: Math.sin(a) * much, y: Math.cos(a) * much };
  };
  if (story.watching) return {};
  if (!f || !f.alive) return f === foes.golem ? go(0, 5) : go(0, -20);
  const dx = player.pos.x - f.pos.x, dz = player.pos.z - f.pos.z, d = Math.hypot(dx, dz) || 1;
  window.last ??= 0;
  const every = (s) => (t - window.last > s ? ((window.last = t), true) : false);
  if (f.open) {
    const near = Math.min(...f.solid().map((s) => Math.hypot(s.x - player.pos.x, s.z - player.pos.z) - s.r));
    return near > 1.1 ? go(f.pos.x, f.pos.z) : { strike: every(0.1) };
  }
  if (window.careless) return { ...go(f.pos.x, f.pos.z), strike: every(0.4) };
  // Keep away and jump over what comes, at the moment it lands
  const want = f === foes.golem ? 4.6 : 6.4 + f.high;
  const away = Math.atan2(dx, dz) + 0.5;
  const name = Object.keys(foes).find((n) => foes[n] === f);
  const move = boss.cast[name].moves[f.actor.move];
  if (window.seen !== f.actor.move) { window.seen = f.actor.move; window.from = t; }
  const due = move?.hit ? t - window.from > move.hit / move.rate - 0.1 : true;
  const jump = /slam|tail|dive/.test(f.actor.move ?? "") && due && !player.airborne && every(0.5);
  return { ...go(f.pos.x + Math.sin(away) * want, f.pos.z + Math.cos(away) * want), jump };
}`;

/** Beats every enemy a second after the fight with it begins, to see the scenes. */
const quick = `(boss, t) => {
  const f = boss.story.foe;
  if (f?.alive && !boss.story.watching) {
    window.began ??= t;
    if (t - window.began > 1) { window.began = undefined; f.hurt(99, f.pos, true); }
  } else window.began = undefined;
  return (${bot})(boss, t);
}`;
const every = (from, to, step) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

/** Changes form in a jump, runs and bites as the fox, then changes back and lifts the shield. */
const forms = `(boss, t) => {
  const once = (name, at) => t >= at && !window[name] && (window[name] = true);
  const { player, foes, cam } = boss;
  const a = Math.atan2(foes.golem.pos.x - player.pos.x, foes.golem.pos.z - player.pos.z) - cam.yaw;
  const run = { x: Math.sin(a), y: Math.cos(a) };
  if (t < 1) return {};
  if (t < 3) return { ...(t > 2 ? run : {}), jump: once("a", 1) || once("b", 1.35) };
  if (t < 6) return { ...run, strike: t > 4 && (once("c", 4) || once("d", 4.6) || once("e", 5.2)) };
  if (t < 7.5) return { jump: once("f", 6) || once("g", 6.35) };
  return { shield: t < 16, strike: t > 16 && (once("h", 16.1) || once("i", 16.5) || once("j", 16.9)) };
}`;

/** Her own moves from close by: three blows, the shield, a fall. */
const moves = `(boss, t) => {
  const once = (name, at) => t >= at && !window[name] && (window[name] = true);
  boss.cam.show({ from: new boss.THREE.Vector3(1.6, 1.1, 12.8), at: new boss.THREE.Vector3(0, 0.75, 15), rate: 9 }, true);
  if (once("fall", 5)) boss.player.hit({ from: { x: 0, z: 10 }, heavy: true, block: false });
  return { strike: once("a", 0.5) || once("b", 0.8) || once("c", 1.1), shield: t > 2.5 && t < 4 };
}`;

/** Heroine to fox from the side, for pictures. */
const fox = `(boss, t) => {
  const once = (name, at) => t >= at && !window[name] && (window[name] = true);
  boss.cam.show({ from: new boss.THREE.Vector3(3.8, 1.5, 12.6), at: new boss.THREE.Vector3(0, 1.45, 15), rate: 9 }, true);
  return { jump: once("a", 0.5) || once("b", 0.8) };
}`;

/** Tells of everything that hits her, in the console. */
const tell = `(boss) => {
  const hit = boss.player.hit;
  boss.player.hit = (what) => {
    const did = hit(what);
    const move = boss.story.foe?.actor.move;
    if (did) console.warn("HIT", did, move, "height", boss.player.pos.y.toFixed(2));
    return did;
  };
}`;

/** Stays beside the dragon and jumps over his tail (needs a clip called tail). */
const overTail = `(boss, t) => {
  const { player, story, cam } = boss;
  const f = story.foe;
  if (!f || story.watching) return {};
  if (f.actor.move !== "tail") {
    window.since = undefined;
    const dx = f.pos.x - player.pos.x, dz = f.pos.z - player.pos.z;
    const a = Math.atan2(dx, dz) - cam.yaw;
    return Math.hypot(dx, dz) > 3.6 ? { x: Math.sin(a), y: Math.cos(a) } : {};
  }
  if (window.since === undefined) { window.since = t; window.jumped = false; console.warn("TAIL at", t.toFixed(2)); }
  if (!window.jumped && t - window.since > boss.cast.dragon.moves.tail.hit / boss.cast.dragon.moves.tail.rate - 0.1) { window.jumped = true; return { jump: true }; }
  return {};
}`;

/** Lifts the shield again and again towards the rival, so that some shards are caught at the right moment. */
const mirror = `(boss, t) => ({ shield: t % 0.5 < 0.3 })`;

/** One figure from close by: untouched, then after each of six hits. who: name in cast, side and far: where the camera stands. */
const colours = (who, side, far) => `(boss, t) => {
  const { cast, foes, player, cam, THREE } = boss;
  const foe = foes.${who};
  const { skin } = cast.${who};
  if (!window.level) {
    window.level = [0];
    Object.defineProperty(foe ? skin.ember : skin.frost, "value", { get: () => window.level[0], set() {} });
  }
  window.level[0] = Math.min(1, Math.max(0, Math.floor((t - 1.3) / 0.2) / 6)); // six hits
  const at = foe ? foe.pos : player.pos;
  const from = new THREE.Vector3(at.x + ${far * side}, at.y + ${far * 0.32}, at.z + ${far});
  cam.show({ from, at: new THREE.Vector3(at.x, at.y + ${far * 0.24}, at.z), rate: 60 }, true);
  const once = (name, when) => t >= when && !window[name] && (window[name] = true);
  return { jump: ${who === "fox"} && (once("a", 0.1) || once("b", 0.4)) };
}`;
const three = { shots: [1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.6], seconds: 2.7 };
const front = "(boss) => boss.player.place(0, 15, 0.3)";

/** A blow against the golem, then one against her, from the side. */
const impacts = `(boss, t) => {
  const { foes, player, cam, THREE } = boss;
  const once = (name, at) => t >= at && !window[name] && (window[name] = true);
  if (once("near", 5.4)) player.place(0, foes.golem.pos.z + 1.75, Math.PI);
  if (t > 5.4) foes.golem.open = t < 6.9;
  cam.show({ from: new THREE.Vector3(3.4, 1.5, foes.golem.pos.z + 2.6), at: new THREE.Vector3(0, 1.05, foes.golem.pos.z + 1.2), rate: 60 }, true);
  if (once("ouch", 7.6)) player.hit({ from: foes.golem.pos, heavy: false, block: false });
  return { strike: once("blow", 6) };
}`;

module.exports = {
  impacts: { query: "at=golem", seconds: 7.5, setup: "(boss) => { boss.story.begin('golem', true); boss.step(1 / 60); }", pilot: impacts, shots: [6.16, 6.24, 6.3, 6.42] },
  colours_hero: { query: "at=golem", ...three, setup: front, pilot: colours("hero", 0.3, 2.4) },
  colours_fox: { query: "at=golem", ...three, setup: "(boss) => boss.player.place(0, 15, 1.9)", pilot: colours("fox", 0, 2.2) },
  colours_golem: { query: "at=golem", ...three, pilot: colours("golem", 0.3, 5.6) },
  colours_dragon: { query: "at=dragon", ...three, pilot: colours("dragon", 0.5, 6.5) },
  tail: { query: "at=dragon", seconds: 60, setup: tell, pilot: overTail, shots: [] },
  mirror: { query: "at=rival", seconds: 40, setup: tell, pilot: mirror, shots: [] },
  fox: { query: "at=golem", seconds: 2.4, setup: "(boss) => boss.player.place(0, 15, 0.5)", pilot: fox, shots: [0.78, 0.95, 1.12, 1.32, 1.42, 1.55] },
  dragonform: { query: "at=rival", seconds: 12, pilot: quick, shots: [7.1, 8.4, 9.1, 9.55, 10.5, 11.3] },
  moves: { query: "at=golem", seconds: 7.5, setup: "(boss) => { boss.story.begin('golem', true); boss.step(1/60); boss.player.place(0, 15, 0.1); }", pilot: moves, shots: [0.3, 0.6, 0.7, 0.8, 0.95, 1.05, 1.2, 1.35, 1.5, 1.8, 2.7, 3.2, 5.15, 5.4, 6, 6.6] },
  forms: { query: "at=golem", seconds: 7, pilot: forms, shots: [0.5, 1.5, 1.8, 2, 2.3, 3] },
  scenes1: { query: "at=golem", seconds: 46, pilot: quick, shots: every(4, 45, 2.4) },
  scenes2: { query: "at=rival", seconds: 50, pilot: quick, shots: [3, 5, 7.2, 9.2, 10.5, 12, 15, 16.5, 17.5, 18.3, 19.5, 21, 23, 27, 33, 40] },
  start: { seconds: 12, shots: [0.1, 1, 2.5, 4.4, 7, 9, 11], pilot: `(boss, t) => t > 5.5 && t < 7.5 ? { x: 0, y: -1 } : {}` },
  whole: { seconds: 420, pilot: bot, shots: [] },
  golem: { query: "at=golem", seconds: 60, pilot: bot, shots: [5, 8, 11, 14, 17, 20, 25, 30, 35, 40, 45, 50, 55] },
  rival: { query: "at=rival", seconds: 60, pilot: bot, shots: [2, 4, 6, 8, 10, 12, 16, 20, 25, 30, 35, 40, 45, 50] },
  dragon: { query: "at=dragon", seconds: 60, pilot: bot, shots: [5, 7, 13, 15, 16, 17, 18, 19, 20, 30, 31, 32, 33, 34, 35, 50] },
};
