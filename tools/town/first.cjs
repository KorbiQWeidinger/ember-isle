// Plays the first morning (SC003) in every order somebody may play it in, without a graphics card, and says what went wrong.
// usage: node tools/town/first.cjs [folder for pictures] [names of paths, with commas]
const fs = require("fs");
const path = require("path");
const { inspect } = require("../check/inspect.cjs");
const [, , out, only] = process.argv;

/** Meshy's pieces that are not there yet: other furniture lends its name, so that every line is tried. Nobody sees this. */
const LENT = { "clothes-rack": "", map: "bed", stones: "bench", drawing: "curtains", portrait: "door" };
const lend = {
  name: "lend",
  transform: (code, id) => id.endsWith("/town/SC003.js") ? code.replace(/piece: "([\w-]+)"/g, (all, piece) => (LENT[piece] && !/\["(map|stones|drawing|portrait)"/.test(PLAN) ? `piece: "${LENT[piece]}"` : all)) : null,
};
const PLAN = fs.readFileSync(path.join(__dirname, "../../src/town/plan.js"), "utf8");

/** Runs in the page: hands and eyes for a path. */
function hands() {
  const { town } = window;
  const { player, cam, voice, words, place, spots, sound, menu, stock } = town;
  const T = (window.T = { said: [], cut: [], bad: [], time: 0, subs: [], tasks: [] });
  const rooms = Object.fromEntries(["loft", "home"].map((id) => [id, place.houses.find(id)]));
  let wish = {};
  let before = null;
  town.input.read = () => ({ x: 0, y: 0, turn: 0, tilt: 0, looking: false, menu: {}, ...wish });
  const say = voice.say;
  voice.say = (line, from) => {
    const [was, left] = [voice.line?.id, voice.speaking];
    const done = say(line, from);
    if (done) {
      T.said.push(line.id);
      T.subs.push(document.getElementById("subtitle").textContent);
      if (left) T.cut.push([was, line.id]);
    }
    return done;
  };
  T.is = (what, ok) => ok || T.bad.push(what);
  T.step = async (press = {}) => {
    wish = { ...wish, ...press };
    town.step(1 / 30);
    town.scene.updateTransformMatrix(true);
    wish = Object.fromEntries(Object.entries(wish).filter(([k]) => ["x", "y"].includes(k)));
    T.time += 1 / 30;
    const task = document.getElementById("task");
    if (task.textContent !== before) T.tasks.push((before = task.textContent));
    if (stock.missing) await stock.working;
    if (!(Math.round(T.time * 30) % 60)) await new Promise((r) => setTimeout(r));
  };
  T.until = async (what, ok, most = 40) => {
    for (let t = 0; t < most; t += 1 / 30) {
      if (ok()) return true;
      await T.step();
    }
    T.bad.push(`waited ${most} s for: ${what}`);
    return false;
  };
  T.wait = async (s) => { for (let t = 0; t < s; t += 1 / 30) await T.step(); };
  T.steer = (x, z) => {
    const [dx, dz] = [x - player.pos.x, z - player.pos.z];
    const d = Math.hypot(dx, dz) || 1;
    const [s, c] = [Math.sin(cam.yaw), Math.cos(cam.yaw)];
    const k = Math.min(1, Math.max(0.35, d * 1.5));
    Object.assign(wish, { x: ((c * dx - s * dz) / d) * k, y: ((s * dx + c * dz) / d) * k });
    return d;
  };
  /** On foot, by way of the free middle of the room. */
  T.walk = async (room, points, { near = 0.14, most = 12, stop = () => false } = {}) => {
    for (const [x, z] of points) {
      const at = rooms[room].toWorld(x, z);
      let t = 0;
      while (T.steer(at.x, at.z) > near && !stop()) {
        await T.step();
        if ((t += 1 / 30) > most) {
          const p = player.pos;
          T.bad.push(`does not get to ${room} ${x},${z}: ${(p.x - rooms[room].toWorld(0, 0).x).toFixed(2)},${(p.z - rooms[room].toWorld(0, 0).z).toFixed(2)}`);
          break;
        }
      }
    }
    wish = {};
    await T.step();
  };
  T.marks = () => JSON.parse(localStorage.getItem("ember-isle-progress"))?.marks ?? {};
  T.inside = () => place.houses.inside?.id;
  T.use = async (thought) => {
    T.is(`nothing to use for ${thought ?? "clothes"}`, spots.chosen);
    T.is(`another thing is chosen instead of ${thought}`, spots.chosen?.thought === thought);
    await T.step({ use: true });
  };
  T.face = async (x, z) => { const at = rooms.loft.toWorld(x, z); T.steer(at.x, at.z); for (let i = 0; i < 4; i++) await T.step(); wish = {}; await T.wait(0.2); };
  T.sight = async (thought, points, face, listen = true) => {
    await T.walk("loft", points);
    await T.face(...face);
    await T.use(thought);
    if (!listen) return;
    await T.until(`${thought} begins`, () => T.said.includes(thought), 25);
    await T.until(`${thought} ends`, () => !voice.speaking);
  };
  T.dress = async () => {
    await T.walk("loft", [[0.3, 0.4], [1.1, 0.75]]);
    await T.face(1.95, 0.85);
    await T.use();
    T.is("the menu is not open at the clothes", menu.open && document.getElementById("menu").dataset.page === "clothes");
    await T.wait(0.6);
    await T.step({ menu: { accept: true } });
    await T.until("dressed", () => town.clothes.worn, 6);
    await T.wait(1);
  };
  T.stairs = async () => T.walk("loft", [[0.3, 0.4], [-0.9, 1.25], [-2.75, 1.25]], { most: 4, stop: () => T.inside() === "home" });
  T.called = () => T.until("the call ends", () => T.marks().called, 45);
  T.down = async () => {
    T.is("does not get downstairs", await T.until("downstairs", () => (T.steer(...Object.values((({ x, z }) => ({ x, z }))(rooms.loft.toWorld(-2.75, 1.25)))), T.inside() === "home"), 10));
    wish = {};
    await T.wait(1);
  };
  T.meet = async () => {
    await T.walk("home", [[0.4, 0.55], [-0.2, 0.4]], { stop: () => T.marks().arrived });
    await T.until("Oruun smiles", () => T.marks().greeted, 15);
  };
  T.home = async () => { await T.stairs(); await T.down(); await T.meet(); };
}

const SIGHTS = {
  SC003_THOUGHT_001: [[[0.35, -1.3]], [0.62, -2.2]],
  SC003_THOUGHT_006: [[[-0.6, -0.8], [-1.25, -1.6]], [-1.25, -2.4]],
  SC003_THOUGHT_004: [[[-1.3, -1.5]], [-2.4, -1.6]],
  SC003_THOUGHT_002: [[[-1.3, -0.75]], [-2.4, -0.75]],
  SC003_THOUGHT_003: [[[-0.2, -1.4]], [-0.2, -2.35]],
  SC003_THOUGHT_005: [[[0.2, -0.7]], [0.85, -0.75]],
};
const CALL = ["SC003_ORUUN_001", "SC003_YLVI_001", "SC003_ORUUN_002"];
const count = (list, id) => list.filter((one) => one === id).length;

/** Each path: run(page helpers) and what must have been said. */
const PATHS = {
  "straight to the clothes": { run: async (at) => {
    await at(() => T.dress());
    await at(async () => { T.is("Oruun has not called yet, but she answers him", !T.said.includes("SC003_THOUGHT_007")); await T.called(); });
    await at(() => T.home());
  }, never: ["SC003_THOUGHT_007", "SC003_THOUGHT_008"], tasks: ["Meet Grandpa downstairs."] },
  "straight to the stairs": { run: async (at) => {
    await at(async () => { const t = T.time; await T.stairs().catch(() => {}); T.is("he does not call at once", T.said.includes("SC003_ORUUN_001") && T.time - t < 9); T.bad = T.bad.filter((b) => !b.includes("does not get to loft -2.75")); });
    await at(async () => { await T.called(); T.is("she left her room in her nightclothes", T.inside() === "loft"); });
    await at(async () => { await T.walk("loft", [[-0.9, 1.25]]); await T.stairs(); T.bad = T.bad.filter((b) => !b.includes("does not get to loft -2.75")); await T.wait(5); T.is("she went down in her nightclothes", T.inside() === "loft"); });
    await at(async () => { await T.dress(); await T.wait(5); await T.home(); });
  }, once: ["SC003_THOUGHT_008", "SC003_THOUGHT_007"], tasks: ["Get dressed and meet Grandpa downstairs.", "Meet Grandpa downstairs."] },
  "every object": { run: async (at) => {
    for (const [id, [points, face]] of Object.entries(SIGHTS)) await at(([id, points, face]) => T.sight(id, points, face), [id, points, face]);
    await at(async () => { await T.walk("loft", [[-0.6, -0.4]]); await T.called(); await T.dress(); await T.wait(5); await T.home(); });
  }, once: [...Object.keys(SIGHTS), "SC003_THOUGHT_007"] },
  "no object, she walks while he calls": { run: async (at) => {
    await at(async () => { await T.until("he calls", () => T.said.length, 14); T.is(`he calls after ${T.time.toFixed(1)} s`, T.time > 7.9 && T.time < 12.5); });
    await at(async () => { const p = town.player.pos.clone(); await T.walk("loft", [[0.6, 0.2], [-0.6, 0.4]]); T.is("she cannot walk while he speaks", town.player.pos.subtract(p).length() > 0.4 && town.voice.speaking); await T.called(); await T.dress(); await T.wait(5); await T.home(); });
  }, once: ["SC003_THOUGHT_007"], quiet: true },
  "she looks at things while he speaks": { run: async (at) => {
    await at(async () => {
      await T.walk("loft", [[-0.6, -0.8], [-1.25, -1.6]]);
      await T.until("he calls", () => T.said.length, 14);
      await T.face(-1.25, -2.4);
      await T.use("SC003_THOUGHT_006");
      await T.wait(0.5);
      await T.step({ use: true });
      await T.called();
      await T.until("the thought comes after the call", () => T.said.includes("SC003_THOUGHT_006"), 6);
      await T.until("the thought ends", () => !town.voice.speaking);
      await T.dress(); await T.wait(5); await T.home();
    });
  }, once: ["SC003_THOUGHT_006", "SC003_THOUGHT_007"] },
  "he calls while she thinks": { run: async (at) => {
    await at(async () => {
      await T.walk("loft", [[-0.6, -0.8], [-1.25, -1.6]]);
      await T.until("nearly ten seconds", () => T.time > 7.5, 12);
      await T.face(-1.25, -2.4);
      await T.use("SC003_THOUGHT_006");
      await T.called(); await T.dress(); await T.wait(5); await T.home();
    });
  }, once: ["SC003_THOUGHT_006"], first: "SC003_THOUGHT_006" },
  "the page is loaded again before she is dressed": { run: async (at, again) => {
    await at(async () => { await T.called(); });
    await again();
    await at(async () => { T.is("she wakes up dressed", !town.clothes.worn); T.is("not in her room", T.inside() === "loft"); await T.wait(12); T.is(`he calls again: ${T.said}`, !T.said.length); T.is("no task", T.tasks.includes("Get dressed and meet Grandpa downstairs.")); await T.dress(); await T.wait(5); await T.home(); });
  }, once: ["SC003_THOUGHT_007"] , resumed: true },
  "the page is loaded again after she is dressed, and downstairs": { run: async (at, again) => {
    await at(async () => { await T.called(); await T.dress(); await T.wait(4); });
    await again();
    await at(async () => { T.is("her day clothes are gone", town.clothes.worn); T.is("the clothes can be put on again", !(await (async () => { await T.walk("loft", [[0.3, 0.4], [1.1, 0.75]]); await T.face(1.95, 0.85); return town.spots.chosen; })())); await T.stairs(); await T.down(); });
    await again();
    await at(async () => { T.is(`she is not downstairs but in ${T.inside()}`, T.inside() === "home"); await T.meet(); });
    await again();
    await at(async () => { T.is("the chapter does not go on", town.story.chapter === "town"); await T.wait(3); T.is(`said again: ${T.said}`, !T.said.length); });
  }, resumed: true },
  "subtitles are on": { subtitles: true, run: async (at) => {
    await at(async () => { await T.sight("SC003_THOUGHT_001", [[0.35, -1.3]], [0.62, -2.2]); await T.called(); await T.dress(); await T.wait(5); T.is(`subtitles: ${JSON.stringify(T.subs)}`, T.subs.every(Boolean) && T.subs[0].startsWith("Kyran promised")); T.is("still there after the line", !document.getElementById("subtitle").textContent); await T.home(); });
  } },
  "the opening is skipped": { query: "at=dawn", run: async (at) => {
    await at(async () => {
      await T.wait(1);
      for (let i = 0; i < 400 && town.story.chapter !== "first"; i++) await T.step(i % 30 ? {} : { accept: true, pause: true, use: true });
      T.is(`chapter ${town.story.chapter}`, town.story.chapter === "first");
      if (town.menu.open) T.bad.push("the menu opened");
      await T.until("she can walk", () => !town.story.watching, 10);
      await T.called(); await T.dress(); await T.wait(5); await T.home();
    });
  } },
};

(async () => {
  const names = Object.keys(PATHS).filter((name) => !only || only.split(",").some((part) => name.includes(part)));
  const { browser, server, page: first } = await inspect({ chapter: "town", query: "at=first", width: 320, height: 200, plugins: [lend] });
  const base = `http://localhost:${server.httpServer.address().port}/town/?inspect&keep`;
  await first.close();
  let failed = 0;
  const play = async (name) => {
    const { run, never = [], once = [], tasks = [], query = "at=first", first: opens, resumed, subtitles } = PATHS[name];
    const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript((on) => localStorage.setItem("aythra-subtitles", on ? "on" : "off"), subtitles);
    const open = async (url) => {
      await page.goto(url);
      await page.waitForFunction(() => window.town?.draw, null, { timeout: 180000, polling: 300 });
      await page.evaluate(hands);
    };
    const bad = [];
    const said = [];
    const collect = async () => {
      const got = await page.evaluate(() => ({ bad: T.bad, said: T.said, cut: T.cut, tasks: T.tasks, subs: T.subs }));
      bad.push(...got.bad, ...got.cut.map((pair) => `cut off: ${pair.join(" by ")}`));
      said.push(...got.said);
      return got;
    };
    const began = Date.now();
    try {
      await open(`${base}&${query}`);
      await run((what, arg) => page.evaluate(what, arg), async () => (await collect(), await open(base)));
      const { tasks: seen, subs } = await collect();
      if (!subtitles && subs.some(Boolean)) bad.push("subtitles although they are off");
      for (const task of tasks) if (!seen.includes(task)) bad.push(`task not shown: ${task}`);
      const marks = await page.evaluate(() => T.marks());
      for (const mark of ["cinematic", "control", "called", "dressed", "taught", "down", "arrived", "greeted"]) if (!marks[mark] && !(mark === "cinematic" && query === "at=first")) bad.push(`not kept: ${mark}`);
      for (const id of CALL) if (count(said, id) !== 1) bad.push(`${id} ${count(said, id)} times`);
      for (const id of once) if (count(said, id) !== 1) bad.push(`${id} ${count(said, id)} times`);
      for (const id of never) if (said.includes(id)) bad.push(`${id} is said`);
      if (opens && said[0] !== opens) bad.push(`begins with ${said[0]}`);
      if (out) {
        fs.mkdirSync(out, { recursive: true });
        await page.evaluate(() => town.draw());
        await page.screenshot({ path: path.join(out, `${name.replace(/\W+/g, "-")}.jpg`), type: "jpeg" });
      }
    } catch (e) {
      bad.push(e.message.slice(0, 400));
    }
    bad.push(...errors.map((e) => `error: ${e}`));
    console.log(bad.length ? "FAIL" : "ok  ", name, `(${Math.round((Date.now() - began) / 1000)} s)`, said.map((id) => id.slice(6)).join(" "));
    for (const one of bad) console.log("      ", one);
    failed += bad.length > 0;
    await page.close();
  };
  const rest = [...names];
  await Promise.all([1, 2].map(async () => { while (rest.length) await play(rest.shift()); }));
  await browser.close();
  await server.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.log(e), process.exit(1)));
