// Pictures of the start screen without a graphics card.
// usage: node tools/title/look.cjs <folder> <views.json | '[{"name":"wide"}]'> [width height]
// A view: seconds: to let pass first. kept: a chapter to continue with, such as {"page":"fight","chapter":"rival"}. run: code with `title`.
const { chromium } = require("playwright");
const { MAC } = require("../check/inspect.cjs");
const fs = require("fs");
const path = require("path");
const [, , out, list, width = "1280", height = "720"] = process.argv;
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
  fs.mkdirSync(out, { recursive: true });
  const home = `http://localhost:${server.httpServer.address().port}/?still`;
  let kept;
  for (const view of views) {
    if (kept !== JSON.stringify(view.kept ?? null)) {
      kept = JSON.stringify(view.kept ?? null);
      await page.goto(home);
      await page.evaluate((kept) => localStorage.setItem("ember-isle-progress", kept), kept);
      await page.goto(home);
      await page.waitForFunction(() => window.title?.draw || !document.getElementById("trouble").hidden, null, { timeout: 100000, polling: 300 });
    }
    const report = await page.evaluate(async (view) => {
      const { title } = window;
      const note = view.run ? await new Function("title", `return (async () => { ${view.run} })()`)(title) : "";
      for (let i = 0; i < (view.seconds ?? 0.5) * 60; i++) title.step(1 / 60);
      title.engine._drawCalls.fetchNewFrame();
      title.draw();
      const [calls, triangles] = [title.engine._drawCalls.current, title.scene.getActiveIndices() / 3];
      return { note, calls, triangles, mib: Math.round(title.stock.bytes / 2 ** 20) };
    }, view);
    await page.screenshot({ path: path.join(out, `${view.name}.jpg`), type: "jpeg", quality: 90 });
    console.log(view.name, JSON.stringify(report));
  }
  await browser.close();
  await server.close();
  process.exit(0);
})().catch((e) => (console.log(e), process.exit(1)));
