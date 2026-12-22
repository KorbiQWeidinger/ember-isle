// The gallery: /assets shows the groups, /assets/<group> what is in one, /assets/<nr> one model with its movements.
// /play/<nr> lets you control someone, /fight/<nr>/vs/<nr> fight against someone else. The addresses are in catalogue.js.
import * as THREE from "three";
import { createControls } from "../controls.js";
import { createArena } from "./arena.js";
import { CATALOGUE, FIGHTERS, GROUPS, ORDER, PLAYABLE } from "./catalogue.js";
import "../loading.css";
import "./gallery.css";
import { createGrid } from "./grid.js";
import { createViewer } from "./viewer.js";

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.domElement.id = "pane";
document.body.append(renderer.domElement);

const controls = createControls(renderer.domElement);
const grid = createGrid(renderer, { onOpen: go, onBack: back, onGroup: nextGroup });
const viewer = createViewer(renderer, { onBack: back, onTurn: turn, onOpen: go });
const arena = createArena(renderer, controls, { onBack: back, onOther: () => swap(`/fight/${route.nr}`) });

const has = (list, nr) => (list.includes(nr) ? nr : 0);
/** What an address shows: { page, view | nr, against, parent }; parent: where its way back leads. */
function read(path) {
  const [, area, first, , second] = path.replace(/\/$/, "").split("/");
  const nr = Number(first);
  if (area === "play" && has(PLAYABLE, nr)) return { page: arena, nr, parent: `/assets/${nr}` };
  if (area === "fight" && has(FIGHTERS, nr)) {
    const against = has(FIGHTERS, Number(second));
    const parent = `/assets/${nr}`;
    return against ? { page: arena, nr, against, parent } : { page: grid, view: { fighter: nr }, nr, parent };
  }
  if (area === "assets" && has(ORDER, nr)) return { page: viewer, nr, parent: `/assets/${CATALOGUE[nr - 1].group}` };
  if (area === "assets" && GROUPS.some((g) => g.id === first)) return { page: grid, view: { group: first }, parent: "/assets" };
  return { page: grid, view: {}, parent: null };
}

let route = null;
let last = null; // the address before this one

function show() {
  route = read(location.pathname);
  const { page, nr, against, view } = route;
  for (const other of [viewer, arena]) if (other !== page) other.close();
  grid.root.hidden = page !== grid;
  renderer.domElement.hidden = page === grid;
  if (page === grid) {
    grid.open(view, new URLSearchParams(location.search).get("q") ?? "");
    if (last) grid.reveal(last);
  } else page.open(nr, against);
  last = location.pathname;
}
/** One step deeper. Picking an opponent and the fight share one step, so that the way back leads out of both. */
function go(address) {
  if (route.view?.fighter) return swap(address);
  history.pushState({ inside: true }, "", address);
  show();
}
function swap(address, state = history.state) {
  history.replaceState(state, "", address);
  show();
}
function back() {
  // The same as the browser's own way back, if one came from inside the gallery.
  if (history.state?.inside) history.back();
  else if (route.parent) swap(route.parent);
}
const beside = (list, item, by) => list[(list.indexOf(item) + by + list.length) % list.length];
function turn(by) {
  const nr = beside(ORDER, route.nr, by);
  // In another group, back leads to that one.
  swap(`/assets/${nr}`, CATALOGUE[nr - 1].group === CATALOGUE[route.nr - 1].group ? history.state : null);
}
function nextGroup(by) {
  if (route.view.group) swap(`/assets/${beside(GROUPS, GROUPS.find((g) => g.id === route.view.group), by).id}`);
}
addEventListener("popstate", show);
addEventListener("resize", () => route.page.resize?.());

const clock = new THREE.Clock();
function frame() {
  const dt = Math.max(Math.min(clock.getDelta(), 1 / 20), 1 / 240);
  route.page.update(dt, clock.elapsedTime, controls.read(dt));
  requestAnimationFrame(frame);
}
show();
requestAnimationFrame(frame);
