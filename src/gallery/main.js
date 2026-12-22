// The gallery at /assets: a grid of everything in the game, and a page for each at /assets/<nr>.
import * as THREE from "three";
import { createControls } from "../controls.js";
import { CATALOGUE } from "./catalogue.js";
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
const grid = createGrid(renderer, { onOpen: (nr) => go(`/assets/${nr}`) });
const viewer = createViewer(renderer, controls, { onBack: back, onTurn: turn });

const TITLE = "Assets · Ember Isle";
let open = 0; // the number shown, 0 = the grid
let last = 0;

function show() {
  const nr = Number(location.pathname.match(/^\/assets\/(\d+)/)?.[1] ?? 0);
  open = nr >= 1 && nr <= CATALOGUE.length ? nr : 0;
  grid.root.hidden = open > 0;
  renderer.domElement.hidden = open === 0;
  if (open) viewer.open(open);
  else {
    viewer.close();
    document.title = TITLE;
    grid.search(new URLSearchParams(location.search).get("q") ?? "");
    if (last) grid.reveal(last);
  }
  last = open;
}
function go(address) {
  history.pushState({ fromGrid: open === 0 }, "", address);
  show();
}
function back() {
  // The same as the browser's own way back, if that leads to the grid.
  if (history.state?.fromGrid) history.back();
  else go("/assets");
}
function turn(by) {
  const nr = ((open - 1 + by + CATALOGUE.length) % CATALOGUE.length) + 1;
  history.replaceState(history.state, "", `/assets/${nr}`);
  show();
}
addEventListener("popstate", show);
addEventListener("resize", () => viewer.resize());

const clock = new THREE.Clock();
function frame() {
  const dt = Math.max(Math.min(clock.getDelta(), 1 / 20), 1 / 240);
  const input = controls.read(dt);
  if (open) viewer.update(dt, clock.elapsedTime, input);
  else grid.update(dt, clock.elapsedTime, input);
  requestAnimationFrame(frame);
}
show();
requestAnimationFrame(frame);
