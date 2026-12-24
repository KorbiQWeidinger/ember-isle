import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import manifest from "./manifest.json";
import { createControls } from "../controls.js";
import { createFollowCamera } from "../followCamera.js";
import { loadCharacter } from "./character.js";
import { createMenu } from "./menu.js";
import { createPlayer } from "./player.js";
import { createRoom } from "./room.js";
import { createWardrobe } from "./wardrobe.js";
import "./wardrobe.css";

const $ = (id) => document.getElementById(id);

const renderer = new THREE.WebGLRenderer({ canvas: $("view"), antialias: true });
// No tone mapping: the colours of the garments stay as they were painted. A film curve turns brown into orange and red.
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

const room = createRoom(renderer);
const { scene } = room;
const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.maxPolarAngle = Math.PI * 0.52;

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 42 : 32;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

const loader = new GLTFLoader();

async function start() {
  const character = await loadCharacter(loader, manifest.body);
  scene.add(character.root);
  const wardrobe = createWardrobe({
    character,
    items: manifest.items,
    loader,
    // Pictures and shaders go to the graphics card before the garment shows, so that she does not stutter mid-stride.
    prepare: async (garment) => {
      for (const value of Object.values(garment.material)) if (value?.isTexture) renderer.initTexture(value);
      await renderer.compileAsync(garment, camera, scene);
    },
  });

  const canvas = renderer.domElement;
  const controls = createControls(canvas);
  const player = createPlayer(character, room);
  const follow = createFollowCamera(player.pos, 0.3); // the first look is at her face
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (!menu.open) follow.zoom(Math.exp(e.deltaY * 0.001));
  }, { passive: false });

  const menu = createMenu({
    character,
    wardrobe,
    items: manifest.items,
    camera,
    controls: orbit,
    canvas,
    room,
    follow,
    onTrouble: (text) => ($("trouble").textContent = text),
  });
  addEventListener("resize", menu.resize);
  menu.dress(manifest.body.wears);
  let wantsMenu = false;
  $("open").addEventListener("click", () => (wantsMenu = true));
  $("open").hidden = false;

  const clock = new THREE.Clock();
  const step = (seconds) => {
    const input = controls.read(seconds);
    if (menu.open) {
      if (input.menu || input.back) menu.toggle(false);
    } else {
      wantsMenu ||= input.menu;
      if (wantsMenu && !player.airborne) {
        // In the air she lands first.
        wantsMenu = false;
        player.stop();
        menu.toggle(true, input.device);
      } else {
        follow.turn(input);
        player.update(seconds, input, follow.yaw);
        follow.follow(seconds, player, !input.looking);
      }
    }
    character.update(seconds);
    menu.update(seconds, input);
    renderer.render(scene, camera);
  };
  const frame = () => step(Math.min(clock.getDelta(), 0.1));
  renderer.setAnimationLoop(frame);

  // For tools/wardrobe/check.cjs only: /wardrobe/?inspect
  if (new URLSearchParams(location.search).has("inspect")) {
    window.room = { THREE, renderer, scene, camera, orbit, player, follow, menu, character, wardrobe, frame, step };
  }
}

start().catch((error) => {
  console.error(error);
  $("trouble").textContent = "The heroine could not be loaded. Please reload the page.";
});
