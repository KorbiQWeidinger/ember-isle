// Both the fight scenarios and chapter comparisons use the same headless game.
const { chromium } = require("playwright");
const path = require("path");
const root = path.resolve(__dirname, "../..");
const PATIENCE = 420000; // ms. Without a graphics card the bird takes its time, and the game loads in portions so that it can fly on. How long a real phone takes is not what is checked here
// Babylon.js looks at this name and turns uniform blocks off for Chrome on a Mac, where Korbi plays: shaders that lack a line fail only there
const MAC = (exports.MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36");

// chapter: "town", "fight" or "" for the start screen, which runs by itself until one can choose. device: more about the browser, such as devices["iPhone 14"]. before: runs in the page before the game
exports.inspect = async function inspect({ chapter = "fight", query = "", width = 960, height = 540, sharp = 1, plugins = [], device = {}, before }) {
  const { createServer } = await import(path.join(root, "node_modules/vite/dist/node/index.js"));
  const server = await createServer({ root, plugins, server: { port: 0, hmr: false, watch: null }, logLevel: "error", cacheDir: `/tmp/vite-${process.pid}` });
  await server.listen();
  const port = server.httpServer.address().port;
  const args = ["--mute-audio", "--autoplay-policy=no-user-gesture-required"];
  if (process.env.CHECK_CHROME !== "1") args.push("--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader");
  const browser = await chromium.launch({ channel: process.env.CHECK_CHROME ? "chrome" : undefined, args });
  const page = await browser.newPage({ viewport: { width: +width, height: +height }, deviceScaleFactor: sharp, userAgent: MAC, ...device });
  if (before) await page.addInitScript(before);
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && !/GPU stall|swiftshader|GL Driver/i.test(m.text()) && console.log("!", m.text().slice(0, 1200)));
  const errors = [];
  page.on("pageerror", e => {
    errors.push(e.message);
    console.log("ERROR", e.stack.slice(0, 1200));
  });
  await page.goto(`http://localhost:${port}/${chapter ? `${chapter}/?inspect&` : "?"}${query}`);
  await page.waitForFunction((key) => (key ? Boolean(window[key]?.draw) : !document.getElementById("title").inert), { fight: "boss", town: "town" }[chapter], { timeout: PATIENCE, polling: 300 });
  return { page, browser, server, errors };
};
