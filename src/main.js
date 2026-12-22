import * as THREE from "three";
import "./shadowEdge.js";
import { createAudio } from "./audio.js";
import { createChapter } from "./chapter.js";
import { createControls } from "./controls.js";
import { createControlsScreen } from "./controls-screen.js";
import { loadElf } from "./elf.js";
import { createFight } from "./fight.js";
import { loadFox } from "./fox.js";
import { loadGolem } from "./golem.js";
import { GOLEM, START, TERRITORY } from "./layout.js";
import { createLoading } from "./loading.js";
import { createMusic } from "./music.js";
import { loadProps } from "./props.js";
import { loadScenery, SOLIDS } from "./scenery.js";
import { createSky } from "./sky.js";
import { createTerrain } from "./terrain.js";
import { createShapeshifter } from "./transform.js";
import { createWings } from "./wings.js";
import { createAir } from "./winter.js";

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
  onHit: knockPlayerDown,
  onShake: shakeCamera,
  onDefeat: () => chapter.golemBeaten(),
};
// ?golem=off leaves him out.
const [hero, fox, terrain, scenery, golem] = await Promise.all([
  loadElf(),
  loadFox(),
  createTerrain(scene),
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
const controlsScreen = createControlsScreen();
const audio = createAudio();
const music = createMusic(audio);
music.play("calm");

const chapter = createChapter({
  crown: scenery.crown,
  props,
  golem,
  wings: createWings(scene),
  onShake: shakeCamera,
  onRumble: (power, ms) => controls.rumble(power, ms),
});
let foxFound = false;
let foxCalls = false; // the first time he knocks her down, she gets up as the fox

function shakeCamera(power) {
  trauma = Math.min(1, trauma + power);
}

function knockPlayerDown(dx, dz) {
  if (airborne) shifter.current.land();
  airborne = false;
  wantsJump = 0;
  player.speed = 0;
  player.heading = Math.atan2(-dx, -dz); // she falls backwards, facing him
  thrown.set(dx, 0, dz).multiplyScalar(THROW);
  const last = fight.hurt();
  down = shifter.current.knockDown(last);
  if (last) {
    down = Infinity;
    golem.leave();
  } else if (!foxFound && shifter.form === "hero") foxCalls = true;
  safe = down + GRACE;
  slowMo = 0.09;
  controls.rumble(1, 350);
}

// Third-person camera that trails behind and can be swung around.
const cam = {
  yaw: START.heading + Math.PI, // behind her, looking up the path
  pitch: 0.16, // low enough to see roofs; drag up or down to change
  dist: 4,
  zoom: 1,
  target: new THREE.Vector3(START.x, 0.85, START.z),
  height: 0.85, // of the point it looks at, above her feet
  clear: 1, // drops below 1 while a wall is in the way
};

const player = { pos: new THREE.Vector3(START.x, 0, START.z), heading: START.heading, speed: 0 };
const PLAYER_RADIUS = 0.28;
const FOX_RADIUS = 0.4; // longer than wide, so keep the nose out of walls
// The jump: about 0.95 m high and 0.7 s long; she falls faster than she rises.
const JUMP_SPEED = 5.3;
const GRAVITY = 14.8;
const FALL = 1.25;
const JUMP_MEMORY = 0.13; // s a press just before landing still counts
let airborne = false;
let rise = 0; // m/s upwards
let wantsJump = 0;
let turnRate = 0;
// Knocked over by the golem
const THROW = 5.2; // m/s at first
const GRACE = 1.3; // s on her feet again before anything can hit her
let down = 0; // s until she is up
let safe = 0; // s until she can be hit again
const thrown = new THREE.Vector3();
let slowMo = 0; // s of near standstill at the moment of a hit
let trauma = 0; // camera shake, 0 to 1
let arrival = params.has("at") || params.has("pose") ? 1 : 0; // the first look at the world, 0 to 1
const calmView = matchMedia("(prefers-reduced-motion: reduce)");

// ?clip=sit repeats one of the current form's clips (names: tools/fox/README.md, tools/elf/README.md)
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
  player.pos.set(at[0], 0, at[1] ?? 0);
  player.heading = THREE.MathUtils.degToRad(at[2] ?? 180);
  cam.yaw = player.heading + Math.PI;
  cam.target.set(at[0], cam.height, at[1] ?? 0);
}
if (burn !== null) {
  shifter.toggle();
  player.pos.z = -burn * hero.runSpeed;
  for (let s = 0; s < burn; s += 1 / 120) {
    player.pos.z += hero.runSpeed / 120;
    shifter.update(1 / 120, player.pos, 0, hero.runSpeed, 0);
  }
}

const start = { x: player.pos.x, z: player.pos.z, heading: player.heading };
const fight = createFight({
  player,
  shifter,
  onLand(where, full) {
    shifter.burst(where, full ? 22 : 7, full ? 2.2 : 1.2);
    slowMo = Math.max(slowMo, full ? 0.07 : 0.03);
    trauma = Math.min(1, trauma + (full ? 0.35 : 0.15));
    controls.rumble(full ? 0.6 : 0.25, full ? 140 : 70);
  },
  onRestart() {
    down = 0;
    safe = GRACE;
    shifter.current.standUp();
    const back = chapter.checkpoint ?? start;
    player.pos.set(back.x, 0, back.z);
    player.heading = back.heading;
    player.speed = 0;
    cam.yaw = back.heading + Math.PI;
    cam.target.set(back.x, cam.height, back.z);
  },
});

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
const move = new THREE.Vector3();

function frame() {
  const realDt = Math.max(Math.min(clock.getDelta(), 1 / 20), 1 / 240);
  const input = controls.read(realDt);
  // The world waits while the controls screen is open.
  const waiting = controlsScreen.update(input);
  audio.hush(waiting);
  if (input.device === "pad" && (input.jump || input.transform)) audio.wake(); // counts as a key press in some browsers
  music.update();
  if (waiting) {
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
    return;
  }
  const dt = slowMo > 0 ? realDt * 0.08 : realDt;
  slowMo -= realDt;
  down -= dt;
  safe -= dt;
  if (down > 0) Object.assign(input, { x: 0, y: 0, jump: false, transform: false, attack: false });
  foxFound ||= chapter.moment === "thaw" || chapter.moment === "free" || shifter.form === "fox";
  if (foxCalls && down <= 0) {
    foxCalls = false;
    if (shifter.form === "hero") shifter.toggle();
  } else if (input.transform && foxFound && !pose && !airborne && !fight.busy) shifter.toggle();
  const isFox = shifter.form === "fox";
  const { walkSpeed, runSpeed } = shifter.current;
  cam.yaw -= input.look;
  if (input.tilt) cam.pitch = THREE.MathUtils.clamp(cam.pitch + input.tilt, -0.12, 0.9);

  // Her wounds show as frost, his as glowing cracks: there are no bars on the screen.
  shifter.chill = fight.wounds;
  const lunge = fight.update(dt, input.attack && !pose, down <= 0 && !airborne && !shifter.busy, golem);
  // Joystick is relative to where the camera looks.
  move.set(input.x, 0, input.y);
  if (lunge !== null) move.set(0, 0, 0);
  if (demoWalk && down <= 0) move.set(Math.sin(clock.elapsedTime * 0.4), 0, -Math.cos(clock.elapsedTime * 0.4)).multiplyScalar(0.7);
  const mag = Math.min(1, move.length());
  let targetSpeed = 0;
  if (mag > 0.08) {
    const fwdX = -Math.sin(cam.yaw);
    const fwdZ = -Math.cos(cam.yaw);
    const wx = fwdX * -move.z + -fwdZ * move.x;
    const wz = fwdZ * -move.z + fwdX * move.x;
    const want = Math.atan2(wx, wz);
    let diff = want - player.heading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const step = diff * Math.min(1, dt * 10);
    player.heading += step;
    turnRate = step / dt;
    targetSpeed = mag > 0.85 || input.run ? runSpeed * mag : walkSpeed * Math.min(1, mag / 0.85);
  } else {
    turnRate *= 0.8;
  }
  if (lunge !== null) targetSpeed = lunge;
  player.speed += (targetSpeed - player.speed) * Math.min(1, dt * (lunge === null ? 7 : 22));
  if (burn === null) player.speed = Math.max(player.speed, shifter.minSpeed);
  player.pos.x += Math.sin(player.heading) * player.speed * dt;
  player.pos.z += Math.cos(player.heading) * player.speed * dt;

  if (down > 0) {
    player.pos.addScaledVector(thrown, dt);
    thrown.multiplyScalar(Math.exp(-dt * 1.8));
    if (down < 1.4) thrown.multiplyScalar(Math.exp(-dt * 14)); // she lies still
  }

  golem?.pushOut(player.pos, isFox ? FOX_RADIUS : PLAYER_RADIUS);
  props.resolveCollisions(player.pos, isFox ? FOX_RADIUS : PLAYER_RADIUS);
  terrain.keepInside(player.pos, isFox ? FOX_RADIUS : PLAYER_RADIUS);
  const ground = props.floorHeight(player.pos.x, player.pos.z);
  // Only a form that has a jump() can jump; the change of form is a leap of its own.
  const jumper = shifter.current;
  wantsJump = input.jump && !pose ? JUMP_MEMORY : wantsJump - dt;
  if (wantsJump > 0 && !airborne && !shifter.busy && !fight.busy && jumper.jump) {
    wantsJump = 0;
    airborne = true;
    rise = JUMP_SPEED;
    jumper.jump();
  }
  if (airborne) {
    const g = GRAVITY * (rise < 0 ? FALL : 1);
    player.pos.y += rise * dt - 0.5 * g * dt * dt;
    rise -= g * dt;
    if (rise < 0 && player.pos.y <= ground) {
      airborne = false;
      player.pos.y = ground;
      jumper.land();
    }
  } else {
    player.pos.y += (ground - player.pos.y) * Math.min(1, dt * 12);
  }
  if (!pose) chapter.update(dt, player.pos, cam.yaw + Math.PI);
  props.update(dt, clock.elapsedTime);
  // Nothing can touch her in the burning leap between her forms.
  golem?.update(dt, player.pos, player.pos.y, safe <= 0 && !shifter.busy, down <= 0);
  music.play(chapter.music);

  if (showClip) shifter.current.show(showClip);
  if (burn === null) shifter.update(dt, player.pos, player.heading, pose ? 0 : player.speed, turnRate, ground);

  // Camera follows smoothly; slowly drifts behind her while she walks.
  if (player.speed > 0.3 && !input.looking && !pose) {
    let behind = player.heading + Math.PI - cam.yaw;
    behind = Math.atan2(Math.sin(behind), Math.cos(behind));
    cam.yaw += behind * Math.min(1, dt * 0.6) * Math.min(1, player.speed / hero.walkSpeed);
  }
  // The fox is lower and closer to the ground.
  if (!pose) {
    // With the golem after her it steps back, because he is twice her height.
    const wide = golem?.engaged || golem?.falling ? 1 : 0;
    cam.height += ((isFox ? 0.55 : 0.85) + wide * (isFox ? 0.45 : 0.3) - cam.height) * Math.min(1, dt * 2);
    cam.zoom += ((isFox ? 0.8 : 1) + wide * (isFox ? 0.6 : 0.4) - cam.zoom) * Math.min(1, dt * 2);
  }
  // At the start it comes down to her from above the garden.
  arrival = Math.min(1, arrival + realDt / 5.5);
  const far = 1 - THREE.MathUtils.smootherstep(arrival, 0, 1);
  const pitch = cam.pitch + 0.2 * far;
  const dist = cam.dist * cam.zoom * (1 + 1.3 * far);
  cam.target.x += (player.pos.x - cam.target.x) * Math.min(1, dt * 6);
  cam.target.z += (player.pos.z - cam.target.z) * Math.min(1, dt * 6);
  // It follows a jump only part of the way, so you can see how high she is.
  const camFloor = airborne ? ground + (player.pos.y - ground) * 0.4 : player.pos.y;
  cam.target.y += (camFloor + cam.height - cam.target.y) * Math.min(1, dt * 6);
  camera.position.set(
    cam.target.x + Math.sin(cam.yaw) * Math.cos(pitch) * dist,
    cam.target.y + Math.sin(pitch) * dist,
    cam.target.z + Math.cos(cam.yaw) * Math.cos(pitch) * dist,
  );
  // Come closer at once when a wall gets between, ease back out afterwards.
  const clear = Math.max(Math.min(props.clearView(cam.target, camera.position), golem?.clearView(cam.target, camera.position) ?? 1, terrain.clearView(cam.target, camera.position)), 0.25);
  cam.clear = clear < cam.clear ? clear : cam.clear + (clear - cam.clear) * Math.min(1, dt * 3);
  if (cam.clear < 0.999) camera.position.lerpVectors(cam.target, camera.position, cam.clear);
  camera.lookAt(cam.target);
  camera.rotateX(chapter.lookUp);
  if (trauma > 0) {
    const s = trauma * trauma * (calmView.matches ? 0 : 1);
    const t = clock.elapsedTime;
    camera.position.x += s * 0.16 * Math.sin(t * 61);
    camera.position.y += s * 0.2 * Math.sin(t * 73 + 1);
    camera.rotation.z += s * 0.025 * Math.sin(t * 53 + 2);
    trauma = Math.max(0, trauma - realDt * 1.5);
  }

  drawWorld(realDt);
  requestAnimationFrame(frame);
}

function drawWorld(dt) {
  const chill = chapter.chill;
  lightWorld(camera, player.pos, chill);
  moveAir(dt, clock.elapsedTime, camera, chill);
  terrain.update(clock.elapsedTime, camera);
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
});
