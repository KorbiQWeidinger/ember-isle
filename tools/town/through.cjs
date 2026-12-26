// Plays the whole opening by itself, from her bed to the page of the final fight, and prints what happens.
// usage: node tools/town/through.cjs <folder for pictures> [chapter to start in]
const { chromium } = require("playwright");
const { MAC } = require("../check/inspect.cjs");
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "../..");
const [out, at = "wake"] = process.argv.slice(2);

/** Runs in the page: sets up window.play(seconds), which plays on and says what changed. */
function bot() {
  const { town } = window;
  const { player, wolves, story, cam, place, crowd } = town;
  const wish = { x: 0, y: 0, turn: 0, tilt: 0 };
  town.input.read = () => ({ ...wish });
  /** Whoever moves over the ground moves her legs. The angle of a thigh is asked, not the clips. */
  const thighs = {};
  let still = 0;
  const walks = (dt) => {
    const thigh = (thighs[player.form] ??= { bone: null, was: null });
    thigh.bone ??= town.cast[player.form].actor.root.getDescendants(false).find((o) => /UpLeg|rearUpr/.test(o.name));
    if (!thigh.bone) throw Error(`No thigh in ${player.form}`);
    const now = thigh.bone.rotationQuaternion.asArray();
    const moved = thigh.was ? Math.max(...now.map((v, i) => Math.abs(v - thigh.was[i]))) : 1;
    thigh.was = now;
    still = moved < 1e-5 && player.speed > 0.6 && !player.airborne ? still + dt : 0;
    if (!(still < 0.3)) throw Error(`Her legs stand still while she moves: ${player.form}, ${story.chapter}, ${player.speed.toFixed(1)} m/s, move ${town.cast[player.form].actor.move}`);
  };
  // Like a real clock: the first frame lasts 0 s, later ones as long as 120 or 30 pictures a second, now and then again 0
  const beats = [1 / 30, 1 / 30, 1 / 60, 1 / 20, 1 / 120, 0, 7 / 120];
  town.step(0);
  let time = 0, last = "", stuck = 0, tries = 0, aside = 0, side = 1, leg = 0;
  const house = (id) => place.houses.find(id);
  const inside = (id, x, z) => { const p = house(id).toWorld(x, z); return [p.x, p.z]; };
  const step = (id) => [house(id).step.x, house(id).step.z];
  const listened = (id) => () => { const p = crowd.find(id); return p.next >= p.lines.length && !crowd.partner && !story.watching; };
  const beside = (id) => { const { pos, rest } = crowd.find(id); return [[pos.x + Math.sin(rest) * 1.8, pos.z + Math.cos(rest) * 1.8], listened(id)]; };
  // [where, until]: until is what must have happened before she walks on
  const legs = [
    [inside("home", 0.2, 0.9), listened("halvard")], [step("home")], beside("kol"), beside("berta"), beside("jory"), beside("child-1"),
    [step("inn")], [inside("inn", 1.25, 1.4)], [inside("inn", 1.2, 0.5), listened("ferenc")], [inside("inn", -2.6, 1.3), () => crowd.find("korbi").gone && window.remembered && !story.watching && !crowd.partner],
    [inside("inn", 1.25, 1.4)], [step("inn")], [step("workshop")], [inside("workshop", 0.2, 0.7), listened("maja")], [step("workshop")],
  ];
  const goals = {
    town: () => {
      if (place.golden) window.remembered = true;
      while (legs[leg]) {
        const [p, until] = legs[leg];
        const near = Math.hypot(p[0] - player.pos.x, p[1] - player.pos.z) < (until ? 0.7 : 1);
        if (!near || (until && !until())) return near ? null : p;
        leg++;
      }
      return [2.6, -2.6];
    },
    feast: () => [1.4, -5.2], attack: () => [9.9, -5.6], doors: () => step("inn"),
    morning: () => (place.gate > 0.9 ? [-5, 42] : [-6.2, 15.6]),
  };
  goals.wake = goals.town;
  window.play = async (seconds) => {
    const log = [];
    for (let i = 0; i < seconds * 30; i++) {
      const dt = beats[i % beats.length];
      time += dt;
      Object.assign(wish, { strike: false, jump: false, change: false, shield: false, x: 0, y: 0, turn: 0, tilt: 0, looking: false });
      if (place.golden) window.remembered = true;
      const wolf = town.can.sword && wolves.nearest();
      const goal = story.watching ? null : wolf ? [wolf.pos.x, wolf.pos.z] : goals[story.chapter]?.();
      if (goal) {
        // Out of a room through its door, else over the stairs
        const room = place.houses.inside;
        const there = place.houses.at(...goal);
        let way = { x: goal[0], z: goal[1] };
        if (room && room !== there) way = room.toWorld(room.gap, 3);
        else if (!room && there) way = Math.hypot(there.step.x - player.pos.x, there.step.z - player.pos.z) < 0.8 || window.entering ? there.door : there.step;
        window.entering = way === there?.door;
        way = place.next(player.pos, way);
        const [dx, dz] = [way.x - player.pos.x, way.z - player.pos.z];
        const d = Math.hypot(dx, dz);
        if (wolf && d < 1.7) wish.strike = i % 7 === 0;
        else if (d > 0.4) {
          const before = window.was ?? player.pos.clone();
          stuck = Math.hypot(before.x - player.pos.x, before.z - player.pos.z) < 0.012 ? stuck + 1 : 0;
          if (stuck > 25) log.push(`stuck at ${player.pos.x.toFixed(1)}, ${player.pos.z.toFixed(1)} on the way to ${way.x.toFixed(1)}, ${way.z.toFixed(1)}`), [aside, stuck, side, tries] = [26, 0, -side, tries + 1];
          if (d < 0.8 || Math.random() < 0.002) tries = 0;
          if (tries > 5) (tries = 0), log.push(`HELPED to ${way.x.toFixed(1)}, ${way.z.toFixed(1)}`), player.place(way.x, way.z, 0);
          const a = Math.atan2(dx, dz) - cam.yaw + (aside-- > 0 ? side * 1.5 : 0);
          [wish.x, wish.y] = [Math.sin(a), Math.cos(a)];
        }
      }
      window.was = player.pos.clone();
      town.step(dt);
      walks(dt);
      if (town.stock.missing) await town.stock.working;
      window.peak = Math.max(window.peak ?? 0, town.stock.bytes);
      if (window.peak > 1190 * 1048576) throw Error("Stock MiB " + window.peak / 1048576);
      const now = [story.chapter, story.watching ? "scene" : "", player.form, `cold ${player.cold}`, `wolves ${wolves.alive.length}`, `heard ${crowd.heard}`, `leg ${leg}`, place.houses.inside?.id ?? ""].join(" ");
      if (now !== last) log.push(`${time.toFixed(0)} s  ${(last = now)}`);
    }
    town.draw();
    return { log, peak: window.peak / 1048576, chapter: story.chapter, at: player.pos.asArray().map((v) => +v.toFixed(1)), picture: town.canvas.toDataURL("image/jpeg", 0.85) };
  };
}

