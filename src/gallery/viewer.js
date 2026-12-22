// /assets/<nr>: one model on the gray pane, and the hero to run around it. Enemies can be fought.
import * as THREE from "three";
import { createDuel } from "../duel.js";
import { loadElf } from "../elf.js";
import { createFollowCamera } from "../followCamera.js";
import { loadFox } from "../fox.js";
import { createLoading, placeCrystal } from "../loading.js";
import { createPlayer } from "../player.js";
import { loadProps } from "../props.js";
import { createStudio } from "../studio.js";
import { createShapeshifter } from "../transform.js";
import { filesOf, loadAsset, warmUp } from "./assets.js";
import { CATALOGUE } from "./catalogue.js";

const ARRIVAL = 3; // s in which the camera comes down to her
const NEAREST = 2;
const FURTHEST = 16; // m, for the mouse wheel
const ARROW = (way) => `<svg viewBox="-8 -8 16 16" aria-hidden="true"><path d="M${-2.5 * way} -5.5L${3 * way} 0L${-2.5 * way} 5.5"/></svg>`;
const CARDS = `<svg viewBox="-8 -8 16 16" aria-hidden="true"><path d="M-5 -5h3.5v3.5h-3.5zM1.5 -5h3.5v3.5h-3.5zM-5 1.5h3.5v3.5h-3.5zM1.5 1.5h3.5v3.5h-3.5z"/></svg>`;
const KEYS = { keyboard: ["Esc", "Q", "E"], pad: ["B", "LB", "RB"], touch: [CARDS, ARROW(-1), ARROW(1)] };

