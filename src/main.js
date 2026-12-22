import * as THREE from "three";
import "./shadowEdge.js";
import { createAudio } from "./audio.js";
import { createChapter } from "./chapter.js";
import { createControls } from "./controls.js";
import { createDuel } from "./duel.js";
import { loadElf } from "./elf.js";
import { HEALTH } from "./fight.js";
import { createFollowCamera } from "./followCamera.js";
import { loadFox } from "./fox.js";
import { loadGolem } from "./golem.js";
import { GOLEM, START, TERRITORY } from "./layout.js";
import { createLoading } from "./loading.js";
import { createMenu } from "./menu/menu.js";
import { createMusic } from "./music.js";
import { leaveAt } from "./place.js";
import { createPlayer } from "./player.js";
import { loadProps } from "./props.js";
import { ITEMS, loadScenery, SOLIDS } from "./scenery.js";
import { blow } from "./trees.js";
import { createSky } from "./sky.js";
import { createTerrain } from "./terrain.js";
import { createShapeshifter } from "./transform.js";
import { createWings } from "./wings.js";
import { createAir } from "./winter.js";
import { createFootprints } from "./footprints.js";

const params = new URLSearchParams(location.search);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.15, 200);

const lightWorld = createSky(scene);
const moveAir = createAir(scene);
const prints = createFootprints(scene);

// Everything the first chapter needs is here before the game starts, behind the loading screen.
const loading = createLoading();
await loading.fetch();
const props = loadProps(scene, SOLIDS);
const golemOptions = {
  props,
  home: GOLEM,
  territory: TERRITORY,
  asleep: true,
  returns: false,
  kneels: true,
  onHit: (dx, dz) => duel.knockDown(dx, dz),
  onShake: (power) => duel.shake(power),
  onDefeat: () => chapter.golemBeaten(),
};
// ?golem=off leaves him out.
const [hero, fox, terrain, scenery, golem] = await Promise.all([
  loadElf(),
  loadFox(),
  createTerrain(scene, ITEMS),
  loadScenery(scene),
  params.get("golem") === "off" || params.has("pose")
    ? null
    : loadGolem(scene, golemOptions).catch((err) => console.error("Could not load the golem", err)),
  props.ready,
]);
loading.step(0.4);
const shifter = createShapeshifter(scene, hero, fox);
// She starts as the elf; ?form=fox starts in the other form.
if (params.get("form") === "fox") shifter.settle("fox");
const controls = createControls(renderer.domElement);
const menu = createMenu(renderer, {
  looks: () => ({ form: shifter.form, root: shifter.current.root }),
  // Nothing tires her yet, so her stamina is always full.
  state: () => ({ health: duel.fight.health, full: HEALTH, stamina: 1 }),
  picture: { scene, camera, hide: () => [shifter.current.root] },
  onLeave: keepPlace,
});
const audio = createAudio();
const music = createMusic(audio);
music.play("calm");

const chapter = createChapter({
  crown: scenery.crown,
  props,
  golem,
  wings: createWings(scene),
  onShake: (power) => duel.shake(power),
  onRumble: (power, ms) => controls.rumble(power, ms),
});
let foxFound = false;
let foxCalls = false; // the first time he knocks her down, she gets up as the fox

const cam = createFollowCamera(camera, START);
const player = createPlayer(shifter, START);
let arrival = params.has("at") || params.has("pose") ? 1 : 0; // the first look at the world, 0 to 1

// ?clip=sit repeats one of the current form's clips (names: tools/fox/README.md, tools/hero/rig/clips.py)
const showClip = params.get("clip");
// ?burn=0.45 freezes the switch at that second (starts from ?form)
const burn = params.has("burn") ? Number(params.get("burn")) : null;
// Debug views for checking the model: ?pose=front|side|back|three
const pose = params.get("pose");
if (pose) {
  cam.yaw = { front: 0, side: Math.PI / 2, back: Math.PI, three: 0.6 }[pose] ?? 0;
  cam.pitch = 0.08;
  cam.dist = 2.6;
  cam.target.y = cam.height = burn !== null ? 1 : shifter.form === "fox" ? 0.45 : 0.75;
}
const demoWalk = params.has("walk");
// ?moment=fight starts the story further on (names: src/chapter.js)
if (params.has("moment")) chapter.jump(params.get("moment"));
// Start somewhere else: ?at=x,z,facing (degrees, 180 = into the scene)
const at = params.get("at")?.split(",").map(Number);
if (at) {
  const place = { x: at[0], z: at[1] ?? 0, heading: THREE.MathUtils.degToRad(at[2] ?? 180) };
  player.place(place);
  cam.place(place);
}
if (burn !== null) {
  shifter.toggle();
  player.pos.z = -burn * hero.runSpeed;
  for (let s = 0; s < burn; s += 1 / 120) {
    player.pos.z += hero.runSpeed / 120;
    shifter.update(1 / 120, player.pos, 0, hero.runSpeed, 0);
  }
}

// The story book and the browser's back button lead back to where she stands now, as an address with the parameters above.
function keepPlace() {
  const here = duel.down || ["frost", "fight"].includes(chapter.moment) ? (chapter.checkpoint ?? start) : { x: player.pos.x, z: player.pos.z, heading: player.heading };
  const degrees = THREE.MathUtils.radToDeg(here.heading);
  const kept = new URLSearchParams({ moment: chapter.moment, at: [here.x, here.z, degrees].map((n) => +n.toFixed(2)).join() });
  if (shifter.form === "fox") kept.set("form", "fox");
  if (params.has("golem")) kept.set("golem", params.get("golem"));
  const address = `/?${decodeURIComponent(kept)}`;
  history.replaceState(null, "", address);
  leaveAt(address);
}

