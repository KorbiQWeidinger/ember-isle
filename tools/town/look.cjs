// Pictures of the opening without a graphics card.
// usage: node tools/town/look.cjs <folder> <views.json | '[{"name":"gate","at":[0,40],"turn":180}]'> [width height] [chapter]
// A view: at, turn: where she stands. from, to: camera instead of the game's own. seconds: to let pass first. run: code with `town`. page: with what lies over the canvas.
const { chromium } = require("playwright");
const { MAC } = require("../check/inspect.cjs");
const fs = require("fs");
const path = require("path");
const [, , out, list, width = "1280", height = "720", at = "town"] = process.argv;
const root = path.resolve(__dirname, "../..");
const views = JSON.parse(fs.existsSync(list) ? fs.readFileSync(list, "utf8") : list);

(async () => {
  const { createServer } = await import(path.join(root, "node_modules/vite/dist/node/index.js"));
  const server = await createServer({ root, server: { port: 0, hmr: false, watch: null }, logLevel: "error", cacheDir: `/tmp/vite-${process.pid}` });
  await server.listen();
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: { width: +width, height: +height }, userAgent: MAC });
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && !/GPU stall|swiftshader|GL Driver/i.test(m.text()) && console.log("!", m.text().slice(0, 900)));
  page.on("pageerror", (e) => console.log("ERROR", e.stack.slice(0, 900)));
  await page.goto(`http://localhost:${server.httpServer.address().port}/town/?inspect&at=${at}`);
  await page.waitForFunction(() => window.town || !document.getElementById("trouble").hidden, null, { timeout: 100000, polling: 300 });
  if (!(await page.evaluate(() => Boolean(window.town)))) process.exit(1);
  fs.mkdirSync(out, { recursive: true });
  for (const view of views) {
    const report = await page.evaluate(async (view) => {
      const { town } = window;
      const { player, cam, place } = town;
      const wish = { x: 0, y: 0, turn: 0, tilt: 0, looking: false };
      town.input.read = () => ({ ...wish, ...window.pilot?.(town) });
      if (view.hour !== undefined) place.hour = view.hour;
      if (view.at) {
        player.place(view.at[0], view.at[1], ((view.turn ?? 180) * Math.PI) / 180);
        town.step(1 / 60);
        cam.place(player);
      }
      const note = view.run ? await new Function("town", "wish", `return (async () => { ${view.run} })()`)(town, wish) : "";
      for (let i = 0; i < (view.seconds ?? 0.4) * 60; i++) town.step(1 / 60);
      window.pilot = null;
      if (view.from) {
        town.camera.position.set(...view.from);
        town.camera.setTarget(player.pos.clone().set(...view.to));
        place.update(0.3, town.camera, player.pos);
      }
      town.engine._drawCalls.fetchNewFrame();
      town.draw();
      const [calls, triangles] = [town.engine._drawCalls.current, town.scene.getActiveIndices() / 3];
      return { note, calls, triangles, at: player.pos.asArray().map((v) => +v.toFixed(1)), inside: place.houses.inside?.id, picture: town.canvas.toDataURL("image/jpeg", 0.9) };
    }, view);
    if (view.page) await page.screenshot({ path: path.join(out, `${view.name}.jpg`), type: "jpeg", quality: 90 });
    else fs.writeFileSync(path.join(out, `${view.name}.jpg`), Buffer.from(report.picture.split(",")[1], "base64"));
    console.log(view.name, "calls", report.calls, "triangles", report.triangles, "she", report.at.join(), report.inside ?? "", report.note ?? "");
  }
  await browser.close();
  await server.close();
  process.exit(0);
})().catch((e) => (console.log(e), process.exit(1)));
