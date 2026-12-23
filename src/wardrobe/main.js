import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import manifest from "./manifest.json";
import { loadCharacter } from "./character.js";
import { createRoom } from "./room.js";
import { createWardrobe } from "./wardrobe.js";
import "./wardrobe.css";

const SLOT = "legs";
const $ = (id) => document.getElementById(id);

const renderer = new THREE.WebGLRenderer({ canvas: $("view"), antialias: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

const scene = createRoom(renderer);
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
const button = (name, parent, onClick) => {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = name;
  b.addEventListener("click", onClick);
  parent.append(b);
  return b;
};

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

  // ---- Clothes
  const items = manifest.items.filter((i) => i.slot === SLOT);
  const outfits = new Map();
  const show = () => outfits.forEach((b, id) => b.setAttribute("aria-pressed", String(wardrobe.worn(SLOT) === id)));
  outfits.set(null, button("Base Layer", $("outfits"), () => {
    wardrobe.remove(SLOT);
    show();
  }));
  for (const item of items) {
    const b = button(item.name, $("outfits"), async () => {
      $("trouble").textContent = "";
      b.setAttribute("aria-busy", "true");
      try {
        await wardrobe.equip(item.id);
      } catch (error) {
        console.error(error);
        $("trouble").textContent = `The ${item.name} could not be loaded. Press again to retry.`;
      }
      b.removeAttribute("aria-busy");
      show();
    });
    if (!wardrobe.available(item)) {
      b.disabled = true;
      b.append(Object.assign(document.createElement("small"), { textContent: "not made yet" }));
    }
    outfits.set(item.id, b);
  }
  show();

  // ---- Moves. Pressing the active one again lets him stand.
  const moves = new Map();
  for (const [name, move] of [["Walk", "walk"], ["Crouch", "crouch"]]) {
    moves.set(move, button(name, $("moves"), () => {
      character.move = character.move === move ? "idle" : move;
      moves.forEach((b, m) => b.setAttribute("aria-pressed", String(m === character.move)));
    }));
    moves.get(move).setAttribute("aria-pressed", "false");
  }
  $("controls").hidden = false;

  const clock = new THREE.Clock();
  const frame = () => {
    character.mixer.update(Math.min(clock.getDelta(), 0.1));
    controls.update();
    renderer.render(scene, camera);
  };
  renderer.setAnimationLoop(frame);

  // For tools/wardrobe/check.cjs only: /wardrobe/?inspect
  if (new URLSearchParams(location.search).has("inspect")) {
    window.room = { THREE, renderer, scene, camera, controls, character, wardrobe, frame };
  }
}

start().catch((error) => {
  console.error(error);
  $("trouble").textContent = "The Ember man could not be loaded. Please reload the page.";
});