const start = { x: player.pos.x, z: player.pos.z, heading: player.heading };
const duel = createDuel({
  player,
  shifter,
  cam,
  controls,
  restartAt: () => chapter.checkpoint ?? start,
  onKnocked(last) {
    if (!last && !foxFound && shifter.form === "hero") foxCalls = true;
  },
});
duel.enemy = golem;

function resize() {
  camera.aspect = innerWidth / innerHeight;
  // Portrait phones need the camera a little further back.
  camera.fov = camera.aspect < 1 ? 46 : 40;
  if (!pose) cam.dist = camera.aspect < 1 ? 3.6 : 4;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener("resize", resize);
resize();

const clock = new THREE.Clock();

function frame() {
  const realDt = Math.max(Math.min(clock.getDelta(), 1 / 20), 1 / 240);
  const input = controls.read(realDt);
  // The world waits while the menu is open. It does not open in the middle of the burning leap between her forms.
  if (shifter.busy) input.menu = false;
  const waiting = menu.update(realDt, input);
  audio.hush(waiting);
  if (input.device === "pad" && (input.jump || input.transform)) audio.wake(); // counts as a key press in some browsers
  music.update();
  if (waiting) {
    requestAnimationFrame(frame);
    return;
  }
  const dt = duel.tick(realDt, input);
  foxFound ||= chapter.moment === "thaw" || chapter.moment === "free" || shifter.form === "fox";
  if (foxCalls && !duel.down) {
    foxCalls = false;
    if (shifter.form === "hero") shifter.toggle();
  } else if (input.transform && foxFound && !pose && !player.airborne && !duel.fight.busy) shifter.toggle();
  cam.turn(input);

  const lunge = duel.strike(dt, input.attack && !pose);
  if (demoWalk && !duel.down) Object.assign(input, { x: 0.7 * Math.sin(clock.elapsedTime * 0.4), y: -0.7 * Math.cos(clock.elapsedTime * 0.4) });
  player.walk(dt, input, cam.yaw, { lunge, minSpeed: burn === null ? shifter.minSpeed : -Infinity });
  duel.slide(dt);
  golem?.pushOut(player.pos, player.radius);
  props.resolveCollisions(player.pos, player.radius);
  terrain.keepInside(player.pos, player.radius);
  const ground = props.floorHeight(player.pos.x, player.pos.z);
  player.jumpOrFall(dt, input.jump && !pose, !shifter.busy && !duel.fight.busy, ground);
  if (!pose) chapter.update(dt, player.pos, cam.yaw + Math.PI);
  props.update(dt, clock.elapsedTime);
  golem?.update(dt, player.pos, player.pos.y, duel.vulnerable, !duel.down);
  music.play(chapter.music);

  if (showClip) shifter.current.show(showClip);
  if (burn === null) shifter.update(dt, player.pos, player.heading, pose ? 0 : player.speed, player.turnRate, ground);

  // With the golem after her the camera steps back, because he is twice her height.
  const wide = golem?.engaged || golem?.falling ? 1 : 0;
  if (!pose) cam.frame(dt, shifter.form, wide);
  // At the start it comes down to her from above the garden.
  arrival = Math.min(1, arrival + realDt / 5.5);
  cam.follow(dt, player, {
    ground,
    drift: !input.looking && !pose,
    far: 1 - THREE.MathUtils.smootherstep(arrival, 0, 1),
    clearView: (from, to) => Math.min(props.clearView(from, to), golem?.clearView(from, to) ?? 1, terrain.clearView(from, to)),
  });
  camera.rotateX(chapter.lookUp);
  duel.shakeCamera(camera, realDt, clock.elapsedTime);

  drawWorld(realDt);
  requestAnimationFrame(frame);
}

function drawWorld(dt) {
  const chill = chapter.chill;
  lightWorld(camera, player.pos, chill);
  moveAir(dt, clock.elapsedTime, camera, chill);
  terrain.update(clock.elapsedTime, camera);
  const fox = shifter.form > 0.5;
  prints.walk("player", player.pos, player.heading, { long: fox ? 0.13 : 0.27, wide: fox ? 0.13 : 0.2, stride: fox ? 0.3 : 0.62, airborne: player.airborne });
  if (golem) prints.walk("golem", golem.root.position, golem.root.rotation.y, { long: 0.7, wide: 0.75, stride: 1.25 });
  prints.update(clock.elapsedTime);
  blow(clock.elapsedTime);
  scenery.update(camera, player.pos);
  renderer.render(scene, camera);
}

// Shaders and textures go to the graphics card now, so nothing stutters when it first comes into view.
const textures = new Set();
scene.traverse((o) => {
  for (const mat of [o.material].flat()) for (const v of Object.values(mat ?? {})) if (v?.isTexture) textures.add(v);
});
let sent = 0;
for (const t of textures) {
  renderer.initTexture(t);
  if (++sent % 6 === 0) {
    loading.step(0.4 + (0.35 * sent) / textures.size);
    await new Promise((next) => setTimeout(next));
  }
}
const crownShown = scenery.crown.visible;
scenery.crown.visible = true;
await renderer.compileAsync(scene, camera);
scenery.crown.visible = crownShown;
loading.step(0.9);
clock.getDelta();
requestAnimationFrame((now) => {
  frame(now);
  loading.finish();
  menu.load();
});