(async () => {
  const { createServer } = await import(path.join(root, "node_modules/vite/dist/node/index.js"));
  const server = await createServer({ root, server: { port: 0, hmr: false, watch: null }, logLevel: "error", cacheDir: `/tmp/vite-${process.pid}` });
  await server.listen();
  const browser = await chromium.launch(process.env.TOWN_CHROME ? { channel: "chrome", headless: true, args: ["--mute-audio"] } : { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, userAgent: MAC });
  let errors = 0;
  page.on("console", (m) => m.type() === "error" && (errors++, console.log("!", m.text().slice(0, 600))));
  page.on("pageerror", (e) => (errors++, console.log("ERROR", e.stack.slice(0, 900))));
  const home = `http://localhost:${server.httpServer.address().port}`;
  await page.goto(`${home}/town/?inspect&at=${at}`);
  await page.waitForFunction(() => window.town || !document.getElementById("trouble").hidden, null, { timeout: 100000, polling: 300 });
  fs.mkdirSync(out, { recursive: true });
  await page.evaluate(bot);
  let n = 0, reached = false;
  const started = Date.now();
  while (!reached && Date.now() - started < 400000) {
    const part = await page.evaluate(() => window.play(12)).catch((e) => (/navigat|destroyed|window.play is not a function/i.test(e.message) ? (console.log(e.message.slice(0, 300)), null) : Promise.reject(e)));
    if (!part) { reached = true; break; }
    console.log(part.log.join("\n") || "...", ` she ${part.at} peak ${part.peak.toFixed(2)} MiB`);
    fs.writeFileSync(path.join(out, `${String(n++).padStart(2, "0")}-${part.chapter}.jpg`), Buffer.from(part.picture.split(",")[1], "base64"));
    reached = new URL(page.url()).pathname === "/fight/";
  }
  if (reached) {
    await page.waitForURL(home + "/fight/", { waitUntil: "load" });
    await page.waitForTimeout(12000);
    await page.screenshot({ path: path.join(out, "fight.jpg"), type: "jpeg" });
  }
  console.log(reached ? `the fight's page is open: ${page.url().replace(home, "")}` : "DID NOT GET TO THE FIGHT", `errors ${errors}`);
  await browser.close();
  await server.close();
  process.exit(reached && !errors ? 0 : 1);
})().catch((e) => (console.log(e), process.exit(1)));
