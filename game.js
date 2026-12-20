import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
const $ = (s) => document.querySelector(s),
  scene = new T.Scene(),
  camera = new T.PerspectiveCamera(45, 1, 0.1, 95),
  renderer = new T.WebGLRenderer({ antialias: true });
document.body.append(renderer.domElement);
scene.background = new T.Color(0x9fe5ee);
scene.fog = new T.FogExp2(0xbdebef, 0.029);
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.setSize(innerWidth, innerHeight);
}
onresize = resize;
resize();
const sun = new T.DirectionalLight(0xffebbd, 2.1);
sun.position.set(-18, 32, 14);
sun.castShadow = true;
Object.assign(sun.shadow.camera, {
  left: -33,
  right: 33,
  top: 33,
  bottom: -33,
});
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.035;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
scene.add(sun, new T.HemisphereLight(0xfffaff, 0xb7cbea, 1.65));
const { sin, cos, hypot, PI } = Math;
let seed = 72;
function rand() {
  return (seed = (seed * 16807) % 2147483647) / 2147483647;
}
function group(x = 0, z = 0, parent = scene) {
  let g = new T.Group();
  parent.add(g);
  g.position.set(x, 0, z);
  return g;
}
const land = group(),
  cube = new T.BoxGeometry(),
  ball = new T.DodecahedronGeometry(0.5),
  cone = new T.ConeGeometry(0.5, 1, 8),
  disc = new T.CylinderGeometry(0.5, 0.5, 1, 16),
  gem = new T.OctahedronGeometry(0.5),
  mats = {};
