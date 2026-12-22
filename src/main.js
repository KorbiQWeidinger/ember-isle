import * as THREE from "three";
import { createControls } from "./controls.js";
import { loadElf } from "./elf.js";
import { loadFox } from "./fox.js";
import { createHud } from "./hud.js";
import { loadProps } from "./props.js";
import { createShapeshifter } from "./transform.js";

const params = new URLSearchParams(location.search);
const BG = 0xbab2a7;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(BG);
scene.fog = new THREE.Fog(BG, 14, 42);

const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 100);

// Soft studio light like the character sheet: warm key, cool sky fill.
scene.add(new THREE.HemisphereLight(0xf3ebe0, 0x7d7368, 1.6));
const key = new THREE.DirectionalLight(0xfff1dc, 2.4);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = key.shadow.camera.bottom = -7;
key.shadow.camera.right = key.shadow.camera.top = 7; // wide enough for the shadows of props nearby
key.shadow.camera.near = 1;
key.shadow.camera.far = 20;
key.shadow.bias = -0.0005;
key.shadow.normalBias = 0.02;
key.shadow.radius = 4;
scene.add(key, key.target);
const rim = new THREE.DirectionalLight(0xd8e2ff, 0.8);
scene.add(rim);

// The void: an endless floor in the background colour with faint specks,
// so you can see her moving even though nothing else is there.
function floorTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#c3bbb0";
  g.fillRect(0, 0, 256, 256);
  let s = 3;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 260; i++) {
    const v = rnd() < 0.5 ? 150 : 215;
    g.fillStyle = `rgba(${v},${v - 8},${v - 18},${0.18 + rnd() * 0.25})`;
    g.beginPath();
    g.arc(rnd() * 256, rnd() * 256, 0.8 + rnd() * 2.4, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(60, 60);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(240, 240),
  new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 1 }),
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const [hero, fox] = await Promise.all([loadElf(), loadFox()]);
const shifter = createShapeshifter(scene, hero, fox);
// She starts as the elf; ?form=fox starts in the other form.
if (params.get("form") === "fox") shifter.settle("fox");
await renderer.compileAsync(scene, camera); // no hitch at the first switch

const props = loadProps(scene);

const hud = createHud();
const controls = createControls(renderer.domElement, hud.touch);

// Third-person camera that trails behind and can be swung around.
const cam = {
  yaw: 0, // start looking at her face
  pitch: 0.16, // low enough to see roofs; drag up or down to change
  dist: 4,
  zoom: 1,
  target: new THREE.Vector3(0, 0.85, 0),
  height: 0.85, // of the point it looks at, above her feet
  clear: 1, // drops below 1 while a wall is in the way
};

const player = { pos: new THREE.Vector3(), heading: 0, speed: 0 };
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

// ?clip=sit repeats one of the current form's clips (names: tools/fox/README.md, tools/elf/README.md)
const showClip = params.get("clip");
// ?burn=0.45 freezes the switch at that second (starts from ?form)
const burn = params.has("burn") ? Number(params.get("burn")) : null;
// Debug views for checking the model: ?pose=front|side|back|three
const pose = params.get("pose");
if (pose) {
  document.getElementById("hud").hidden = true;
  cam.yaw = { front: 0, side: Math.PI / 2, back: Math.PI, three: 0.6 }[pose] ?? 0;
  cam.pitch = 0.08;
  cam.dist = 2.6;
  cam.target.y = cam.height = burn !== null ? 1 : shifter.form === "fox" ? 0.45 : 0.75;
}
const demoWalk = params.has("walk");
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
  const dt = Math.max(Math.min(clock.getDelta(), 1 / 20), 1 / 240);
  const input = controls.read(dt);
  // The world waits while the controls screen is open.
  if (hud.update(input, shifter.form, Boolean(shifter.current.jump))) {
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
    return;
  }
  if (input.transform && !pose && !airborne) shifter.toggle();
  const isFox = shifter.form === "fox";
  const { walkSpeed, runSpeed } = shifter.current;
  cam.yaw -= input.look;
  if (input.tilt) cam.pitch = THREE.MathUtils.clamp(cam.pitch + input.tilt, -0.12, 0.9);

  // Joystick is relative to where the camera looks.
  move.set(input.x, 0, input.y);
  if (demoWalk) move.set(Math.sin(clock.elapsedTime * 0.4), 0, -Math.cos(clock.elapsedTime * 0.4)).multiplyScalar(0.7);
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
  player.speed += (targetSpeed - player.speed) * Math.min(1, dt * 7);
  if (burn === null) player.speed = Math.max(player.speed, shifter.minSpeed);
  player.pos.x += Math.sin(player.heading) * player.speed * dt;
  player.pos.z += Math.cos(player.heading) * player.speed * dt;

  props.resolveCollisions(player.pos, isFox ? FOX_RADIUS : PLAYER_RADIUS);
  const ground = props.floorHeight(player.pos.x, player.pos.z);
  // Only a form that has a jump() can jump; the change of form is a leap of its own.
  const jumper = shifter.current;
  wantsJump = input.jump && !pose ? JUMP_MEMORY : wantsJump - dt;
  if (wantsJump > 0 && !airborne && !shifter.busy && jumper.jump) {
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
  props.update(dt, clock.elapsedTime);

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
    cam.height += ((isFox ? 0.55 : 0.85) - cam.height) * Math.min(1, dt * 3);
    cam.zoom += ((isFox ? 0.8 : 1) - cam.zoom) * Math.min(1, dt * 3);
  }
  const dist = cam.dist * cam.zoom;
  cam.target.x += (player.pos.x - cam.target.x) * Math.min(1, dt * 6);
  cam.target.z += (player.pos.z - cam.target.z) * Math.min(1, dt * 6);
  // It follows a jump only part of the way, so you can see how high she is.
  const camFloor = airborne ? ground + (player.pos.y - ground) * 0.4 : player.pos.y;
  cam.target.y += (camFloor + cam.height - cam.target.y) * Math.min(1, dt * 6);
  camera.position.set(
    cam.target.x + Math.sin(cam.yaw) * Math.cos(cam.pitch) * dist,
    cam.target.y + Math.sin(cam.pitch) * dist,
    cam.target.z + Math.cos(cam.yaw) * Math.cos(cam.pitch) * dist,
  );
  // Come closer at once when a wall gets between, ease back out afterwards.
  const clear = Math.max(props.clearView(cam.target, camera.position), 0.25);
  cam.clear = clear < cam.clear ? clear : cam.clear + (clear - cam.clear) * Math.min(1, dt * 3);
  if (cam.clear < 0.999) camera.position.lerpVectors(cam.target, camera.position, cam.clear);
  camera.lookAt(cam.target);

  // Keep the shadow-casting light centred on her.
  key.position.set(player.pos.x + 5, 10, player.pos.z + 6);
  key.target.position.copy(player.pos);
  rim.position.set(player.pos.x - 3, 3, player.pos.z - 4);

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