export function createViewer(renderer, controls, { onBack, onTurn }) {
  const root = document.createElement("div");
  root.id = "viewer";
  root.hidden = true;
  root.innerHTML = `
    <nav>
      <button type="button" class="back"><span class="key lit"></span><span>Back</span></button>
      <h1></h1>
      <button type="button" class="previous"><span class="key lit"></span><span>Previous</span></button>
      <button type="button" class="next"><span>Next</span><span class="key lit"></span></button>
    </nav>`;
  document.body.append(root);
  const title = root.querySelector("h1");
  const caps = [...root.querySelectorAll(".key")];
  const act = { back: onBack, previous: () => onTurn(-1), next: () => onTurn(1) };
  for (const [name, fn] of Object.entries(act)) {
    const button = root.querySelector(`.${name}`);
    button.addEventListener("click", () => {
      button.blur(); // or Space would press it again instead of jumping
      fn();
    });
  }
  addEventListener("keydown", (e) => {
    if (root.hidden || e.repeat) return;
    if (e.code === "KeyQ") act.previous();
    if (e.code === "KeyE") act.next();
  });
  renderer.domElement.addEventListener("wheel", (e) => {
    if (cam) cam.dist = THREE.MathUtils.clamp(cam.dist * Math.exp(e.deltaY * 0.001), NEAREST, FURTHEST);
  }, { passive: true });

  const studio = createStudio();
  const { scene } = studio;
  scene.fog.near = 24;
  scene.fog.far = 70;
  const camera = new THREE.PerspectiveCamera(40, 1, 0.15, 200);
  let shifter;
  let player;
  let cam;
  let duel;
  let asset = null;
  let world = null; // what she cannot walk through
  let start = null;
  let reach = 8;
  let arrival = 1;
  let visit = 0; // counts the models opened, so a slow one cannot appear after a later one
  let device = null;

  let heroine; // she is loaded once
  function loadPlayer() {
    heroine ??= Promise.all([loadElf(), loadFox()]).then(
      async ([hero, fox]) => {
        shifter = createShapeshifter(scene, hero, fox);
        player = createPlayer(shifter, { x: 0, z: 0, heading: 0 });
        cam = createFollowCamera(camera, { x: 0, z: 0, heading: 0 });
        duel = createDuel({ player, shifter, cam, controls, restartAt: () => start });
        fox.root.visible = true;
        await warmUp(renderer, scene, camera, scene);
        shifter.settle("hero");
      },
      (err) => {
        heroine = null;
        throw err;
      },
    );
    return heroine;
  }

  function leave() {
    visit++;
    root.querySelector(".loading")?.remove();
    if (asset) {
      asset.enemy?.reset();
      scene.remove(asset.root);
    }
    asset = null;
    duel?.reset();
  }

  async function open(nr) {
    leave();
    const mine = visit;
    root.hidden = false;
    title.textContent = CATALOGUE[nr - 1].name;
    document.title = `${CATALOGUE[nr - 1].name} · Ember Isle`;
    resize();
    const crystal = placeCrystal(root);
    const loading = createLoading(crystal);
    try {
      await loading.fetch([...new Set([...filesOf(nr), "./elf.glb", "./fox.glb"])]);
      const [next] = await Promise.all([loadAsset(nr), loadPlayer()]);
      if (mine !== visit) return;
      loading.step(0.5);
      next.root.rotation.y = 0;
      scene.add(next.root);
      await warmUp(renderer, next.root, camera, scene);
      if (mine !== visit) return scene.remove(next.root);
      enter(next);
      loading.finish({ keep: true });
    } catch (err) {
      if (mine !== visit) return;
      console.error(`Could not load asset ${nr}`, err);
      crystal.style.setProperty("--fire", "0%"); // it stays cold; the buttons still work
    }
  }

  function enter(next) {
    asset = next;
    const size = next.box.getSize(new THREE.Vector3());
    const wide = Math.max(size.x, size.z) / 2;
    world = loadProps(scene, [{ position: [0, 0, 0], colliders: next.colliders, floors: next.floors }], []);
    // She faces it from in front, further off the bigger it is.
    start = { x: 0, z: next.box.max.z + Math.max(1.7, size.y * 1.05 - 1, wide * 0.7), heading: Math.PI };
    reach = Math.max(7, wide * 1.4 + 4, size.y * 0.9);
    shifter.settle("hero");
    duel.enemy = next.enemy ?? null;
    duel.place(start);
    player.pos.y = 0;
    cam.yaw += next.aside ?? 0.3; // so that she does not stand in front of it
    cam.pitch = size.y > 3 ? -0.1 : 0.12; // up at big things
    cam.dist = camera.aspect < 1 ? 3.6 : 4;
    arrival = 0;
  }

  function resize() {
    camera.aspect = innerWidth / innerHeight;
    camera.fov = camera.aspect < 1 ? 46 : 40; // as in the game
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  }

  function name(input) {
    if (input.device === device) return;
    device = root.dataset.device = input.device;
    caps.forEach((cap, i) => (cap.innerHTML = KEYS[device][i]));
  }

  return {
    open,
    resize() {
      if (!root.hidden) resize();
    },
    close() {
      leave();
      root.hidden = true;
    },
    update(realDt, now, input) {
      name(input);
      if (input.menu || input.back) return onBack();
      if (input.device === "pad" && input.tab) return onTurn(input.tab);
      if (!asset) return;
      const { enemy } = asset;
      const dt = duel.tick(realDt, input);
      if (input.transform && !player.airborne && !duel.fight.busy) shifter.toggle();
      cam.turn(input);
      player.walk(dt, input, cam.yaw, { lunge: duel.strike(dt, input.attack) });
      duel.slide(dt);
      enemy?.pushOut(player.pos, player.radius);
      world.resolveCollisions(player.pos, player.radius);
      const ground = world.floorHeight(player.pos.x, player.pos.z);
      player.jumpOrFall(dt, input.jump, !shifter.busy && !duel.fight.busy, ground);
      asset.update?.(dt, now, { player, vulnerable: duel.vulnerable, ready: !duel.down, onHit: (dx, dz) => duel.knockDown(dx, dz), onShake: duel.shake });
      shifter.update(dt, player.pos, player.heading, player.speed, player.turnRate, ground);

      cam.frame(dt, shifter.form === "fox", enemy?.engaged || enemy?.falling ? 1 : 0);
      arrival = Math.min(1, arrival + realDt / ARRIVAL);
      cam.follow(dt, player, {
        ground,
        drift: !input.looking,
        far: 1 - THREE.MathUtils.smootherstep(arrival, 0, 1),
        clearView: (from, to) => Math.min(world.clearView(from, to), enemy?.clearView(from, to) ?? 1),
      });
      duel.shakeCamera(camera, realDt, now);

      // The light stays on the model for as long as she is near it, then goes with her.
      const away = Math.hypot(player.pos.x, player.pos.z);
      const share = Math.max(0, away - reach * 0.7) / Math.max(away, 1e-3);
      studio.light(player.pos.x * share, player.pos.z * share, reach);
      renderer.render(scene, camera);
    },
  };
}