function shape(parent, geo, color, x, y, z, w, h = w, d = w) {
  let m = new T.Mesh(
    geo,
    (mats[color] ??= new T.MeshStandardMaterial({ color, flatShading: true })),
  );
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
const stone = 0x758986,
  light = 0xb1bbaa,
  gold = 0xffac20,
  ink = 0x252339,
  cream = 0xffebbe;
shape(scene, disc, 0x24bfcf, 0, -0.8, 0, 180, 0.2, 180);
shape(
  land,
  new T.CylinderGeometry(0.5, 0.5, 1, 80),
  0xdab678,
  0,
  -0.6,
  0,
  50,
  1,
  50,
);
shape(
  land,
  new T.CylinderGeometry(0.5, 0.5, 1, 80),
  0x92cd51,
  0,
  -0.15,
  0,
  48,
  0.3,
  48,
);
const sites = [
    [1, 4],
    [-15, -4],
    [14, -9],
  ],
  gate = [0, -18],
  rocks = [];
for (let i = 0; i < 600; i++) {
  let a = rand() * 7,
    r = 26 + rand() * 30;
  shape(
    land,
    cube,
    0x9beee1,
    r * cos(a),
    -0.69,
    r * sin(a),
    rand() * 2,
    0.015,
    0.07,
  );
  if (i < 38)
    shape(
      land,
      cone,
      0x44878d,
      45 * cos(a),
      -1,
      45 * sin(a),
      14,
      6 + rand() * 23,
      15,
    );
}
for (let [x, z] of [[0, 18], ...sites, gate]) {
  for (let j = 0; j <= 42; j++) {
    let f = j / 42;
    shape(
      land,
      disc,
      j % 3 ? 0xeac077 : 0xe9bd74,
      x * f + sin(f * 6) * 0.8,
      0.008 + rand() * 0.01,
      z * f,
      2.7 + rand(),
      0.02,
      3,
    );
  }
}
for (let i = 0; i < 2600; i++) {
  let x = rand() * 48 - 24,
    z = rand() * 48 - 24,
    r = hypot(x, z);
  if (r > 23.7) continue;
  let clear =
    Math.abs(x) < 3 ||
    Math.abs(z + x * 0.64) < 2.4 ||
    Math.abs(z - x * 0.27) < 2.3 ||
    sites.some(([a, b]) => hypot(a - x, b - z) < 3);
  if (i < 165 && !clear && rocks.every(([a, b]) => hypot(a - x, b - z) > 2.6)) {
    let h = 2 + rand() * 3;
    rocks.push([x, z]);
    if (rand() < 0.21) shape(land, ball, stone, x, 0.32, z, 2, 1.7, 1.8);
    else {
      shape(land, disc, 0x805038, x, 0.8, z, 0.45, 1.6, 0.45);
      for (let k = 0; k < 3; k++)
        shape(
          land,
          cone,
          [0x126951, 0x19895a, 0x46aa57][k],
          x,
          h * (0.45 + k * 0.21),
          z,
          h * (0.75 - k * 0.13),
          h * 0.65,
          h * (0.75 - k * 0.13),
        );
    }
  } else if (!clear || rand() < 0.22) {
    let c =
      rand() < 0.12
        ? rand() < 0.5
          ? 0xfff7c4
          : 0xffae38
        : rand() < 0.5
          ? 0x69b642
          : 0xc2dc52;
    for (let k = -1; k <= 1; k++)
      shape(
        land,
        cone,
        c,
        x + k * 0.11,
        0.12,
        z,
        0.13,
        0.2 + rand() * 0.28,
        0.14,
      ).rotation.z = -k * 0.4;
  }
}
for (let x of [-2, 2]) {
  for (let j = 0; j < 5; j++)
    shape(
      land,
      cube,
      j % 2 ? stone : light,
      x,
      0.55 + j * 1.1,
      -18,
      j ? 1.2 : 1.8,
      1.07,
      1.5,
    );
  shape(land, cube, gold, x, 4, -17.2, 0.51, 0.51, 0.12).rotation.z = 0.785;
}
shape(land, cube, stone, 0, 5.7, -18, 6, 0.8, 2);
shape(land, cube, 0x528839, 0, 6.2, -18, 6.2, 0.25, 2.1);
shape(land, gem, gold, 0, 5.6, -16.9, 1.3, 1.9, 0.6);
const portal = shape(scene, cube, 0x364353, 0, 2.7, -18, 3, 5.4, 0.4);
const shards = sites.map(([x, z]) => {
  shape(land, disc, stone, x, 0.22, z, 1.65, 0.44, 1.65);
  shape(land, disc, cream, x, 0.49, z, 1.42, 0.12, 1.42);
  let g = group(x, z);
  shape(g, gem, gold, 0, 0, 0, 0.82, 1.42, 0.82);
  shape(g, new T.TorusGeometry(0.86, 0.035, 6, 36), 0xffec80, 0, 0, 0, 1);
  return g;
});
// Batch the island by material.
land.updateMatrixWorld();
for (let mat of Object.values(mats)) {
  let pieces = land.children
    .filter((m) => m.material === mat)
    .map((m) =>
      (m.geometry.index
        ? m.geometry.toNonIndexed()
        : m.geometry.clone()
      ).applyMatrix4(m.matrixWorld),
    );
  if (!pieces.length) continue;
  let mesh = new T.Mesh(mergeGeometries(pieces), mat);
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}
scene.remove(land);
land.clear();
const hero = group(),
  orange = 0xe85420;
shape(hero, ball, 0x166088, 0, 0.74, 0, 0.86, 1, 0.64);
shape(hero, ball, orange, 0, 1.43, 0, 1.15, 0.98, 0.98);
shape(hero, ball, cream, 0, 1.29, -0.39, 0.7, 0.42, 0.49);
shape(hero, ball, ink, 0, 1.35, -0.64, 0.18);
shape(hero, disc, 0xcc2033, 0, 1, 0, 0.94, 0.24, 0.84);
shape(hero, ball, orange, 0, 0.65, 0.56, 0.52, 0.52, 1.26).rotation.x = -0.35;
shape(hero, ball, cream, 0, 0.84, 1, 0.38, 0.42, 0.58);
const boots = [];
for (let s of [-1, 1]) {
  shape(hero, cone, orange, s * 0.35, 1.93, 0, 0.48, 0.7, 0.42).rotation.z =
    -s * 0.18;
  shape(hero, ball, ink, s * 0.27, 1.5, -0.4, 0.115, 0.2, 0.1);
  boots.push(shape(hero, cube, ink, s * 0.2, 0.21, 0, 0.29, 0.43, 0.41));
}
const sword = group(0.46, -0.1, hero);
sword.position.y = 0.73;
shape(sword, cube, gold, 0, 0, -0.22, 0.55, 0.13, 0.15);
shape(sword, cube, 0xc0faff, 0, 0, -0.91, 0.175, 0.1, 1.3);
const foes = [
  [3, 0],
  [-13, -2],
  [-16, -6],
  [13, -6],
  [15, -11],
  [0, -14],
].map(([x, z], i) => {
  let g = group(x, z),
    size = i === 5 ? 1.7 : 1;
  g.scale.setScalar(size);
  shape(g, ball, 0x633884, 0, 0.55, 0, 1.45, 1.3, 1.25);
  for (let s of [-1, 1]) {
    shape(
      g,
      ball,
      0xffdf46,
      s * 0.23,
      0.66,
      0.54,
      0.22,
      0.11,
      0.08,
    ).rotation.z = s * 0.35;
    shape(g, cone, ink, s * 0.39, 1.1, 0, 0.3, 0.5, 0.3);
  }
  return g;
});
const key = "ember-isle-v1",
  dialog = $("dialog"),
  file = $("input");
function fresh() {
  return {
    version: 1,
    x: 0,
    z: 12,
    hp: 3,
    bits: 0,
    enemies: [2, 2, 2, 2, 2, 5],
    won: false,
  };
}
let state = fresh(),
  timer,
  available = true;
function notify(msg) {
  $("#toast").textContent = msg;
  clearTimeout(timer);
  timer = setTimeout(() => ($("#toast").textContent = ""), 2400);
}
function persist() {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    available = false;
  }
}
function decode(raw) {
  let s = JSON.parse(raw);
  if (
    s.version !== 1 ||
    ![s.x, s.z].every(Number.isFinite) ||
    hypot(s.x, s.z) > 23.51 ||
    ![1, 2, 3].includes(s.hp) ||
    !Number.isInteger(s.bits) ||
    s.bits < 0 ||
    s.bits > 7 ||
    typeof s.won !== "boolean" ||
    !Array.isArray(s.enemies) ||
    s.enemies.length !== 6 ||
    !s.enemies.every((v) => Number.isInteger(v) && v >= 0 && v <= 5)
  )
    throw Error();
  return s;
}
try {
  if (localStorage.getItem(key)) state = decode(localStorage.getItem(key));
} catch {
  notify("Local save unavailable");
}
setInterval(persist, 2500);
addEventListener("pagehide", persist);
let keys = {},
  jx = 0,
  jz = 0,
  attack = 0,
  boost = 0,
  cool = 0,
  immune = 0,
  t = 0,
  last = 0,
  previous = false;
