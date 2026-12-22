// /assets: the groups. /assets/<group>: its models, six at a time, page below page. /fight/<nr>: who to fight.
// The search goes through all models. Every card is a small window onto the gray pane;
// one renderer draws them in turn and each card keeps a copy of its picture, so cards scroll without lagging behind.
import * as THREE from "three";
import { createLoading, placeCrystal } from "../loading.js";
import { createStudio } from "../studio.js";
import { filesOf, loadAsset, warmUp } from "./assets.js";
import { createBar } from "./bar.js";
import { CATALOGUE, FIGHTERS, GROUPS, ORDER } from "./catalogue.js";

const PER_PAGE = 6;
const TURN = (Math.PI * 2) / 18; // rad/s
const STICK_REPEAT = 0.28; // s between two steps while a controller's stick is held

const plain = (text) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/** onOpen(address): someone has picked a card. */
export function createGrid(renderer, { onOpen, onBack, onGroup }) {
  const root = document.createElement("div");
  root.id = "grid";
  root.innerHTML = `
    <header>
      <div class="place"></div>
      <input type="search" placeholder="Search all assets" aria-label="Search all assets" autocomplete="off" spellcheck="false">
      <output></output>
    </header>
    <main tabindex="-1"></main>`;
  document.body.append(root);
  const bar = createBar(root.querySelector(".place"), { back: { label: "Back", act: onBack } });
  const backKey = root.querySelector(".back");
  const list = root.querySelector("main");
  const search = root.querySelector("input");
  const range = root.querySelector("output");

  const studio = createStudio({ shadowSize: 1024 });
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 200);
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const size = new THREE.Vector3();
  const middle = new THREE.Vector3();
  let shown = []; // cards that match the search
  let turn = false; // which half of the cards is drawn this frame
  let page = 0;
  let wait = 0;

  // nr: of the model in its window. href: where it leads, set by whoever shows it.
  function createCard(nr, name, note, words = "") {
    const el = document.createElement("a");
    el.innerHTML = `<div class="window"><canvas></canvas></div><b>${name}</b><small>${note}</small>`;
    el.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab or window
      e.preventDefault();
      onOpen(el.getAttribute("href"));
    });
    const canvas = el.querySelector("canvas");
    return { nr, el, canvas, pane: canvas.getContext("2d"), text: plain(`${name} ${words} ${nr}`), asset: null, state: "empty", near: false, angle: 0.5, drawn: false };
  }
  const groupOf = (entry) => GROUPS.find((g) => g.id === entry.group);
  const assets = new Map(ORDER.map((nr) => [nr, createCard(nr, CATALOGUE[nr - 1].name, nr, `${CATALOGUE[nr - 1].words} ${groupOf(CATALOGUE[nr - 1]).name}`)]));
  const groups = GROUPS.map(({ id, name, cover }) => {
    const card = createCard(cover, name, CATALOGUE.filter((entry) => entry.group === id).length);
    card.el.href = `/assets/${id}`;
    return card;
  });
  const cards = [...groups, ...assets.values()];
  let view = {}; // what is shown: {}, { group } or { fighter }

  // --- loading: a card starts when it comes near, with the game's crystal in its window -----
  async function fill(card) {
    card.state = "loading";
    const crystal = placeCrystal(card.el.querySelector(".window"));
    const loading = createLoading(crystal);
    try {
      await loading.fetch(filesOf(card.nr));
      card.asset = await loadAsset(card.nr, renderer);
      loading.step(0.5);
      await warmUp(renderer, card.asset.root, camera, studio.scene);
      card.state = "ready";
      loading.finish({ keep: true });
    } catch (err) {
      console.error(`Could not load asset ${card.nr}`, err);
      card.state = "failed"; // its crystal stays cold
      crystal.style.setProperty("--fire", "0%");
      crystal.style.pointerEvents = "none";
    }
  }
  const watch = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        const card = cards.find((c) => c.el === target);
        card.near = isIntersecting;
        if (isIntersecting && card.state === "empty") fill(card);
      }
    },
    { root: list, rootMargin: "20% 0px" },
  );
  for (const c of cards) watch.observe(c.el);

  // --- pages and search ----------------------------------------------------------------
  function count() {
    page = Math.round(list.scrollTop / Math.max(list.clientHeight, 1));
    const from = page * PER_PAGE + 1;
    range.textContent = shown.length > PER_PAGE ? `${from}–${Math.min(from + PER_PAGE - 1, shown.length)} of ${shown.length}` : "";
  }
  function filter() {
    const words = plain(search.value).split(/\s+/).filter(Boolean);
    const all = [...assets.values()];
    if (view.fighter) shown = FIGHTERS.map((nr) => assets.get(nr));
    else if (words.length) shown = all.filter((c) => words.every((w) => c.text.includes(w)));
    else if (view.group) shown = all.filter((c) => CATALOGUE[c.nr - 1].group === view.group);
    else shown = groups;
    for (const c of all) c.el.href = view.fighter ? `/fight/${view.fighter}/vs/${c.nr}` : `/assets/${c.nr}`;
    const pages = [];
    for (let i = 0; i < shown.length; i += PER_PAGE) {
      const section = document.createElement("section");
      section.append(...shown.slice(i, i + PER_PAGE).map((c) => c.el));
      pages.push(section);
    }
    if (!pages.length) {
      const nothing = document.createElement("p");
      nothing.textContent = "Nothing found";
      pages.push(nothing);
    }
    for (const c of cards) if (!shown.includes(c)) c.near = false;
    list.replaceChildren(...pages);
    list.scrollTop = 0;
    count();
  }
  search.addEventListener("input", () => {
    filter();
    const q = search.value.trim();
    history.replaceState(history.state, "", location.pathname + (q ? `?q=${encodeURIComponent(q)}` : ""));
  });
  list.addEventListener("scroll", count, { passive: true });

  function toPage(n, behavior = "smooth") {
    list.scrollTo({ top: n * list.clientHeight, behavior: still.matches ? "instant" : behavior });
  }
  function focus(i, behavior) {
    if (!shown[i]) return;
    shown[i].el.focus({ preventScroll: true, focusVisible: true });
    toPage(Math.floor(i / PER_PAGE), behavior);
  }
  /** Moves the focus over the cards, for arrow keys and controllers. */
  function step(dx, dy) {
    const i = shown.findIndex((c) => c.el === document.activeElement);
    if (i < 0) return focus(page * PER_PAGE);
    const columns = getComputedStyle(shown[i].el.parentElement).gridTemplateColumns.split(" ").length;
    focus(THREE.MathUtils.clamp(i + dx + dy * columns, 0, shown.length - 1));
  }
  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  root.addEventListener("keydown", (e) => {
    const inSearch = e.target === search;
    if (!ARROWS[e.key] || (inSearch && e.key !== "ArrowDown")) return;
    e.preventDefault();
    if (inSearch) focus(page * PER_PAGE);
    else step(...ARROWS[e.key]);
  });
  function steer(dt, input) {
    if (input.menu || input.back) {
      if (document.activeElement === search) return search.blur();
      return onBack();
    }
    if (input.device !== "pad") return;
    if (input.tab) return onGroup(input.tab);
    wait -= dt;
    const push = Math.max(Math.abs(input.x), Math.abs(input.y));
    if (push < 0.5) wait = 0;
    else if (wait <= 0) {
      wait = STICK_REPEAT;
      if (Math.abs(input.x) > Math.abs(input.y)) step(Math.sign(input.x), 0);
      else step(0, Math.sign(input.y));
    }
    if (input.jump) shown.find((c) => c.el === document.activeElement)?.el.click();
  }

  // --- drawing -----------------------------------------------------------------------
  function draw(card, dt, now) {
    const { canvas, asset } = card;
    const ratio = renderer.getPixelRatio();
    const w = Math.round(canvas.clientWidth * ratio);
    const h = Math.round(canvas.clientHeight * ratio);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    renderer.getDrawingBufferSize(size);
    if (size.x !== w || size.y !== h) renderer.setSize(w / ratio, h / ratio, false);

    if (!still.matches) card.angle += TURN * dt;
    asset.root.rotation.y = card.angle;
    studio.scene.add(asset.root);
    asset.update?.(dt, now, null);

    // It fills the window at every angle, seen a little from above.
    asset.box.getSize(size);
    const around = Math.hypot(Math.max(-asset.box.min.x, asset.box.max.x), Math.max(-asset.box.min.z, asset.box.max.z)) * 0.86;
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.aspect = w / h;
    const away = Math.max((size.y * 0.5 + around * 0.2) / half, around / (half * camera.aspect)) * 1.1 + around * 0.45;
    middle.set(0, size.y * 0.48, 0);
    camera.position.set(0, middle.y + away * 0.19, away);
    camera.near = away / 50;
    camera.far = away * 12;
    camera.lookAt(middle);
    camera.updateProjectionMatrix();
    studio.scene.fog.near = away * 1.6;
    studio.scene.fog.far = away * 5;
    studio.light(0, 0, Math.max(around, size.y) * 1.25);
    renderer.render(studio.scene, camera);
    card.pane.drawImage(renderer.domElement, 0, 0);
    studio.scene.remove(asset.root);
    card.drawn = true;
  }

  return {
    root,
    /** view: {} for the groups, { group } for one of them, { fighter } to pick an opponent for that number. */
    open(next, text = "") {
      view = next;
      const group = GROUPS.find((g) => g.id === view.group);
      bar.title.textContent = view.fighter ? `${CATALOGUE[view.fighter - 1].name} against…` : (group?.name ?? "Assets");
      document.title = `${bar.title.textContent} · Ember Isle`;
      backKey.hidden = !view.group && !view.fighter;
      search.hidden = Boolean(view.fighter);
      search.value = text;
      filter();
    },
    /** Scrolls to a number, or a group, and puts the focus on it. */
    reveal(address) {
      focus(shown.findIndex((c) => c.el.getAttribute("href") === address), "instant");
    },
    update(dt, now, input) {
      bar.device(input.device);
      steer(dt, input);
      turn = !turn;
      shown.forEach((card, i) => {
        // Half of them each frame is smooth enough and leaves phones time to breathe.
        if (card.near && card.state === "ready" && (!card.drawn || (i % 2 === 0) === turn)) draw(card, dt * 2, now);
      });
    },
  };
}
