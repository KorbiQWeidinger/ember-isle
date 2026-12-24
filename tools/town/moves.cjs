// Pictures of everybody in every movement. usage: node tools/town/moves.cjs <out.jpg> <file.glb> [moments, such as 0.2,0.6] [size] [turn in degrees]
// Movements named who|move belong to the skeleton called who; with other names all of them belong to the first skeleton.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "../..");
const [out, file, moments = "0.25,0.7", size = "230", turn = "30"] = process.argv.slice(2);
(async () => {
  const { createServer } = await import(path.join(root, "node_modules/vite/dist/node/index.js"));
  const server = await createServer({ root, server: { port: 0, hmr: false, watch: null }, logLevel: "error", cacheDir: `/tmp/vite-${process.pid}`, plugins: [{ name: "moves", configureServer: (s) => void s.middlewares.use((req, res, next) => {
    if (req.url === "/piece") return res.end(fs.readFileSync(file));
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
    const sun = new THREE.DirectionalLight(0xffe2bf, 2.6); sun.position.set(4, 6, 5); s.add(sun);
    const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync("/piece"); s.add(g.scene);
    g.scene.traverse((o) => (o.frustumCulled = false));
    const moments = [${moments}], W = ${size};
    const rows = Map.groupBy(g.animations, (a) => (a.name.includes("|") ? a.name.split("|")[0] : ""));
    const N = Math.max(...[...rows.values()].map((l) => l.length)) * moments.length;
    r.setSize(N * W, rows.size * W); r.setScissorTest(true);
    let y = rows.size;
    const said = [];
    for (const [who, clips] of rows) {
      y--;
      const own = (who && g.scene.getObjectByName(who)) || g.scene;
      for (const o of g.scene.children) o.visible = own === g.scene || o === own;
      const box = new THREE.Box3().setFromObject(own), c = box.getCenter(new THREE.Vector3()), d = box.getSize(new THREE.Vector3()).length();
      const a = ${turn} * Math.PI / 180;
      const cam = new THREE.PerspectiveCamera(28, 1, 0.01, 100); cam.position.set(c.x + Math.sin(a) * d * 2.1, c.y + d * 0.25, c.z + Math.cos(a) * d * 2.1); cam.lookAt(c);
      const mixer = new THREE.AnimationMixer(g.scene);
      clips.forEach((clip, i) => moments.forEach((k, j) => {
        mixer.stopAllAction(); mixer.clipAction(clip).play(); mixer.setTime(clip.duration * k);
        const x = (i * moments.length + j) * W; r.setViewport(x, y * W, W, W); r.setScissor(x, y * W, W, W); r.render(s, cam);
      }));
      said.push(who + ": " + clips.map((x) => x.name.split("|").pop() + " " + x.duration.toFixed(1)).join(", "));
    }
    window.done = { said: said.join("\\n"), picture: r.domElement.toDataURL("image/jpeg", 0.9) };` });
  await page.waitForFunction(() => window.done, null, { timeout: 100000 });
  const { said, picture } = await page.evaluate(() => window.done);
  fs.writeFileSync(out, Buffer.from(picture.split(",")[1], "base64"));
  console.log(said);
  await browser.close(); await server.close(); process.exit(0);
})().catch((e) => (console.log(e), process.exit(1)));