function pause() {
  if (dialog.open) {
    if (!state.won) dialog.close();
    return;
  }
  persist();
  $("#story").textContent = state.won
    ? "The gate glows again. Ember Isle is safe!"
    : "Find three golden embers, defeat the guardian and enter the northern gate.";
  $("#resume").hidden = state.won;
  $("#statusText").textContent =
    (available ? "Autosaved on this device" : "Autosave unavailable") +
    " • Gamepad A slash, B dash, Start menu";
  dialog.showModal();
}
$("#menu").onclick = $("#resume").onclick = pause;
dialog.oncancel = (e) => {
  if (state.won) e.preventDefault();
};
$("#save").onclick = () => {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(state)], { type: "application/json" }),
  );
  a.download = "ember-isle.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
};
function load(s) {
  state = s;
  foes.forEach((g, i) => g.position.copy(homes[i]));
  attack = boost = cool = immune = 0;
  persist();
  dialog.close();
  if (s.won) pause();
}
$("#openFile").onclick = () => file.click();
file.onchange = async () => {
  try {
    load(decode(await file.files[0].text()));
  } catch {
    $("#statusText").textContent = "Invalid Ember Isle save";
  }
  file.value = "";
};
$("#reset").onclick = () => {
  if (confirm("Replace your autosave with a new adventure?")) load(fresh());
};
onkeydown = (e) => {
  keys[e.code] = true;
  if (
    ["Space", "ShiftLeft", "ShiftRight"].includes(e.code) &&
    !dialog.open &&
    !e.repeat
  )
    keys["tap" + e.code] = true;
  if (e.code === "Escape" && !dialog.open) {
    e.preventDefault();
    pause();
  }
};
onkeyup = (e) => (keys[e.code] = false);
onblur = () => {
  keys = {};
  jx = jz = 0;
  persist();
};
for (let id of ["hit", "dash", "stick"]) {
  let el = $("#" + id);
  function move(e) {
    if (!el.hasPointerCapture(e.pointerId) || id !== "stick") return;
    let r = el.getBoundingClientRect(),
      x = e.clientX - r.left - 56,
      z = e.clientY - r.top - 56,
      d = Math.max(40, hypot(x, z));
    jx = x / d;
    jz = z / d;
    $("i").style.transform = "translate(" + jx * 36 + "px," + jz * 36 + "px)";
  }
  el.onpointerdown = (e) => {
    el.setPointerCapture(e.pointerId);
    keys[id] = true;
    keys["tap" + id] = true;
    move(e);
  };
  el.onpointermove = move;
  el.onlostpointercapture = () => {
    keys[id] = false;
    if (id === "stick") {
      jx = jz = 0;
      $("i").style.transform = "";
    }
  };
}
const homes = foes.map((g) => g.position.clone()),
  ctx = $("#map").getContext("2d");
