import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import manifest from "./manifest.json";
import { loadCharacter } from "./character.js";
import { createMenu } from "./menu.js";
import { createRoom } from "./room.js";
import { createWardrobe } from "./wardrobe.js";
import "./wardrobe.css";

const $ = (id) => document.getElementById(id);

const renderer = new THREE.WebGLRenderer({ canvas: $("view"), antialias: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

const { scene, target } = createRoom(renderer);
const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.zoomToCursor = true; // scroll with the pointer on a knee or cuff to look at it closely
controls.minDistance = 0.4;
controls.maxDistance = 9;
controls.maxPolarAngle = Math.PI * 0.55;

function resize() {
  const aspect = innerWidth / innerHeight;
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
controls.target.set(0, 0.82, 0);
camera.position.set(0.32, 0.12, 1).multiplyScalar(camera.aspect < 0.8 ? 5.6 : 4.3).add(controls.target);

const loader = new GLTFLoader();

async function start() {
  const character = await loadCharacter(loader, manifest.body);
  scene.add(character.root);
  const wardrobe = createWardrobe({
    character,
    items: manifest.items,
    loader,
    // Pictures and shaders go to the graphics card before the garment shows, so that he does not stutter mid-stride.
    prepare: async (garment) => {
      for (const value of Object.values(garment.material)) if (value?.isTexture) renderer.initTexture(value);
      await renderer.compileAsync(garment, camera, scene);
    },
  });

  const menu = createMenu({
    character,
    wardrobe,
    items: manifest.items,
    camera,
    controls,
    canvas: renderer.domElement,
    target,
    onTrouble: (text) => ($("trouble").textContent = text),
  });
  addEventListener("resize", menu.resize);

  // Pressing the active move again lets him stand.
  const moves = [...document.querySelectorAll("[data-move]")];
  for (const b of moves) {
    b.addEventListener("click", () => {
      character.move = character.move === b.dataset.move ? "idle" : b.dataset.move;
      moves.forEach((m) => m.setAttribute("aria-pressed", String(m.dataset.move === character.move)));
    });
  }
  $("controls").hidden = false;

  const clock = new THREE.Clock();
  const step = (seconds) => {
    character.update(seconds);
    menu.update(seconds);
    controls.update();
    renderer.render(scene, camera);
  };
  const frame = () => step(Math.min(clock.getDelta(), 0.1));
  renderer.setAnimationLoop(frame);

  // For tools/wardrobe/check.cjs only: /wardrobe/?inspect
  if (new URLSearchParams(location.search).has("inspect")) {
    window.room = { THREE, renderer, scene, camera, controls, character, wardrobe, frame, step };
  }
}

start().catch((error) => {
  console.error(error);
  $("trouble").textContent = "The Ember man could not be loaded. Please reload the page.";
});
