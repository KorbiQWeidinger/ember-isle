// What every page of the game stands on: the graphics card, the picture and its finish, loading, and the clock.
// The start screen, the town and the final fight all use it. A page only says what is really its own.
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader.js";
import { MeshoptCompression } from "@babylonjs/core/Meshes/Compression/meshoptCompression.js";
import "@babylonjs/loaders/glTF/2.0/glTFLoader.js";
import "@babylonjs/loaders/glTF/2.0/Extensions/EXT_meshopt_compression.js";
import "@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_specular.js";
import "@babylonjs/loaders/glTF/2.0/Extensions/KHR_mesh_quantization.js";
import { MeshoptDecoder } from "meshoptimizer/decoder";
import { address } from "../boss/address.js";
import { startOver, takeNewest } from "../boss/keep.js";
import { createStock } from "../boss/stock.js";
import { Color4, DefaultRenderingPipeline, Engine, ImageProcessingConfiguration, Scene, TargetCamera, Vector3 } from "./babylon.js";
import { keepApart, RING, WORLD } from "./layers.js";
import { createLight } from "./light.js";
import { clamp, rad } from "./numbers.js";
import { meshesOf } from "./space.js";
import "../boss/boss.css";

const $ = (id) => document.getElementById(id);

// Babylon would fetch this from its own server
MeshoptCompression._Default = {
  async decodeGltfBufferAsync(source, count, stride, mode, filter) {
    await MeshoptDecoder.ready;
    const target = new Uint8Array(count * stride);
    MeshoptDecoder.decodeGltfBuffer(target, count, stride, source, mode, filter);
    return target;
  },
};

/** What of a file with several people belongs to one of them. */
function belongs({ rootNodes, meshes }, who) {
  const mine = new Set(rootNodes);
  for (const root of rootNodes) for (const node of root.getDescendants(false)) if (node.name === who || mine.has(node.parent) && node.parent !== root) mine.add(node);
  for (const mesh of meshes) {
    if (!mesh.skeleton || !mine.has(mesh.skeleton.bones[0].getTransformNode())) continue;
    for (let node = mesh; node; node = node.parent) mine.add(node);
    mine.add(mesh.skeleton);
  }
  return (thing) => mine.has(thing) || Boolean(thing.targetedAnimations && thing.name.startsWith(`${who}|`));
}

/** The view upwards, in rad, on a wide and on an upright screen. */
export const viewOf = (camera) => rad(camera.getEngine().getAspectRatio(camera) < 1 ? 58 : 46);

/**
 * script: import.meta.url of the page. light: see createLight(). sees: m the camera sees. bloom: strength and threshold of the glow.
 * onLoad(k): how much is loaded, 0 to 1.
 */
export function createStage({ script, light, sees = 320, bloom = [1.6, 0.86], onLoad = () => {} }) {
  takeNewest(script);
  const canvas = $("view");
  startOver(canvas);
  const engine = new Engine(canvas, false, { powerPreference: "high-performance", stencil: false, doNotHandleContextLost: true, audioEngine: false });
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true; // like the models and all places in the game
  scene.clearColor = new Color4(0, 0, 0, 1);
  scene.skipPointerMovePicking = scene.skipPointerDownPicking = scene.skipPointerUpPicking = true;
  scene.detachControl();
  keepApart(scene);
  const camera = new TargetCamera("eye", new Vector3(0, 1, 5), scene);
  Object.assign(camera, { minZ: 0.1, maxZ: sees, layerMask: WORLD | RING, updateUpVectorFromRotation: true });

  const finish = new DefaultRenderingPipeline("finish", true, scene, [camera]);
  finish.samples = 4;
  finish.bloomEnabled = true;
  finish.bloomScale = 0.5;
  [finish.bloomWeight, finish.bloomThreshold] = bloom;
  finish.imageProcessing.toneMappingEnabled = true;
  finish.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_KHR_PBR_NEUTRAL; // keeps the painted colours as they are and only bends the brightest
  finish.imageProcessing.exposure = 1.05;

  // Fewer pixels when the machine cannot keep up
  let ratio = Math.min(devicePixelRatio, 2);
  const arranged = [];
  function resize() {
    engine.setHardwareScalingLevel(1 / ratio);
    engine.resize(true);
    camera.fov = viewOf(camera);
    finish.bloomKernel = engine.getRenderHeight() * 0.2;
    for (const fn of arranged) fn();
  }
  addEventListener("resize", resize);
  resize();

  // ---- Loading: an ember that fills with light
  const stock = createStock(scene);
  const loading = $("loading");
  let done = 0;
  let all = 1;

  const stage = {
    engine, scene, camera, finish, stock, loading, canvas,
    light: createLight(scene, light),
    /** Calls fn after every change of the size. */
    onResize: (fn) => arranged.push(fn),

    /** A model with its moves, not yet in the world: { root, meshes, moves, container }. put(): puts it there. */
    async load(url, set) {
      const container = await LoadAssetContainerAsync(url, scene, { pluginExtension: ".glb", pluginOptions: { gltf: { animationStartMode: 0 } } });
      const [root] = container.rootNodes;
      root.rotationQuaternion = null;
      if (set) stock.sort(container, set);
      // Babylon tells only the materials of the world when a light or the sky's glow comes or goes
      for (const material of [...container.materials]) {
        material.maxSimultaneousLights = 8;
        container.materials.splice(container.materials.indexOf(material), 1);
        scene.addMaterial(material);
      }
      return {
        root, container,
        meshes: meshesOf(root),
        moves: container.animationGroups,
        put() {
          container.addAllToScene();
          return root;
        },
        /** One more of it, with joints and moves of its own. who: only the one of this name, whose moves are called "who|move". */
        copy(who = null) {
          const { rootNodes: [root], animationGroups: moves } = container.instantiateModelsToScene((name) => name, false, { predicate: who && belongs(container, who) });
          for (const move of moves) move.name = move.name.replace(`${who}|`, "");
          return { root, meshes: meshesOf(root), moves };
        },
      };
    },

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
      const picture = await stock.picture(url, { set, turned: true, colour: !/-(normal|glow)\.webp/.test(url) });
      picture.anisotropicFilteringLevel = 8;
      return picture;
    },
    /** A picture that lies on a model like the model's own. */
    skin: (url, set) => stock.picture(url, { set }),

    /** Hands everything to the graphics card now, so that nothing stutters when it first comes into view. first(): sets up the first moment. */
    async warm(first, draw) {
      const all = () => {
        const back = [];
        for (const node of [...scene.meshes, ...scene.transformNodes]) {
          if (!node.isEnabled(false)) back.push(() => node.setEnabled(false)), node.setEnabled(true);
          if (node.isVisible === false) back.push(() => (node.isVisible = false)), (node.isVisible = true);
          if (node.getTotalVertices && !node.alwaysSelectAsActiveMesh) back.push(() => (node.alwaysSelectAsActiveMesh = false)), (node.alwaysSelectAsActiveMesh = true);
        }
        return () => back.forEach((undo) => undo());
      };
      await first();
      const undo = all();
      await scene.whenReadyAsync(true);
      draw();
      undo();
    },
    /** The loading picture goes. quick: at once. */
    show(quick = false) {
      loading.classList.add("done");
      setTimeout(() => loading.remove(), quick ? 0 : 2300);
    },
    /** From now on the clock runs. */
    run(step, draw) {
      stock.calm();
      let slow = 0;
      let last = performance.now();
      engine.runRenderLoop(() => {
        const now = performance.now();
        const real = (now - last) / 1000;
        last = now;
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