function hud() {
  let { x, z, bits, hp, enemies } = state;
  $("#life").textContent = "♥".repeat(hp) + "♡".repeat(3 - hp);
  $("#quest").innerHTML =
    bits === 7
      ? enemies[5]
        ? "Defeat the guardian"
        : "Enter the north gate"
      : "<b>◆</b> Gather embers <b>" +
        shards.filter((g) => !g.visible).length +
        " / 3</b>";
  function dot(a, b, r, c) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(120 + a * 4.3, 120 + b * 4.3, r, 0, 7);
    ctx.fill();
  }
  dot(0, 0, 125, "#164654");
  dot(0, 0, 103, "#558252");
  rocks.forEach(([a, b]) => dot(a, b, 5, "#366449"));
  dot(0, -18, 11, "#99ffff");
  foes.forEach((g) => {
    if (g.visible) dot(g.position.x, g.position.z, 5, "#ff6165");
  });
  shards.forEach((g) => {
    if (g.visible) dot(g.position.x, g.position.z, 10, "#ffcf39");
  });
  dot(x, z, 12, "#163132");
  dot(x, z, 8, "white");
  ctx.font = "bold 20px Arial";
  ctx.fillText("N", 113, 21);
}
let nextHud = 0;
function frame(ms) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (ms - last) / 1000);
  last = ms;
  let pad = Array.from(navigator.getGamepads?.() || []).find(Boolean),
    button = (i) => pad?.buttons[i]?.pressed;
  let start = button(9);
  if (start && !previous) pause();
  previous = start;
  if (dialog.open && t) return;
  t += dt;
  let s = state;
  let axis = (i) => (Math.abs(pad?.axes[i]) > 0.18 ? pad.axes[i] : 0);
  let down = (a, b, i) => +!!(keys[a] || keys[b] || button(i));
  let dx =
      jx +
      axis(0) +
      down("KeyD", "ArrowRight", 15) -
      down("KeyA", "ArrowLeft", 14),
    dz =
      jz +
      axis(1) +
      down("KeyS", "ArrowDown", 13) -
      down("KeyW", "ArrowUp", 12),
    speed = hypot(dx, dz);
  attack -= dt;
  boost -= dt;
  cool -= dt;
  immune -= dt;
  if (
    (keys.tapdash ||
      keys.tapShiftLeft ||
      keys.tapShiftRight ||
      keys.dash ||
      keys.ShiftLeft ||
      keys.ShiftRight ||
      button(1)) &&
    cool <= 0
  ) {
    boost = 0.17;
    cool = 0.8;
  }
  if (speed > 0.05) hero.rotation.y = Math.atan2(-dx, -dz);
  let step = dt * (boost > 0 ? 18 : 5.7 * Math.min(speed, 1)),
    angle = hero.rotation.y;
  let x = s.x - step * sin(angle),
    z = s.z - step * cos(angle);
  function push(a, b, r) {
    let d = hypot(x - a, z - b);
    if (d < r && d) {
      x += (x - a) * (r / d - 1);
      z += (z - b) * (r / d - 1);
    }
  }
  rocks.forEach(([a, b]) => push(a, b, 0.89));
  push(-2, -18, 1.2);
  push(2, -18, 1.2);
  let scale = Math.max(1, hypot(x, z) / 23.5);
  s.x = x / scale;
  s.z = z / scale;
  const dist = (p) => hypot(s.x - p.x, s.z - p.z);
  shards.forEach((g, i) => {
    g.position.y = 1.86 + 0.16 * sin(3 * t + i);
    g.rotation.y = t * 1.6;
    if (!(s.bits & (1 << i)) && dist(g.position) < 1.5) {
      s.bits |= 1 << i;
      s.hp = 3;
      notify("Ember found • Health restored");
      persist();
    }
    g.visible = !(s.bits & (1 << i));
  });
  let strike =
    attack <= 0 &&
    (keys.taphit || keys.tapSpace || keys.Space || keys.hit || button(0));
  keys.taphit =
    keys.tapSpace =
    keys.tapdash =
    keys.tapShiftLeft =
    keys.tapShiftRight =
      false;
  if (strike) attack = 0.38;
  sword.rotation.y = attack > 0 ? attack * 16 - 3 : -0.2;
  sword.rotation.x = attack > 0 ? 0 : 0.85;
  foes.forEach((g, i) => {
    let p = g.position,
      d = dist(p);
    g.visible = !!s.enemies[i];
    if (!g.visible) return;
    p.y = 0.26 * Math.abs(sin(t * 4 + i));
    g.rotation.y = Math.atan2(s.x - p.x, s.z - p.z);
    if (strike && d < 2.8) {
      g.visible = !!--s.enemies[i];
      g.translateZ(-0.85);
      if (!g.visible) persist();
    } else if (d < 6.5 && d > 1) g.translateZ(dt * (i === 5 ? 2.6 : 1.75));
    if (
      g.visible &&
      dist(p) < (i === 5 ? 1.55 : 1.08) &&
      immune <= 0 &&
      boost <= 0
    ) {
      immune = 1.4;
      if (--s.hp === 0) {
        s.hp = 3;
        s.x = 0;
        s.z = 12;
        foes.forEach((f, j) => f.position.copy(homes[j]));
        notify("Revived • Embers kept");
      }
      persist();
    }
  });
  let unlocked = s.bits === 7 && !s.enemies[5];
  portal.material.color.setHex(unlocked ? 0x65ffff : 0x364353);
  if (hypot(s.x, s.z + 18) < 1.6) {
    if (unlocked) {
      s.won = true;
      persist();
    } else if (!$("#toast").textContent)
      notify(
        "Gate sealed • " +
          (s.bits === 7 ? "Defeat the guardian" : "Find all three embers"),
      );
  }
  hero.position.set(s.x, speed ? 0.055 * Math.abs(sin(12 * t)) : 0, s.z);
  hero.visible = immune <= 0 || sin(t * 30) > -0.4;
  boots.forEach(
    (m, i) => (m.rotation.x = speed ? sin(12 * t + i * PI) * 0.65 : 0),
  );
  camera.position.set(s.x, 10, s.z + 12);
  camera.lookAt(s.x, 0, s.z - 2.25);
  if (t >= nextHud || s.won) {
    hud();
    nextHud = t + 0.1;
  }
  renderer.render(scene, camera);
  if (s.won && !dialog.open) pause();
}
requestAnimationFrame(frame);
