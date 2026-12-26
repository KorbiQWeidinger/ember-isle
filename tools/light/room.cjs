// Bakes the soft light of a bright, empty room into public/light/room.env. Metal, ice and glass mirror it, everything else gets a little
// of it from all sides. The room is the one the game has always used, three.js's RoomEnvironment; nobody ever sees it.
// usage: node tools/light/room.cjs
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "../..");
const SIZE = 128;

(async () => {
  const { createServer } = await import(path.join(root, "node_modules/vite/dist/node/index.js"));
  const server = await createServer({ root, configFile: false, server: { port: 0, hmr: false, watch: null }, logLevel: "error", cacheDir: `/tmp/vite-${process.pid}` });
  await server.listen();
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("ERROR", e.stack));
  page.on("console", (m) => m.type() === "error" && console.log("!", m.text()));
  const at = `http://localhost:${server.httpServer.address().port}`;
  await page.route(`${at}/bake`, (route) => route.fulfill({ contentType: "text/html", body: `<script type="module" src="/tools/light/bake.js"></script>` }));
  await page.goto(`${at}/bake`);
  await page.waitForFunction(() => window.bake, null, { timeout: 60000 });
  const bytes = await page.evaluate((size) => window.bake(size), SIZE);
  fs.mkdirSync(path.join(root, "public/light"), { recursive: true });
  fs.writeFileSync(path.join(root, "public/light/room.env"), Buffer.from(bytes, "base64"));
  console.log(`public/light/room.env ${Math.round((bytes.length * 0.75) / 1024)} KB`);
  await browser.close();
  await server.close();
})();
