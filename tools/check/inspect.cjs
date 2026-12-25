// Both the fight scenarios and chapter comparisons use the same headless game.
const { chromium } = require("playwright");
const path = require("path");
const root = path.resolve(__dirname, "../..");

exports.inspect = async function inspect({ chapter = "fight", query = "", width = 960, height = 540, sharp = 1, plugins = [] }) {
  const { createServer } = await import(path.join(root, "node_modules/vite/dist/node/index.js"));
  const server = await createServer({ root, plugins, server: { port: 0, hmr: false, watch: null }, logLevel: "error", cacheDir: `/tmp/vite-${process.pid}` });
  await server.listen();
  const port = server.httpServer.address().port;
  const args = ["--mute-audio", "--autoplay-policy=no-user-gesture-required"];
  if (process.env.CHECK_CHROME !== "1") args.push("--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader");
  const browser = await chromium.launch({ channel: process.env.CHECK_CHROME ? "chrome" : undefined, args });
  const page = await browser.newPage({ viewport: { width: +width, height: +height }, deviceScaleFactor: sharp });
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && !/GPU stall|swiftshader|GL Driver/i.test(m.text()) && console.log("!", m.text().slice(0, 1200)));
  const errors = [];
  page.on("pageerror", e => {
    errors.push(e.message);
    console.log("ERROR", e.stack.slice(0, 1200));
  });
  await page.goto(`http://localhost:${port}/${chapter}/?inspect&${query}`);
  await page.waitForFunction((key) => Boolean(window[key]), chapter === "fight" ? "boss" : "town", { timeout: 180000, polling: 300 });
  return { page, browser, server, errors };
};
