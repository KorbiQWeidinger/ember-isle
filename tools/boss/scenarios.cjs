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

/** Behind the shield: standing, to the left, to the right, back and ahead; seen from the side. */
const guard = `(boss, t) => {
  const { foes, player, cam, THREE } = boss;
  const once = (name, at) => t >= at && !window[name] && (window[name] = true);
  foes.golem.halt();
  if (once("near", 0.02)) player.place(0, foes.golem.pos.z + 6, Math.PI);
  const p = player.pos;
  cam.show({ from: new THREE.Vector3(p.x + 1.5, 1.2, p.z - 2.1), at: new THREE.Vector3(p.x, 0.7, p.z), rate: 60 }, true);
  const step = Math.floor((t - 0.8) / 0.9);
  const [x, z] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]][step] ?? [0, 0];
  const a = Math.atan2(x, z) - cam.yaw;
  return { shield: t > 0.3, x: x || z ? Math.sin(a) : 0, y: x || z ? Math.cos(a) : 0 };
}`;

/** Every attack that brings ice out of the floor or the sky, from a little above; she stays out of it. */
const ices = `(boss, t) => {
  const { cam, foes, hazards, fx, player, THREE } = boss;
  const once = (name, at) => t >= at && !window[name] && (window[name] = true);
  foes.golem.update = () => {};
  player.place(0, 20, Math.PI);
  cam.show({ from: new THREE.Vector3(5, 4.2, 19), at: new THREE.Vector3(0, 0, 9), rate: 60 }, true);
  if (once("a", 0.1)) window.zone = fx.zones.open({ x: 0, z: 9, reach: 6.2 });
  if (t < 0.9) window.zone?.warn(t / 0.8);
  if (once("b", 0.9)) hazards.wave(window.zone);
  if (once("c", 3)) window.line = fx.zones.open({ shape: "line", x: -5, z: 5, turn: 0.9, reach: 13, wide: 0.85 });
  if (once("d", 3.2)) hazards.row(window.line);
  if (once("e", 5)) for (const [x, z] of [[0, 9], [2, 7], [-2, 10], [-1, 13]]) hazards.icicle(x, z);
  if (once("f", 7.5)) hazards.patch(0, 10, 1.7);
  return {};
}`;

/** She is hit six times and freezes, from close by. */
const frost = (as) => `(boss, t) => {
  const { cam, foes, player, THREE } = boss;
  const once = (name, at) => t >= at && !window[name] && (window[name] = true);
  foes.golem.update = () => {};
  if (once("near", 0.02)) player.place(0, 15, 0.3);
  const p = player.pos;
  const low = player.form === "fox";
  cam.show({ from: new THREE.Vector3(p.x + 0.7, low ? 0.9 : 1.2, p.z + (low ? 2 : 2.3)), at: new THREE.Vector3(p.x, low ? 0.35 : 0.72, p.z), rate: 60 }, true);
  for (let i = 0; i < 6; i++) if (once("hit" + i, 1.2 + i * 1.9)) player.hit({ from: { x: p.x, z: p.z + 3 }, block: false });
  return { jump: ${as === "fox"} && (once("a", 0.1) || once("b", 0.4)) };
}`;

/** Counts what she suffers: how often she is hit and frozen, and in how much of the fight she or a flying enemy is outside the picture. */
const count = `(boss) => {
  const n = (window.n = { hits: 0, frames: 0, her: 0, foe: 0, air: 0, lost: 0 });
  const hit = boss.player.hit;
  boss.player.hit = (what) => { const did = hit(what); if (did === "hit") { n.hits++; if (boss.player.frozen) n.frozen = (n.frozen ?? 0) + 1; } return did; };
  const spot = new boss.THREE.Vector3();
  const seen = (x, y, z) => { spot.set(x, y, z).project(boss.camera); return Math.abs(spot.x) < 1 && Math.abs(spot.y) < 1 && spot.z < 1; };
  window.look = (t) => {
    const f = boss.story.foe;
    if (!f?.alive || boss.story.watching) return;
    n.frames++;
    const p = boss.player.pos;
    if (!seen(p.x, p.y + 0.7, p.z)) n.her++;
    if (!seen(f.pos.x, f.pos.y + (f.flying ? 3.6 : f.high * 0.55), f.pos.z)) n.foe++;
    if (f.flying) { n.air++; if (!seen(f.pos.x, f.pos.y + 3.6, f.pos.z)) n.lost++; }
    if (n.frames % 600 === 0) console.warn("COUNT", t.toFixed(0), boss.story.chapter, JSON.stringify(n));
  };
}`;
/** Walks at the enemy and strikes without a pause, never dodges. */
const mash = `(boss, t) => {
  const { player, cam, story } = boss;
  look(t);
  if (story.foe !== window.whom) { window.whom = story.foe; console.warn("NOW", t.toFixed(1), story.chapter, JSON.stringify(n)); }
  const f = story.foe;
  if (!f || story.watching) return {};
  const a = Math.atan2(f.pos.x - player.pos.x, f.pos.z - player.pos.z) - cam.yaw;
  return { x: Math.sin(a), y: Math.cos(a), strike: Math.round(t * 60) % 9 === 0 };
}`;
/** Changes form again and again next to the enemy. */
const flicker = `(boss, t) => ({ ...(${mash})(boss, t), strike: false, change: Math.round(t * 60) % 7 === 0 })`;
const counted = `(boss, t) => { look(t); return (${bot})(boss, t); }`;

