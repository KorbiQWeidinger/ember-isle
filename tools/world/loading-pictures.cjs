// Photographs the game's crystal, cold and lit, for the loading screen. Run from the repository:
//   node tools/world/loading-pictures.cjs folder      writes folder/cold.png and folder/lit.png
// Then turn both into webp: public/loading/crystal-cold.webp and crystal-lit.webp.
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../..");
const STUDIO = path.join(ROOT, "src/__studio.js"); // never written, served by the plugin below
const PORT = 5310;

const studio = `
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { setupCrystal, ember } from "./crystal.js";

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(780, 1040);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0, 100, 200);
scene.add(new THREE.HemisphereLight(0xdfe8f5, 0x554a44, 1.3));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(-3, 4, 4);
scene.add(sun);

const crystal = (await new GLTFLoader().loadAsync("/props/crystal.glb")).scene;
const update = setupCrystal(crystal);
scene.add(crystal);
crystal.rotation.y = 0.02;
// Without the glow, sparks and beam, which need the world behind them.
for (const part of crystal.children.at(-1).children) if (!part.isLight) part.visible = false;

const camera = new THREE.PerspectiveCamera(24, 0.75, 0.1, 50);
camera.position.set(0, 1.02, 3.95);
camera.lookAt(0, 0.76, 0);

window.shoot = (power) => {
  ember.power = power;
  sun.intensity = power ? 1.6 : 1.1;
  sun.color.set(power ? 0xffd0a0 : 0xaccbf0);
  update(0, 3.2);
  crystal.getObjectByName("Crystal").position.y = 0.93;
  renderer.render(scene, camera);
  return renderer.domElement.toDataURL("image/png");
};
`;

const plugin = {
  name: "studio",
  configureServer(server) {
    server.middlewares.use("/studio.html", (request, response) => {
      response.setHeader("content-type", "text/html");
      response.end('<body><script type="module" src="/@id/virtual:studio"></script>');
    });
  },
  resolveId: (id) => (id === "virtual:studio" ? STUDIO : null),
  load: (id) => (id === STUDIO ? studio : null),
};

async function main(folder) {
  const { createServer } = await import(path.join(ROOT, "node_modules/vite/dist/node/index.js"));
  const server = await createServer({ root: ROOT, server: { port: PORT, strictPort: true, hmr: false }, logLevel: "error", plugins: [plugin] });
  await server.listen();
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${PORT}/studio.html`);
  await page.waitForFunction(() => window.shoot);
  fs.mkdirSync(folder, { recursive: true });
  for (const [name, power] of [["cold", 0], ["lit", 1.05]]) {
    const picture = await page.evaluate((value) => window.shoot(value), power);
    fs.writeFileSync(path.join(folder, `${name}.png`), Buffer.from(picture.split(",")[1], "base64"));
  }
  await browser.close();
  await server.close();
}

main(process.argv[2] ?? ".").then(() => process.exit(0), (error) => {
  console.error(error);
  process.exit(1);
});
