import * as T from "three";
import { woman, fox, atlases } from "./models.js";
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(34, 1, 0.05, 60),
  renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
const canvas = renderer.domElement,
  button = document.querySelector("button");
button.disabled = true;
button.textContent = "Loading…";
const maps = await atlases().catch((error) => {
  button.textContent = "Retry loading";
  button.disabled = false;
  button.onclick = () => location.reload();
  throw error;
});
button.disabled = false;
button.textContent = "◇　Become the fox";
document.body.append(canvas);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(1.7, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
}
window.onresize = resize;
resize();
const world = new T.Group(),
  human = new T.Group(),
  animal = new T.Group();
scene.add(world);
world.add(human, animal);
const breathe = woman(human, maps[0]),
  listen = fox(animal, maps[1], maps[2]);
human.rotation.y = 0;
animal.rotation.y = -1.29;
scene.add(new T.HemisphereLight(0xfffaff, 0xfff0e2, 2.34));
function sun(color, power, x, y, z) {
  const light = new T.DirectionalLight(color, power);
  light.position.set(x, y, z);
  scene.add(light);
  return light;
}
const key = sun(0xffefdf, 1.31, 4, 6, 5);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.normalBias = 0.012;
sun(0xffd9b3, 1.54, 1, 3, -4);
sun(0xffeee0, 0.66, -4, 2, -1);
const fire = new T.PointLight(0xff8726, 0, 4);
scene.add(fire);
const core = new T.Mesh(
  new T.OctahedronGeometry(1),
  new T.MeshBasicMaterial({ color: 0xffe6a1 }),
);
scene.add(core);
const floor = new T.Mesh(
  new T.PlaneGeometry(45, 45),
  new T.ShadowMaterial({ opacity: 0.17 }),
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);
let start = null,
  target = Number(new URLSearchParams(location.search).get("form") === "fox"),
  rotation = 0,
  down = null;
function shift() {
  if (start !== null) return;
  target = 1 - target;
  start = performance.now();
  button.disabled = true;
}
canvas.onpointerdown = (e) => {
  down = { x: e.clientX, y: e.clientY, a: rotation };
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = (e) => {
  if (down) rotation = down.a + (e.clientX - down.x) * 0.012;
};
canvas.onpointerup = (e) => {
  if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) shift();
  down = null;
};
canvas.onpointercancel = () => (down = null);
button.onclick = shift;
onkeydown = (e) => {
  if (e.code === "Space") {
    e.preventDefault();
    if (!e.repeat) shift();
  }
};
if (target) button.textContent = "◇　Become human";
let prev = false;
const count = 1050,
  coords = new Float32Array(count * 3),
  geometry = new T.BufferGeometry();
geometry.setAttribute("position", new T.BufferAttribute(coords, 3));
const sparks = new T.Points(
  geometry,
  new T.ShaderMaterial({
    uniforms: { flash: { value: 0 }, pixel: { value: 1 } },
    vertexShader: `uniform float flash,pixel; varying float intensity;void main(){
 vec4 v=modelViewMatrix*vec4(position,1.);
 intensity=position.y>0.?1.:0.;
 gl_PointSize=pixel*(.008+flash*.024)/max(1.,-v.z);
 gl_Position=projectionMatrix*v;}`,
    fragmentShader: `varying float intensity;void main(){float a=max(0.,1.-2.*length(gl_PointCoord-.5));gl_FragColor=vec4(1.,.51+.42*a,.19,a*a*intensity);}`,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  }),
);
sparks.frustumCulled = false;
scene.add(sparks);
const seeds = Array.from({ length: count }, () => [
  Math.random() * 6.283,
  Math.random(),
  Math.random(),
]);
renderer.setAnimationLoop((ms) => {
  let t = ms * 0.001,
    pad = navigator.getGamepads?.()?.[0],
    pressed = pad?.buttons[0]?.pressed;
  if (pressed && !prev) shift();
  prev = pressed;
  const u = start === null ? 1 : Math.max(0, Math.min(1, (ms - start) / 1350));
  const smooth = (x) => x * x * (3 - 2 * x);
  const amount = target ? smooth(u) : 1 - smooth(u),
    burst = Math.sin(u * Math.PI) ** 3;
  if (start !== null && u === 1) {
    start = null;
    button.disabled = false;
    button.textContent = target ? "◇　Become human" : "◇　Become the fox";
  }
  world.rotation.y = rotation + smooth(Math.min(1, u * 1.48)) * Math.PI * 2;
  human.visible = amount < 0.5;
  animal.visible = !human.visible;
  human.scale.setScalar(1 - 0.99 * smooth(Math.min(1, amount * 2) ** 3));
  animal.scale.setScalar(1 - 0.99 * smooth(Math.min(1, (1 - amount) * 2) ** 3));
  human.position.y = (1 - human.scale.x) * 1.15;
  animal.position.y = (1 - animal.scale.x) * 1.15;
  core.position.y = 1.15;
  core.rotation.y = t * 5;
  core.scale.setScalar(0.23 * burst);
  breathe(t);
  const leap =
    amount > 0.5 ? Math.sin(Math.PI * Math.pow((amount - 0.5) * 2, 2)) : 0;
  animal.position.y += leap * 0.49;
  listen(t, leap);
  const y = 1.54 - 0.62 * amount;
  camera.position.set(
    0,
    y + 0.24,
    (7.95 - 2.95 * amount) *
      Math.max(1, (0.54 + 0.54 * amount) / camera.aspect),
  );
  camera.lookAt(0, y, 0);
  fire.position.set(0, y, 0.54);
  fire.intensity = burst * 4;
  for (let i = 0; i < count; i++) {
    const [a, b, c] = seeds[i],
      ambient = i < 130;
    const theta = ambient
      ? a + t * 0.18
      : a * 0.19 + u * 13 + b * 14 + (i % 2) * Math.PI;
    const radius = ambient ? 1.4 + c * 1.6 : (0.58 + c * 0.38) * burst;
    coords[3 * i] = Math.sin(theta) * radius;
    coords[3 * i + 1] = ambient
      ? (b * 4 + t * 0.12) % 4
      : burst < 0.002
        ? -1
        : y + (b - 0.5) * burst * 2.7 + 0.15 * Math.sin(theta);
    coords[3 * i + 2] = Math.cos(theta) * radius - (ambient ? 1.65 : 0);
  }
  geometry.attributes.position.needsUpdate = true;
  sparks.material.uniforms.flash.value = burst;
  sparks.material.uniforms.pixel.value = canvas.height * 1.75;
  renderer.render(scene, camera);
});
