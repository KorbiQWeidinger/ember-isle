// Takes the guide's pictures in the game itself: starts it, puts everything in its place and photographs it.
//
//   node tools/story/pictures.cjs            all pictures
//   node tools/story/pictures.cjs hero fox   only these
//
// Needs Playwright with Chromium. Writes public/story/<name>.webp. To add one, add a line to PICTURES:
//   from:   the game's address options (?moment=..., ?at=..., see README.md)
//   steps:  how many sixtieths of a second pass before the picture is taken
//   stand:  [x, z, heading] where she is; strike: [steps before the picture, which blow of the four]
//   last: a function of the game's parts `T` to run right before
//   eye, to, fov: where the camera is, what it looks at, how wide; chill: 0 golden evening, 1 deep winter
//   size:   of the finished picture
const { mkdirSync, writeFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { chromium } = require("playwright");

const ROOT = resolve(__dirname, "../..");
const CLEARING = "moment=free&at=-1,-35.6,180";
const WINTER = "moment=fight&at=-2.2,-30,180&golem=off";

const PICTURES = [
  { name: "village", from: "", steps: 20, tiles: { x: [-27, 27], z: [-61, 11], across: 5, down: 6 }, size: [1125, 1500] },
  { name: "gate", from: "", steps: 30, stand: [-0.8, -12.6, 3.19], eye: [0.4, 1.25, -8.6], to: [-1.3, 2.1, -17], fov: 46, size: [1050, 1400] },
  { name: "evening", from: "", steps: 40, stand: [0.2, -2.2, 3.09], eye: [-3.6, 2.1, 5.2], to: [2.2, 1.6, -9], fov: 40, size: [1200, 590] },
  { name: "hero", from: "moment=free&at=-1.2,-34,25", steps: 60, eye: [-0.35, 1.25, -32.3], to: [-1.25, 1.05, -34], fov: 34, chill: 0, size: [480, 600] },
  { name: "fox", from: "moment=free&form=fox&at=-1.4,-34,45", steps: 60, eye: [-0.75, 0.85, -32.1], to: [-1.35, 0.52, -33.9], fov: 32, chill: 0, size: [456, 570] },
  { name: "golem-fight", from: "moment=fight&at=1.6,-33.6,180", steps: 251, strike: [22, 3], eye: [-2.4, 1.1, -32.2], to: [1.2, 1.4, -34.8], fov: 44, chill: 1, size: [1200, 768] },
  { name: "after", from: CLEARING, steps: 420, stand: [-0.55, -36.4, 2], eye: [-0.9, 1.35, -31.9], to: [-0.6, 1.7, -38], fov: 46, chill: 0, size: [1200, 840] },
  { name: "winter", from: WINTER, steps: 3, last: (T) => (T.scenery.crown.visible = false), eye: [-1.7, 0.75, -26.6], to: [-1.9, 3, -40], fov: 52, chill: 1, size: [1050, 1400] },
  { name: "icewall", from: WINTER, steps: 3, eye: [-3, 1.9, -47.5], to: [-2.2, 3.6, -70], fov: 44, chill: 1, size: [1200, 496] },
  { name: "hall", from: WINTER, steps: 3, last: (T) => ((T.scenery.crown.visible = true), (T.scenery.crown.position.y = -1)), eye: [-3.2, 1.2, -34.6], to: [-3, 1.5, -42], fov: 30, chill: 1, size: [1200, 400] },
];

// Runs in the page.
function photograph(p) {
  const T = window.__game;
  const { THREE, renderer, scene } = T;
  const call = (f) => f && (0, eval)(`(${f})`)(T); // functions arrive as text
  T.arrival = 1;
  if (p.stand) {
    T.player.pos.set(p.stand[0], 0, p.stand[1]);
    T.player.heading = p.stand[2];
  }
  const strikeAt = p.strike ? p.steps - p.strike[0] : -1;
  for (let i = 0; i < p.steps; i++) {
    if (i === strikeAt) T.shifter.current.attack(p.strike[1]);
    window.__step();
  }
  call(p.last);

  const [w, h] = p.size;
  const out = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const g = out.getContext("2d");
  const at = new THREE.Vector3();
  const draw = (camera, player, chill) => {
    T.lightWorld(camera, player, chill);
    T.terrain.update(1, camera);
    T.scenery.update(camera, player);
  };
  if (p.tiles) {
    // A map: straight from above, in tiles, because things throw a shadow only near the player.
    const { x, z, across, down } = p.tiles;
    const [tw, th] = [(x[1] - x[0]) / across, (z[1] - z[0]) / down];
    renderer.setSize(w / across, h / down, false);
    for (let i = 0; i < across * down; i++) {
      const [c, r] = [i % across, Math.floor(i / across)];
      const camera = new THREE.OrthographicCamera(-tw / 2, tw / 2, th / 2, -th / 2, 1, 120);
      at.set(x[0] + (c + 0.5) * tw, 0, z[0] + (r + 0.5) * th);
      camera.position.set(at.x, 60, at.z);
      camera.up.set(0, 0, -1);
      camera.lookAt(at);
      draw(camera, at, 0);
      scene.fog.near = 1e5;
      scene.fog.far = 1e6;
      renderer.render(scene, camera);
      g.filter = "brightness(1.28) saturate(0.95)";
      g.drawImage(renderer.domElement, (c * w) / across, (r * h) / down);
    }
  } else {
    // Drawn larger and made smaller, for smooth edges.
    renderer.setSize(w * 1.5, h * 1.5, false);
    const camera = new THREE.PerspectiveCamera(p.fov, w / h, 0.1, 200);
    camera.position.set(...p.eye);
    camera.lookAt(...p.to);
    camera.updateMatrixWorld();
    const chill = p.chill ?? T.chapter.chill;
    draw(camera, T.player.pos, chill);
    T.moveAir(1 / 60, 2, camera, chill);
    renderer.render(scene, camera);
    g.imageSmoothingQuality = "high";
    g.drawImage(renderer.domElement, 0, 0, w, h);
  }
  return out.toDataURL("image/webp", 0.82);
}

(async () => {
  const only = process.argv.slice(2);
  const { createServer } = await import(`${ROOT}/node_modules/vite/dist/node/index.js`);
  const reach = "window.__game = { THREE, player, shifter, renderer, scene, chapter, scenery, terrain, lightWorld, moveAir, set arrival(v) { arrival = v; } };";
  const server = await createServer({
    root: ROOT,
    logLevel: "error",
    server: { port: 5190, hmr: false },
    plugins: [{ name: "reach", transform: (code, id) => (id.endsWith("/src/main.js") ? `${code}\n${reach}` : undefined) }],
  });
  await server.listen();
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  mkdirSync(`${ROOT}/public/story`, { recursive: true });
  for (const p of PICTURES.filter((q) => !only.length || only.includes(q.name))) {
    const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
    // The game's clock only moves when told to, and nothing is drawn on the way.
    await page.addInitScript(() => {
      let now = 0;
      let waiting = [];
      performance.now = () => now;
      window.requestAnimationFrame = (f) => waiting.push(f);
      window.__step = () => {
        now += 1000 / 60;
        const { renderer } = window.__game;
        const frames = waiting;
        const { render } = renderer;
        waiting = [];
        renderer.render = () => {};
        for (const f of frames) f(now);
        renderer.render = render;
      };
    });
    await page.goto(`${server.resolvedUrls.local[0]}?${p.from}`);
    await page.waitForFunction(() => window.__game, null, { timeout: 120000, polling: 200 });
    const plain = { ...p, last: p.last?.toString() };
    const data = await page.evaluate(photograph, plain);
    writeFileSync(`${ROOT}/public/story/${p.name}.webp`, Buffer.from(data.split(",")[1], "base64"));
    console.log(p.name);
    await page.close();
  }
  await browser.close();
  await server.close();
  process.exit(0);
})();
