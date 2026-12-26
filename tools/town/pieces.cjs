// Pictures of finished models, to look at before they go into the game.
// usage: node tools/town/pieces.cjs <out.jpg> <file.glb>... [back] [far]                                  every piece, all levels of detail in a row
//        node tools/town/pieces.cjs <out.jpg> <file.glb> moves [moments, such as 0.2,0.6] [size] [turn]   everybody in every movement
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "../..");
const [out, ...rest] = process.argv.slice(2);
const files = rest.filter((word) => word.endsWith(".glb"));
const urls = files.map((_, i) => `/piece/${i}.glb`);
const [moments = "0.25,0.7", size = 230, turn = 30] = rest.slice(rest.indexOf("moves") + 1);
const order = rest.includes("moves")
  ? ["moves", urls[0], { moments: moments.split(",").map(Number), size: +size, turn: +turn }]
  : ["pieces", urls, { back: rest.includes("back"), far: rest.includes("far") }];

(async () => {
  const { createServer } = await import(path.join(root, "node_modules/vite/dist/node/index.js"));
  const server = await createServer({ root, server: { port: 0, hmr: false, watch: null }, logLevel: "error", cacheDir: `/tmp/vite-${process.pid}`, plugins: [{ name: "pieces", configureServer: (s) => void s.middlewares.use((req, res, next) => {
    if (req.url.startsWith("/piece/")) return res.end(fs.readFileSync(files[parseInt(req.url.slice(7))]));
    if (req.url === "/blank") return res.setHeader("content-type", "text/html"), res.end("<body></body>");
    next();
  }) }] });
  await server.listen();
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log(e.message));
  await page.goto(`http://localhost:${server.httpServer.address().port}/blank`);
  const { said, picture } = await page.evaluate(async ([what, ...how]) => (await import("/tools/town/viewer.js"))[what](...how), order);
  fs.writeFileSync(out, Buffer.from(picture.split(",")[1], "base64"));
  console.log(said);
  process.exit(0);
})().catch((e) => (console.log(e.message), process.exit(1)));