/** The golem beaten at once: he thanks her and opens the gate. */
const hunt = `(boss) => { const f = boss.foes.dragon; f.hunted = () => true; }`;
const archer = (good) => `(boss, t) => {
  const f = boss.foes.dragon;
  if (f.alive && !window.hurt) { window.hurt = true; f.hurt(8, f.pos, true); }
  if (f.aloft !== window.up) { console.warn(t.toFixed(2), f.aloft ? "up" : "down", f.health.toFixed(1)); window.up = f.aloft; }
  const lit = f.aloft && f.skin.glow.value > 3;
  if (lit && !window.lit) { window.flares = (window.flares ?? 0) + 1; if (${good} && window.flares % 2) console.warn(t.toFixed(2), "arrow", f.shot(f.targets()[0]), JSON.stringify(f.targets().map((p) => [p.name, +p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)]))); }
  window.lit = lit;
  if (f.aloft) { const v = new boss.THREE.Vector3(); const { x, y, z } = f.targets()[1]; v.set(x, y, z).project(boss.camera); window.air = (window.air ?? 0) + 1; if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || v.z > 1) window.out = (window.out ?? 0) + 1; }
  if (!f.aloft && window.air) { console.warn("frames in the air", window.air, "outside the picture", window.out ?? 0); window.air = 0; }
  return (${bot})(boss, t);
}`;

/** Fights as usual and takes the bow while the dragon is in the air. drawn: draws it fully each time. */
const bowman = (drawn) => `(boss, t) => {
  const f = boss.foes.dragon;
  if (f.alive && !window.hurt) { window.hurt = true; f.hurt(8, f.pos, true); }
  if (f.aloft !== window.up) {
    console.warn(t.toFixed(2), f.aloft ? "up" : "down", f.health.toFixed(1), "arrows", window.shot ?? 0, "through", window.through ?? 0);
    window.up = f.aloft;
    boss.belt.take(f.aloft ? 1 : 0);
  }
  if (!window.shoot) { window.shoot = f.shot; f.shot = (...a) => { const r = window.shoot(...a); if (f.aloft) { window.shot = (window.shot ?? 0) + 1; if (r) { window.through = (window.through ?? 0) + 1; console.warn(t.toFixed(2), "through", a[0].name, a[1] ? "drawn" : "quick"); } } return r; }; }
  const move = (${bot})(boss, t);
  if (!f.aloft) return move;
  const c = t % 1.5;
  return { x: move.x, y: move.y, ...(${drawn} ? { shield: c < 1.1, strike: c >= 1 && c < 1.02 } : { strike: t % 0.5 < 0.018 }) };
}`;
/** The usual fight with another thing in her hand. */
const holding = (slot) => `(boss, t) => { boss.belt.take(${slot}); return (${bot})(boss, t); }`;

/** Knows only the sword. strikes: strikes at him in the air as well, and so gets the bow. */
const swordsman = (strikes) => `(boss, t) => {
  const f = boss.foes.dragon;
  if (f.aloft !== window.up) { console.warn(t.toFixed(2), f.aloft ? "up" : "down", f.health.toFixed(1), boss.belt.hand); window.up = f.aloft; }
  if (boss.belt.hand !== window.had) console.warn(t.toFixed(2), "holds", window.had = boss.belt.hand);
  if (!f.alive && !window.won && t > 5) { window.won = true; console.warn(t.toFixed(2), "won"); }
  const move = (${bot})(boss, t);
  return f.aloft && ${strikes} ? { x: move.x, y: move.y, strike: f.pos.y > 1 && t % 0.8 < 0.018 } : move;
}`;

