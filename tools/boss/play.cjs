// Plays the boss fight without a graphics card: the clock is turned by hand and only the pictures asked for are drawn.
// usage: node tools/boss/play.cjs <scenario> <folder> [width height]     scenarios: tools/boss/scenarios.cjs
const { inspect } = require("../check/inspect.cjs");
const fs = require("fs");
const path = require("path");
const [, , name, out, width = "960", height = "540"] = process.argv;
const scenario = require("./scenarios.cjs")[name];

(async () => {
  const query = (scenario.query ?? "") + (process.env.AS ? `&${process.env.AS}` : "");
  const { page, browser, server } = await inspect({ query, width, height, sharp: scenario.sharp });
  fs.mkdirSync(out, { recursive: true });
  const fps = scenario.fps ?? 30;
  await page.evaluate(`window.pilot = ${scenario.pilot ?? "() => ({})"}; window.setup = ${scenario.setup ?? "() => {}"}; setup(boss)`);
  const total = Math.round(scenario.seconds * 60);
  const shots = scenario.film
    ? Array.from({ length: Math.ceil(((scenario.seconds - (scenario.from ?? 0)) * fps)) }, (_, i) => Math.round((scenario.from ?? 0) * 60 + (i * 60) / fps))
    : (scenario.shots ?? []).map((t) => Math.round(t * 60));
  let frame = 0;
  let count = 0;
  for (const shot of [...shots, total]) {
    // Everything up to the next picture in one go
    const report = await page.evaluate(async ([from, to, draw]) => {
      const { boss } = window;
      const log = [];
      for (let i = from; i < to; i++) {
        const t = i / 60;
        const wish = { x: 0, y: 0, turn: 0, tilt: 0, looking: false, ...pilot(boss, t) };
        boss.input.read = () => wish;
        boss.step(1 / 60);
        if (boss.stock.missing) await boss.stock.working;
        const f = boss.story.foe;
        const now = [boss.story.chapter, boss.story.watching ? "watch" : "", boss.player.form, `cold ${boss.player.cold}`, f ? `foe ${f.health.toFixed(1)}${f.open ? " open" : ""}` : "", boss.player.frozen ? "FROZEN" : ""].join(" | ");
        if (now !== window.before) log.push(`${t.toFixed(2)}  ${now}`);
        window.before = now;
      }
      if (!draw) return { log };
      boss.draw();
      return { log, picture: boss.renderer.domElement.toDataURL("image/jpeg", 0.92), calls: boss.renderer.info.render.calls };
    }, [frame, shot, shot !== total || shots.includes(total)]);
    frame = shot;
    if (!scenario.quiet) report.log.forEach((line) => console.log(line));
    if (report.picture) {
      const file = scenario.film ? String(count++).padStart(5, "0") : (shot / 60).toFixed(2).padStart(6, "0");
      fs.writeFileSync(path.join(out, `${file}.jpg`), Buffer.from(report.picture.split(",")[1], "base64"));
    }
  }
  await browser.close();
  await server.close();
  process.exit(0);
})().catch((e) => (console.log(e), process.exit(1)));
