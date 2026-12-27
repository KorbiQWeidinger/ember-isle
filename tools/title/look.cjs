// Pictures of the flight above the clouds (src/sky/), which is the start screen and the loading of every page, without a graphics card.
// usage: node tools/title/look.cjs <picture.jpg> '[{"t":0},{"t":12},{"unname":1,"dive":"opening","t":2}]' [width height] [region]
// t: s that pass before each picture. unname: the letters go. dive: "opening" or "home", see src/sky/dives.js. region: see src/sky/regions.js.
const { chromium } = require("playwright");
const { MAC } = require("../check/inspect.cjs");
const fs = require("fs");
const path = require("path");
const [, , out, list, width = "960", height = "540", region = "dawn"] = process.argv;
const root = path.resolve(__dirname, "../..");

(async () => {
  const { createServer } = await import(path.join(root, "node_modules/vite/dist/node/index.js"));
  const blank = (request, response, next) => (request.url === "/blank" ? (response.setHeader("content-type", "text/html"), response.end("<body></body>")) : next());
  const server = await createServer({
    root, server: { port: 0, hmr: false, watch: null }, logLevel: "error", cacheDir: `/tmp/vite-${process.pid}`,
    plugins: [{ name: "blank", configureServer: (one) => void one.middlewares.use(blank) }],
  });
  await server.listen();
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ userAgent: MAC });
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && !/GPU stall|swiftshader|GL Driver/i.test(m.text()) && console.log("!", m.text().slice(0, 900)));
  page.on("pageerror", (e) => console.log("ERROR", e.stack.slice(0, 900)));
  await page.goto(`http://localhost:${server.httpServer.address().port}/blank`);
  const picture = await page.evaluate(async ({ views, w, h, region }) => {
    const { createFlight } = await import("/src/sky/flight.js");
    const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
    const files = { bird: "/sky/dawnwing.glb", clouds: "/sky/clouds.webp", peaks: "/sky/peaks.glb", sunrise: "/sky/sunrise.webp", letters: "/sky/letters.glb" };
    const flight = await createFlight(canvas, { region, files });
    await flight.full;
    flight.resize(w, h);
    const across = Math.min(w > h ? 3 : 6, views.length);
    const sheet = Object.assign(document.createElement("canvas"), { width: w * across, height: h * Math.ceil(views.length / across) });
    views.forEach((view, i) => {
      if (view.unname) flight.unname();
      if (view.dive) flight.dive(view.dive);
      for (let t = 0; t < view.t; t += 1 / 60) flight.step(1 / 60);
      flight.draw();
      sheet.getContext("2d").drawImage(canvas, w * (i % across), h * Math.floor(i / across));
    });
    return sheet.toDataURL("image/jpeg", 0.9);
  }, { views: JSON.parse(list), w: +width, h: +height, region });
  fs.writeFileSync(out, Buffer.from(picture.split(",")[1], "base64"));
  await browser.close();
  await server.close();
  process.exit(0);
})().catch((e) => (console.log(e), process.exit(1)));