module.exports = {
  swordonly: { query: "at=dragon", seconds: 100, pilot: swordsman(false), shots: every(29.5, 37, 0.5) },
  findsbow: { query: "at=dragon", seconds: 100, pilot: swordsman(true), shots: [] },
  bow: { query: "at=dragon", seconds: 50, pilot: bowman(true), shots: every(11, 25, 0.7) },
  quickbow: { query: "at=dragon", seconds: 50, pilot: bowman(false), shots: every(11, 25, 1.4) },
  hammer: { seconds: 60, pilot: holding(2), shots: every(5, 20, 1) },
  gate: { query: "at=golem", seconds: 33, pilot: quick, shots: every(11, 32, 1.4) },
  /** The faces from close by, speaking with a made-up voice. */
  talk: { query: "at=rival", seconds: 2.7, pilot: `(boss, t) => {
    const V = boss.THREE.Vector3; const { cast, player, foes } = boss;
    const who = t < 1.4 ? "hero" : "rival"; const at = who === "hero" ? player.pos : foes.rival.pos; const h = who === "hero" ? player.heading : foes.rival.heading;
    boss.sound.voiceOf = (name) => (name === who ? { loud: [0, 0.18, 0.18, 0.05][Math.floor(t * 5) % 4], high: Math.floor(t * 5) % 4 === 2 ? 1 : 0 } : null);
    boss.cam.show({ from: new V(at.x + Math.sin(h + 0.35) * 0.75, at.y + (who === "hero" ? 1.1 : 1.45), at.z + Math.cos(h + 0.35) * 0.75), at: new V(at.x, at.y + (who === "hero" ? 1.08 : 1.4), at.z), rate: 60 }, true); return {}; }`, shots: [0.98, 1.18, 1.38, 1.58, 1.78, 1.98, 2.18, 2.38] },
  /** The fox bites twice, seen from the side; the dragon roars and breathes. */
  jaws: { query: "at=golem", seconds: 2.4, setup: "(boss) => { boss.story.begin('golem', true); boss.step(1 / 60); }", pilot: `(boss, t) => { const once = (n, at) => t >= at && !window[n] && (window[n] = true); const p = boss.player.pos; const h = boss.player.heading + 1.2; const V = boss.THREE.Vector3;
    boss.cam.show({ from: new V(p.x + Math.sin(h) * 1.7, 0.75, p.z + Math.cos(h) * 1.7), at: new V(p.x, 0.45, p.z), rate: 60 }, true); return { change: once("a", 0.05), strike: once("b", 1.2) || once("c", 1.62) }; }`, shots: [1.25, 1.32, 1.39, 1.46, 1.53, 1.7, 1.8, 1.9] },
  /** Around the forecourt, away from the gate. */
  plain: { query: "at=golem", seconds: 4.2, pilot: `(boss, t) => { const V = boss.THREE.Vector3; const a = Math.floor(t); boss.cam.show({ from: [new V(0, 2.2, 5), new V(-6, 2, 10), new V(6, 2, 10), new V(0, 6, 9)][a % 4], at: [new V(0, 1, 26), new V(14, 1, 24), new V(-14, 1, 24), new V(0, 0, 30)][a % 4], rate: 60 }, true); return {}; }`, shots: [0.9, 1.9, 2.9, 3.9] },
  // Without a chapter in the address: AS="at=rival" node tools/boss/play.cjs mash ...
  // The dragon over the hall, with arrows from nowhere: every second flare is hit; soarlong: none is
  soar: { query: "at=dragon", seconds: 43, setup: hunt, pilot: archer(true), shots: [11.5, 12.2, 12.9, 13.6, 14.3, 15, 15.6, 16.2, 17, 18, 19, 20, 20.4, 20.8, 21.4, 22, 31, 32, 32.6, 33, 33.4, 33.9, 34.3, 34.7, 35.2, 35.7, 36.2, 37, 39, 40.5, 41, 41.5, 42] },
  soarlong: { query: "at=dragon", seconds: 60, setup: hunt, pilot: archer(false), shots: every(4, 56, 4) },
  // A heavy blow every second: the enemy stumbles, but not more often than every 5 s
  stumble: { seconds: 40, setup: count, quiet: true, shots: [], pilot: `(boss, t) => {
    const f = boss.story.foe; const move = f?.actor.move;
    if (f?.alive && Math.round(t * 60) % 60 === 0 && f.stagger()) console.warn(t.toFixed(1), "stumbles out of", move);
    look(t); return (${bot})(boss, t); }` },
  mash: { seconds: 100, setup: count, pilot: mash, shots: [], quiet: true },
  flicker: { seconds: 30, setup: count, pilot: flicker, shots: [], quiet: true },
  // The dragon falls with her close to a wall: PLACE (0 to 7) is where, all around the hall
  pillar: { query: "at=dragon", seconds: 15, pilot: `(boss, t) => { const f = boss.foes.dragon; const n = new URLSearchParams(location.search).get("place") ?? 0;
    if (f.alive && !boss.story.watching) { const a = n * 0.785 + 0.99; boss.player.place(9.5 * Math.sin(a), -18 + 9.5 * Math.cos(a), a + 3.14); f.pos.set(6.1 * Math.sin(a), 0, -18 + 6.1 * Math.cos(a)); if (t > 4) f.hurt(99, f.pos, true); } return {}; }`, shots: [5, 7.5, 10, 12.5] },
  /** Her back to a wall of the forecourt, the golem in front of her, all the way round. */
  backs: { query: "at=golem", seconds: 33, setup: count, pilot: `(boss, t) => { const f = boss.foes.golem; const n = Math.floor(t / 4); const a = n * 0.785 + 3.14;
    if (f.alive && !boss.story.watching) { f.health = 30; boss.player.place(9.3 * Math.sin(a), 13 + 9.3 * Math.cos(a), a + 3.14); f.pos.set(5 * Math.sin(a), 0, 13 + 5 * Math.cos(a)); } return {}; }`, shots: every(7.8, 32, 4) },
  calm: { seconds: 60, setup: count, quiet: true, shots: [], pilot: `(boss, t) => {
    const d = new boss.THREE.Vector3(); boss.camera.getWorldDirection(d); const f = boss.story.foe;
    if (window.dir && f?.alive && !boss.story.watching) { const v = d.angleTo(window.dir) * 57.3 * 60; (window.vs ??= []).push(v); const j = Math.abs(v - (window.v0 ?? v)); window.v0 = v; if (d.y < -0.643) window.steep = (window.steep ?? 0) + 1; if (j > 100) window.jerks = (window.jerks ?? 0) + 1; }
    window.dir = d;
    if (Math.abs(t - 59.9) < 0.01) { const s = [...window.vs].sort((a, b) => a - b); console.warn("CALM", s.length, "deg/s median", s[s.length >> 1].toFixed(0), "95%", s[Math.floor(s.length * 0.95)].toFixed(0), "99%", s[Math.floor(s.length * 0.99)].toFixed(0), "most", s.at(-1).toFixed(0), "jerks", window.jerks ?? 0, "looks down more than 40 degrees", Math.round((100 * (window.steep ?? 0)) / s.length) + "%"); }
    return (${bot})(boss, t); }` },
  counted: { seconds: 60, setup: count, pilot: counted, shots: every(5, 57, 3.2), quiet: true },
  frost_hero: { query: "at=golem", seconds: 14, pilot: frost("hero"), shots: [1, 2.9, 4.8, 6.7, 8.6, 10.5, 11.2, 11.9] },
  frost_fox: { query: "at=golem", seconds: 14, pilot: frost("fox"), shots: [1, 2.9, 4.8, 6.7, 8.6, 10.5, 11.2, 11.9] },
  ices: { query: "at=golem", seconds: 8.6, setup: "(boss) => { boss.story.begin('golem', true); boss.step(1 / 60); }", pilot: ices, shots: [0.8, 1.05, 1.2, 1.4, 1.6, 1.9, 3.4, 3.7, 4, 5.4, 5.75, 5.9, 6.1, 6.6, 6.8, 8.4] },
  guard: { query: "at=golem", seconds: 5.4, setup: "(boss) => { boss.story.begin('golem', true); boss.step(1 / 60); }", pilot: guard, shots: [1.2, 1.5, 2.1, 2.3, 2.5, 3, 3.2, 3.4, 3.9, 4.1, 4.3, 4.8, 5, 5.2] },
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
  // The whole fight, and how much the graphics card holds (MiB) whenever that changes
  ending: { query: "at=dragon", seconds: 34, pilot: `(boss, t) => { const mb = Math.round(boss.stock.bytes / 1048576); if (mb > (window.most ?? 0)) console.warn(t.toFixed(1), "MiB", (window.most = mb)); return (${quick})(boss, t); }`, shots: [9.5, 14, 24.5, 33] },
  memory: { seconds: 260, quiet: true, shots: [], pilot: `(boss, t) => {
    const mb = Math.round(boss.stock.bytes / 1048576);
    window.most = Math.max(window.most ?? 0, mb);
    if (Math.abs(mb - (window.told ?? 0)) > 25) { console.warn(t.toFixed(1), boss.story.chapter, mb, "most", window.most, "waits for", boss.stock.missing); window.told = mb; }
    const f = boss.story.foe;
    if (f?.alive && !boss.story.watching && Math.round(t * 60) % 120 === 0) f.hurt(0.8, f.pos, true);
    return (${bot})(boss, t);
  }` },
  whole: { seconds: 420, pilot: bot, shots: [] },
  golem: { query: "at=golem", seconds: 60, pilot: bot, shots: [5, 8, 11, 14, 17, 20, 25, 30, 35, 40, 45, 50, 55] },
  rival: { query: "at=rival", seconds: 60, pilot: bot, shots: [2, 4, 6, 8, 10, 12, 16, 20, 25, 30, 35, 40, 45, 50] },
  dragon: { query: "at=dragon", seconds: 60, pilot: bot, shots: [5, 7, 13, 15, 16, 17, 18, 19, 20, 30, 31, 32, 33, 34, 35, 50] },
};
