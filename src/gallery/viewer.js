// /assets/<nr>: one model alone on the gray pane, to look at from all sides, with its movements in a list at the side.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createLoading, placeCrystal } from "../loading.js";
import { createStudio } from "../studio.js";
import { filesOf, loadAsset, warmUp } from "./assets.js";
import { createBar } from "./bar.js";
import { CATALOGUE } from "./catalogue.js";

const STICK_REPEAT = 0.25; // s between two steps down the list while the stick is held

export function createViewer(renderer, { onBack, onTurn, onOpen }) {
  const root = document.createElement("div");
  root.id = "viewer";
  root.className = "stage";
  root.hidden = true;
  const bar = createBar(root, {
    back: { label: "Back", act: onBack },
    previous: { label: "Previous", act: () => onTurn(-1) },
    next: { label: "Next", act: () => onTurn(1) },
  });
  const side = document.createElement("aside");
  side.innerHTML = `<div class="ways"><a class="play">Play as</a><a class="fight">Fight</a></div><div class="moves" role="listbox" aria-label="Movements"></div>`;
  root.append(side);
  document.body.append(root);
  const ways = side.querySelector(".ways");
  const [play, fight] = ways.children;
  const list = side.querySelector(".moves");
  for (const way of [play, fight]) {
    way.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      onOpen(way.getAttribute("href"));
    });
  }

  const studio = createStudio();
  const { scene } = studio;
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 400);
  const orbit = new OrbitControls(camera, renderer.domElement);
  Object.assign(orbit, { enabled: false, enableDamping: true, dampingFactor: 0.09, maxPolarAngle: 1.62, rotateSpeed: 0.8, zoomSpeed: 0.8 });
  const middle = new THREE.Vector3();
  const size = new THREE.Vector3();
  const around = new THREE.Spherical();
  const offset = new THREE.Vector3();
  let asset = null;
  let current = 0;
  let visit = 0; // counts the models opened, so a slow one cannot appear after a later one
  let wait = 0;

  function pick(i, { scroll = true } = {}) {
    current = i;
    asset?.pick?.(i);
    const buttons = [...list.querySelectorAll("button")];
    buttons.forEach((b, k) => b.setAttribute("aria-selected", String(k === i)));
    if (scroll) buttons[i]?.scrollIntoView({ block: "nearest", inline: "center" });
    const url = new URL(location.href);
    if (i) url.searchParams.set("move", i);
    else url.searchParams.delete("move");
    history.replaceState(history.state, "", url);
  }
  function fill(moves = []) {
    list.replaceChildren();
    moves.forEach((move, i) => {
      if (move.unused && !moves[i - 1]?.unused) {
        const heading = document.createElement("h2");
        heading.textContent = "Not in the game yet";
        list.append(heading);
      }
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "option");
      button.textContent = move.name;
      button.addEventListener("click", () => {
        pick(i, { scroll: false });
        button.blur();
      });
      list.append(button);
    });
    list.hidden = !moves.length;
    side.hidden = !moves.length && ways.hidden;
  }

  function leave() {
    visit++;
    root.querySelector(".loading")?.remove();
    if (asset) {
      asset.pick?.(0); // as it is on its card
      scene.remove(asset.root);
    }
    asset = null;
    orbit.enabled = false;
  }

  async function open(nr) {
    leave();
    const mine = visit;
    const entry = CATALOGUE[nr - 1];
    const wanted = Number(new URLSearchParams(location.search).get("move") ?? 0);
    root.hidden = false;
    bar.title.textContent = entry.name;
    document.title = `${entry.name} · Ember Isle`;
    play.href = `/play/${nr}`;
    fight.href = `/fight/${nr}`;
    fight.hidden = !entry.fight;
    ways.hidden = !entry.play;
    fill();
    resize();
    const crystal = placeCrystal(root);
    const loading = createLoading(crystal);
    try {
      await loading.fetch(filesOf(nr));
      const next = await loadAsset(nr, renderer);
      if (mine !== visit) return;
      loading.step(0.5);
      next.root.rotation.y = 0;
      await warmUp(renderer, next.root, camera, scene);
      if (mine !== visit) return;
      asset = next;
      scene.add(asset.root);
      fill(asset.moves);
      resize();
      frame();
      if (asset.moves) pick(wanted > 0 && wanted < asset.moves.length ? wanted : 0);
      orbit.enabled = true;
      loading.finish({ keep: true });
    } catch (err) {
      if (mine !== visit) return;
      console.error(`Could not load asset ${nr}`, err);
      crystal.style.setProperty("--fire", "0%"); // it stays cold; the buttons still work
    }
  }

  // Puts the camera so that all of it is in view.
  function frame() {
    asset.box.getSize(size);
    middle.set(0, size.y * 0.5, 0);
    const wide = Math.hypot(size.x, size.z) / 2;
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const aspect = Math.min(1, (innerWidth - (besides() ? 280 : 0)) / innerHeight);
    const free = 1 - (side.hidden || besides() ? 80 : 160) / innerHeight; // between the bar and the list
    const away = (Math.max((size.y * 0.5) / free, (wide * 0.9) / aspect) / half) * 1.15 + wide * 0.4;
    camera.position.setFromSphericalCoords(away, 1.43, 0.5).add(middle);
    orbit.target.copy(middle);
    orbit.minDistance = Math.max(0.25, away * 0.12);
    orbit.maxDistance = away * 2.2;
    camera.near = away / 100;
    scene.fog.near = away * 1.8;
    scene.fog.far = away * 6;
    camera.updateProjectionMatrix();
    orbit.update();
    studio.light(0, 0, Math.max(size.y, wide) * 1.3 + 0.6);
  }

  const besides = () => !side.hidden && innerWidth > 900;
  // The model stands in the middle of what the list leaves free: beside it, or above it on a phone.
  function resize() {
    camera.aspect = innerWidth / innerHeight;
    camera.setViewOffset(innerWidth, innerHeight, besides() ? 120 : 0, side.hidden || besides() ? 0 : 45, innerWidth, innerHeight);
    renderer.setSize(innerWidth, innerHeight);
  }

  // A controller's right stick turns the model, up and down on the left one goes through the list.
  function steer(dt, input) {
    if (input.device !== "pad") return;
    if (input.look || input.tilt) {
      around.setFromVector3(offset.copy(camera.position).sub(orbit.target));
      around.theta -= input.look;
      around.phi = THREE.MathUtils.clamp(around.phi - input.tilt, 0.05, orbit.maxPolarAngle);
      camera.position.setFromSpherical(around).add(orbit.target);
    }
    wait -= dt;
    if (Math.abs(input.y) < 0.5) wait = 0;
    else if (wait <= 0 && asset?.moves) {
      wait = STICK_REPEAT;
      pick((current + Math.sign(input.y) + asset.moves.length) % asset.moves.length);
    }
  }
  addEventListener("keydown", (e) => {
    if (root.hidden || e.repeat) return;
    if (e.code === "KeyQ") onTurn(-1);
    if (e.code === "KeyE") onTurn(1);
    const by = { ArrowUp: -1, ArrowDown: 1 }[e.code];
    if (by && asset?.moves) {
      e.preventDefault();
      pick((current + by + asset.moves.length) % asset.moves.length);
    }
  });

  return {
    open,
    resize,
    root,
    close() {
      if (root.hidden) return;
      leave();
      root.hidden = true;
    },
    update(dt, now, input) {
      bar.device(input.device);
      if (input.menu || input.back) return onBack();
      if (input.device === "pad" && input.tab) return onTurn(input.tab);
      if (input.device === "pad" && input.jump && !play.parentElement.hidden) return onOpen(play.getAttribute("href"));
      if (input.device === "pad" && input.attack && !fight.hidden && !ways.hidden) return onOpen(fight.getAttribute("href"));
      if (!asset) return;
      steer(dt, input);
      orbit.update(dt);
      asset.update?.(dt, now, camera.position);
      renderer.render(scene, camera);
    },
  };
}
