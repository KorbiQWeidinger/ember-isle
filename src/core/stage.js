// What every page of the game stands on: the graphics card, the picture and its finish, loading, and the clock.
// The start screen, the town and the final fight all use it. A page only says what is really its own.
import { address } from "../boss/address.js";
import { startOver, takeNewest } from "../boss/keep.js";
import { createStock } from "../boss/stock.js";
import { Color4, Engine, Scene, TargetCamera, Vector3 } from "./babylon.js";
import { fetchFile, tidy } from "./files.js";
import { createBreath } from "./breath.js";
import { createFinish } from "./finish.js";
import { keepApart, RING, WORLD } from "./layers.js";
import { createBodies, detailReady } from "./detail.js";
import { createLight } from "./light.js";
import { debug, note, readout } from "./page/debug.js";
import { sky } from "../sky/sky.js";
import { loadModel } from "./models.js";
import { createMeter } from "./meter.js";
import { clamp, rad } from "./numbers.js";
import { lit } from "./shade.js";
import { meshesOf } from "./space.js";
import "../boss/boss.css";

/** The set of pictures that are not seen in the first moments, but may be soon after: hits, ice, embers. They come first of all once somebody plays. */
export const SOON = "soon";
const PORTION = 3; // materials that are made ready between two breaths; each is up to four programs for the graphics card
const PATIENCE = 60000; // ms after which nobody waits any longer for what never gets ready
const TINY = 64; // pixels: how large the pictures are that only make things ready

const $ = (id) => document.getElementById(id);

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

/** Is the picture higher than wide? */
export const upright = (camera) => camera.getEngine().getAspectRatio(camera) < 1;
/** The view upwards, in rad, on a wide and on an upright screen. */
export const viewOf = (camera) => rad(upright(camera) ? 58 : 46);

/**
 * script: import.meta.url of the page. light: see createLight(). sees: m the camera sees. bloom: strength and threshold of the glow.
 */
