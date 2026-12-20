import { classic } from "../models.js";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  fox,
  monster,
  pine,
  shape,
  stone,
  ball,
  blade,
  ember,
  gate,
} from "../models.js";
const $ = (s) => document.querySelector(s),
  renderer = new T.WebGLRenderer({ antialias: true }),
  camera = new T.PerspectiveCamera(39, 1, 0.04, 110),
  scene = new T.Scene(),
  controls = new OrbitControls(camera, renderer.domElement);
document.body.append(renderer.domElement);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
scene.background = new T.Color(0xdce9df);
scene.fog = new T.FogExp2(0xdce9df, 0.052);
const sun = new T.DirectionalLight(0xffefd7, 2.25);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.normalBias = 0.012;
scene.add(sun, sun.target, new T.HemisphereLight(0xfffaff, 0xacc4bd, 1.7));
const ground = new T.Mesh(
  new T.PlaneGeometry(200, 200),
  new T.MeshStandardMaterial({ color: 0xb4ccba }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
const grid = new T.GridHelper(120, 120, 0x8dab98, 0x9abbab);
grid.position.set(24, 0.005, 0);
scene.add(ground, grid);
const select = $("select"),
  items = [];
function add(name, height, make) {
  const group = new T.Group();
  group.position.x = items.length * 7;
  scene.add(group);
  items.push({ group, height });
  select.add(new Option(name, items.length - 1));
  return make(group);
}
const animate = add("Fox scout", 2.45, fox);
const original = add("Game fox", 2.3, classic);
add("Ember blade", 2, (g) => {
  g.position.y = 0.4;
  g.rotation.x = Math.PI / 2;
  blade(g);
});
add("Shade", 1.4, (g) => {
  monster(g);
  g.rotation.y = Math.PI;
});
add("Guardian", 2.38, (g) => {
  monster(g);
  g.rotation.y = Math.PI;
  g.scale.setScalar(1.7);
});
const shard = add("Ember shrine", 2.9, (g) => {
  const ring = new T.Group();
  g.add(ring);
  ring.position.y = 1.86;
  return ember(g, ring, 0, 0);
});
add("Island pine", 4.6, (g) => pine(g, 0, 0, 4));
add("Boulder", 1.25, (g) => shape(g, ball, stone, 0, 0.32, 0, 2, 1.7, 1.8));
add("North gate", 6.5, (g) => {
  g.position.z = 18;
  gate(g);
});
controls.maxPolarAngle = Math.PI * 0.49;
controls.screenSpacePanning = false;
controls.minDistance = 0.65;
controls.maxDistance = 32;
controls.zoomSpeed = 0.8;
let action = 0;
function focus() {
  const i = select.selectedIndex,
    { height, group } = items[i];
  $("section").hidden = i > 1;
  const distance =
    height * Math.max(innerHeight < 501 ? 2.45 : 2.7, 1.85 / camera.aspect);
  controls.target.set(
    group.position.x,
    height * (innerHeight < 501 ? 0.39 : 0.3),
    0,
  );
  camera.position
    .copy(controls.target)
    .add(new T.Vector3(-0.32, 0.24, -1).normalize().multiplyScalar(distance));
  controls.update();
}
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(1.75, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  focus();
}
onresize = resize;
resize();
select.onchange = $("#reset").onclick = focus;
document.querySelectorAll("footer nav button").forEach(
  (b, i) =>
    (b.onclick = () => {
      select.selectedIndex =
        (items.length + select.selectedIndex + (i ? 1 : -1)) % items.length;
      focus();
    }),
);
const poses = [...document.querySelectorAll("section button")];
poses.forEach(
  (b, i) =>
    (b.onclick = () => {
      action = i;
      poses.forEach((p) => p.setAttribute("aria-pressed", p === b));
    }),
);
poses[0].click();
let pan = false;
$("#mode").onclick = () => {
  pan = !pan;
  controls.touches.ONE = pan ? T.TOUCH.PAN : T.TOUCH.ROTATE;
  controls.mouseButtons.LEFT = pan ? T.MOUSE.PAN : T.MOUSE.ROTATE;
  $("#mode").textContent = pan ? "Orbit" : "Pan";
  $("#hint").textContent =
    (pan ? "Drag to move" : "Drag to orbit") + " · Pinch or scroll to zoom";
};
renderer.setAnimationLoop((ms) => {
  let t = ms / 1000;
  animate(t, action === 1, action === 2 ? 0.38 - (t % 1.35) : 0);
  original(t, action === 1, action === 2 ? 0.38 - (t % 1.35) : 0);
  shard.rotation.y = t;
  sun.target.position.copy(controls.target);
  sun.position.copy(controls.target).add(new T.Vector3(4, 8, -4));
  renderer.render(scene, camera);
});
