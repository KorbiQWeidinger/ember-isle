// Pictures of the pieces of one or more sheets, every level of detail in a row.
// usage: node tools/town/pieces.cjs <out.jpg> <file.glb>... [back] [far]
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "../..");
const [out, ...rest] = process.argv.slice(2);
const files = rest.filter((f) => f.endsWith(".glb"));
(async () => {
  const { createServer } = await import(path.join(root, "node_modules/vite/dist/node/index.js"));
  const server = await createServer({ root, server: { port: 0, hmr: false, watch: null }, logLevel: "error", cacheDir: `/tmp/vite-${process.pid}`, plugins: [{ name: "pieces", configureServer: (s) => void s.middlewares.use((req, res, next) => {
    if (req.url.startsWith("/piece/")) return res.end(fs.readFileSync(files[+req.url.slice(7)]));
    if (req.url === "/blank") return res.setHeader("content-type", "text/html"), res.end("<body></body>");
    next();
  }) }] });
  await server.listen();
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log(e.message));
  await page.goto(`http://localhost:${server.httpServer.address().port}/blank`);
  await page.addScriptTag({ type: "module", content: `
    import * as THREE from "/node_modules/three/build/three.module.js";
    import { GLTFLoader } from "/node_modules/three/examples/jsm/loaders/GLTFLoader.js";
    import { MeshoptDecoder } from "/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js";
    import { RoomEnvironment } from "/node_modules/three/examples/jsm/environments/RoomEnvironment.js";
    const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.toneMapping = THREE.NeutralToneMapping;
    const s = new THREE.Scene(); s.background = new THREE.Color(0x7d7d88);
    s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; s.environmentIntensity = 0.5;
    const sun = new THREE.DirectionalLight(0xffe2bf, 2.6); sun.position.set(${rest.includes("back") ? -4 : 4}, 6, ${rest.includes("back") ? -5 : 5}); s.add(sun);
    const list = [];
    for (let i = 0; i < ${files.length}; i++) { const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync("/piece/" + i); g.scene.updateMatrixWorld(true); const c = []; g.scene.traverse((o) => o.isMesh && c.push(o)); list.push(...c.sort((a, b) => a.name.localeCompare(b.name))); }
    const N = 6, W = 320, rows = Math.ceil(list.length / N); r.setSize(N * W, rows * W); r.setScissorTest(true);
    const holder = new THREE.Group(); s.add(holder);
    list.forEach((m, i) => { holder.clear(); holder.add(m); const b = new THREE.Box3().setFromObject(m), c = b.getCenter(new THREE.Vector3()), d = b.getSize(new THREE.Vector3()).length();
      const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 100); const v = new THREE.Vector3(0.45, 0.35, ${rest.includes("back") ? -1 : 1}).normalize().multiplyScalar(d * ${rest.includes("far") ? 6 : 2}); cam.position.copy(c).add(v); cam.lookAt(c);
      const x = (i % N) * W, y = (rows - 1 - Math.floor(i / N)) * W; r.setViewport(x, y, W, W); r.setScissor(x, y, W, W); r.render(s, cam); });
    window.done = { names: list.map((m) => m.name + " " + (m.geometry.index.count / 3) ), url: r.domElement.toDataURL("image/jpeg", 0.88) };` });
  await page.waitForFunction(() => window.done, null, { timeout: 90000 });
  const done = await page.evaluate(() => window.done);
  fs.writeFileSync(out, Buffer.from(done.url.split(",")[1], "base64"));
  console.log(done.names.join(" | "));
  process.exit(0);
})().catch((e) => (console.log(e.message), process.exit(1)));