export function createStage({ script, light, sees = 320, bloom = [2.1, 0.84] }) {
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

  const finish = createFinish(scene, camera, { glow: bloom });

  // Fewer pixels when the machine cannot keep up
  let ratio = Math.min(devicePixelRatio, 2);
  const arranged = [];
  function resize() {
    engine.setHardwareScalingLevel(1 / ratio);
    engine.resize(true);
    camera.fov = viewOf(camera);
    for (const fn of arranged) fn();
  }
  resize();
  // Asks the canvas itself: when an iPhone is turned, the window says so before the page has its new size, and the picture stayed distorted
  new ResizeObserver(resize).observe(canvas);

  // ---- Loading, while the bird flies: src/sky/
  note("the game begins to load");
  const { breathe, rest } = createBreath(engine);
  const stock = createStock(scene, { breathe });
  const bodies = createBodies();
  scene.onBeforeRenderObservable.add(() => bodies.update(scene.activeCamera));

  const stage = {
    engine, scene, camera, finish, stock, sky, canvas, rest,
    light: createLight(scene, light),
    /** Calls fn after every change of the size. */
    onResize: (fn) => arranged.push(fn),

    /** A model with its moves, not yet in the world: { root, meshes, moves, container }. put(): puts it there. */
    async load(url, set) {
      const container = await loadModel(stock.file(url), scene);
      const [root] = container.rootNodes;
      await detailReady;
      root.rotationQuaternion = null;
      stock.sort(container, set);
      // Babylon tells only the materials of the world when a light or the sky's glow comes or goes
      for (const material of [...container.materials]) {
        lit(material);
        material.backFaceCulling = !container.skeletons.length; // Meshy's things are closed all around, only clothes are seen from within
        container.materials.splice(container.materials.indexOf(material), 1);
        scene.addMaterial(material);
      }
      return {
        root, container,
        meshes: meshesOf(root),
        moves: container.animationGroups,
        put() {
          container.addAllToScene();
          bodies.add(meshesOf(root));
          return root;
        },
        /** One more of it, with joints and moves of its own. who: only the one of this name, whose moves are called "who|move". */
        copy(who = null) {
          const { rootNodes: [root], animationGroups: moves } = container.instantiateModelsToScene((name) => name, false, { predicate: who && belongs(container, who) });
          for (const move of moves) move.name = move.name.replace(`${who}|`, "");
          bodies.add(meshesOf(root));
          return { root, meshes: meshesOf(root), moves };
        },
      };
    },

    /** Unpacks the pictures of these sets and all that belong to none. */
    unpack: (sets) => stock.want(sets),
    json: (path) => fetchFile(address(path)).then((r) => r.json()),
    /** A picture that repeats over a surface. What is no measure, such as a normal map, is in colour. */
    async surface(url, set) {
      const picture = await stock.picture(url, { set, turned: true, colour: !/-(normal|glow)\.webp/.test(url) });
      picture.anisotropicFilteringLevel = 8;
      return picture;
    },
    /** A picture that lies on a model like the model's own. */
    skin: (url, set) => stock.picture(url, { set }),

    /**
     * Hands everything to the graphics card now, so that nothing stutters when it first comes into view, and in small portions, so that the bird flies on.
     * first(): sets up the first moment.
     */
    async warm(first, draw) {
      note("loaded");
      await first();
      note("the first moment stands");
      await bodies.slim(rest);
      // Everything there is, wherever it stands
      const back = [];
      for (const node of [...scene.meshes, ...scene.transformNodes]) {
        if (!node.isEnabled(false)) back.push(() => node.setEnabled(false)), node.setEnabled(true);
        if (node.isVisible === false) back.push(() => (node.isVisible = false));
        if (node.getTotalVertices && !node.alwaysSelectAsActiveMesh) back.push(() => (node.alwaysSelectAsActiveMesh = false)), (node.alwaysSelectAsActiveMesh = true);
      }
      const all = scene.meshes.filter((mesh) => mesh.subMeshes?.length);
      const of = new Map(all.map(({ material }) => [material, []]));
      for (const mesh of all) of.get(mesh.material).push(mesh);
      const lights = scene.lights.flatMap((light) => [...(light.getShadowGenerators()?.values() ?? [])]);
      const again = () => lights.forEach((shadow) => shadow.getShadowMap().resetRefreshCounter());
      const show = (meshes, on) => meshes.forEach((mesh) => (mesh.isVisible = on));
      show(all, false);
      note(`${of.size} materials get ready`);
      engine.setSize(TINY, TINY); // nobody sees these, and a program does not ask how large the picture is
      const kinds = [...of.values()];
      const waits = (meshes) => meshes.filter((mesh) => !mesh.isReady(true)).length; // asks all of them each time
      for (const meshes of kinds) waits(meshes), await rest(); // whoever is asked has its programs made: all of them side by side, beside the page
      const late = performance.now() + PATIENCE;
      while (kinds.length) {
        const now = kinds.splice(0, PORTION).flat();
        while (waits(now)) {
          await breathe();
          if (performance.now() < late) continue;
          console.warn("Not ready:", now.filter((mesh) => !mesh.isReady(true)).map(({ name }) => name).join(", ")); // the game goes on without it
          break;
        }
        // Only a first picture with it makes a program ready for good
        show(now, true);
        again();
        draw();
        show(now, false);
        await breathe();
      }
      show(all, true);
      resize();
      await scene.whenReadyAsync(true);
      for (const undo of back) undo();
      again();
    },
    /** From now on the clock runs. */
    run(step, draw) {
      stock.calm().then(tidy).catch(() => {});
      const count = debug && createMeter(readout);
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
        if (count) count(real, performance.now() - now, engine, scene, { pictures: `${Math.round(stock.bytes / 2 ** 20)} MiB` });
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
