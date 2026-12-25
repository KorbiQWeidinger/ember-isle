// What every page of the game stands on: the graphics card, the picture and its finish, loading, and the clock.
// The start screen, the town and the final fight all use it. A page only says what is really its own.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { address } from "../boss/address.js";
import { startOver, takeNewest } from "../boss/keep.js";
import { createStock } from "../boss/stock.js";
import "../boss/boss.css";

const $ = (id) => document.getElementById(id);
const { clamp } = THREE.MathUtils;

/** The view upwards, in degrees, on a wide and on an upright screen. */
export const viewOf = (camera) => (camera.aspect < 1 ? 58 : 46);

/**
 * script: import.meta.url of the page. sees: m the camera sees. bloom: strength, radius and threshold of the glow.
 * onLoad(k): how much is loaded, 0 to 1.
 */
export function createStage({ script, sees = 320, bloom = [0.42, 0.55, 0.86], onLoad = () => {} }) {
  takeNewest(script);
  const renderer = new THREE.WebGLRenderer({ canvas: $("view"), powerPreference: "high-performance" });
  renderer.toneMapping = THREE.NeutralToneMapping; // keeps the painted colours as they are and only bends the brightest
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  startOver(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, sees);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  const world = new RenderPass(scene, camera); // the menu puts its own scene in here
  const over = new RenderPass(scene, camera); // what floats in front of the world
  over.clear = false;
  over.clearDepth = true;
  over.enabled = false;
  const finish = new OutputPass();
  finish.needsSwap = false; // so the scene is always drawn into the second buffer, and only that one needs smooth edges and depth
  for (const pass of [world, over, new UnrealBloomPass(new THREE.Vector2(1, 1), ...bloom), finish]) composer.addPass(pass);
  composer.renderTarget1.samples = 0;
  composer.renderTarget1.depthBuffer = false;

  // Fewer pixels when the machine cannot keep up
  let ratio = Math.min(devicePixelRatio, 2);
  const arranged = [];
  function resize() {
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight, false);
    composer.setPixelRatio(ratio);
    composer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.fov = viewOf(camera);
    camera.updateProjectionMatrix();
    for (const fn of arranged) fn();
  }
  addEventListener("resize", resize);
  resize();

  // ---- Loading: an ember that fills with light
  const stock = createStock(renderer);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(stock.plugin);
  const loading = $("loading");
  let done = 0;
  let all = 1;

  const stage = {
    renderer, scene, camera, composer, world, over, stock, loader, loading,
    /** Calls fn after every change of the size. */
    onResize: (fn) => arranged.push(fn),

    /** One thing more is there. Hands on what it is given. */
    step(x) {
      done++;
      const k = Math.min(1, done / all);
      loading.style.setProperty("--fire", `${(100 * k).toFixed(1)}%`);
      onLoad(k);
      return x;
    },
    /** How many things will come. The pictures that are unpacked at the end can only be guessed. */
    expect: (count) => (all = count),
    /** Unpacks the pictures of these sets and all that belong to none. */
    unpack(sets) {
      const coming = stock.want(sets, stage.step);
      all = done + stock.missing;
      return coming;
    },
    json: (path) => fetch(address(path)).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${path}: ${r.status}`)))),
    /** A picture that repeats over a surface. What is no measure, such as a normal map, is in colour. */
    async surface(url, set) {
      const t = await stock.picture(url, set);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      if (!/-(normal|glow)\.webp/.test(url)) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    },
    /** A picture that lies on a model like the model's own. */
    async skin(url, set) {
      return Object.assign(await stock.picture(url, set), { colorSpace: THREE.SRGBColorSpace, flipY: false });
    },

    /** Hands everything to the graphics card now, so that nothing stutters when it first comes into view. first(): sets up the first moment. */
    async warm(first, draw) {
      const hidden = [];
      const hide = () => scene.traverse((o) => {
        if (o.visible) return;
        hidden.push(o);
        o.visible = true;
      });
      hide();
      await renderer.compileAsync(scene, camera);
      for (const o of hidden) o.visible = false;
      await first();
      // Once more with what the first moment has hidden, and with what is beside the picture
      hidden.length = 0;
      hide();
      const culled = [];
      scene.traverse((o) => o.isMesh && o.frustumCulled && culled.push(o));
      for (const o of culled) o.frustumCulled = false;
      draw();
      for (const o of culled) o.frustumCulled = true;
      for (const o of hidden) o.visible = false;
    },
    /** The loading picture goes. quick: at once. */
    show(quick = false) {
      loading.classList.add("done");
      setTimeout(() => loading.remove(), quick ? 0 : 2300);
    },
    /** From now on the clock runs. */
    run(step, draw) {
      stock.calm();
      const clock = new THREE.Clock();
      let slow = 0;
      renderer.setAnimationLoop(() => {
        const real = clock.getDelta();
        slow = clamp(slow + (real > 1 / 42 ? real : -real * 0.5), 0, 2);
        if (slow === 2 && ratio > 0.8) {
          ratio = Math.max(0.75, ratio * 0.82);
          slow = 0;
          resize();
        }
        step(Math.min(real, 1 / 20));
        draw();
      });
    },
  };
  return stage;
}

/** Starts a page, and says so if it cannot. */
export function open(start) {
  start().catch((error) => {
    console.error(error);
    $("trouble").hidden = false;
  });
}
