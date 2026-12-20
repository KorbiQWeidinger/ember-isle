import { scarf } from "./scarf.js";
import { groom } from "./groom.js";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(29, 1, 0.02, 40),
  renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
document.body.append(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.minDistance = 0.53;
controls.maxDistance = 12;
controls.maxPolarAngle = 1.56;
controls.enableDamping = true;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
function light(c, i, x, y, z) {
  const l = new T.DirectionalLight(c, i);
  l.position.set(x, y, z);
  scene.add(l);
  return l;
}
const key = light(0xffedce, 2.96, 3, 5, 2);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 });
key.shadow.normalBias = 0.002;
light(0xffefbf, 4.5, 1, 2, -4);
scene.add(new T.HemisphereLight(0xc1e8ff, 0xe9a383, 1.31));
light(0xffdfd0, 0.86, -3, 1, 1);
const ground = new T.Mesh(
  new T.PlaneGeometry(50, 50),
  new T.ShadowMaterial({ opacity: 0.48 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
function contact(x, z, w, d, opacity) {
  const m = new T.Mesh(
    new T.PlaneGeometry(w, d),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { opacity: { value: opacity } },
      vertexShader:
        "varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        "varying vec2 v;uniform float opacity; void main(){gl_FragColor=vec4(.008,.015,.006,opacity*pow(max(0.,1.-length(v-.5)*2.),2.));}",
    }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.004, z);
  scene.add(m);
}
contact(0, 0, 1.83, 4.2, 0.92);
for (let s of [-1, 1]) {
  contact(0.113 * s, 0.46 + 0.074 * s, 0.47, 0.62, 0.94);
  contact(0.127 * s, -0.645 + 0.13 * s, 0.48, 0.62, 0.95);
}

let pose = 0;
const buttons = [...document.querySelectorAll("footer button")];
function frame(i) {
  pose = i;
  buttons.forEach((b, j) => b.setAttribute("aria-pressed", j === i));
  const face = i === 1;
  controls.target.set(0, face ? 1.31 : 0.864, face ? 0.69 : -0.41);
  const radius = face ? 2.29 : 5.06;
  camera.position
    .copy(controls.target)
    .add(
      new T.Vector3(
        [-0.72, -0.41, -1][i],
        face ? 0.018 : 0.075,
        [0.65, 0.91, 0.01][i],
      )
        .normalize()
        .multiplyScalar(
          radius *
            Math.max(1, (face ? 0.71 : i === 0 ? 1.08 : 1.23) / camera.aspect),
        ),
    );
  controls.update();
}
buttons.forEach((b, i) => (b.onclick = () => frame(i)));
function resize() {
  camera.aspect = innerWidth / innerHeight;
  document.body.style.setProperty(
    "--ground",
    Math.min(100, 58 + 36 * camera.aspect) + "%",
  );
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(1.7, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  frame(pose);
}
window.onresize = resize;
resize();
new GLTFLoader().load(
  "../mara.glb",
  ({ scene: model }) => {
    const pelts = [];
    model.traverse((m) => {
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
        if (m.material.name === "Pelt") pelts.push(m);
      }
    });
    pelts.forEach(groom);
    scene.add(model);

    const head = model.getObjectByName("Look"),
      tail = model.getObjectByName("Sweep"),
      rib = model.getObjectByName("Breath");
    const clasp = new T.PointLight(0xff9a34, 0.021, 0.39);
    scene.add(clasp);
    const glints = new T.BufferGeometry();
    const motes = new Float32Array(213);
    glints.setAttribute("position", new T.BufferAttribute(motes, 3));
    const dust = new T.Points(
      glints,
      new T.ShaderMaterial({
        vertexShader: `void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(34./-p.z,2.,18.);}`,
        fragmentShader: `void main(){float v=max(0.,1.-length(gl_PointCoord-.5)*2.);gl_FragColor=vec4(.91,1.,.61,v*v*.76);}`,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    dust.frustumCulled = false;
    scene.add(dust);
    const simulate = scarf(scene, rib);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    function draw(ms = 0) {
      const t = ms * 0.001;
      head.rotation.y =
        -0.24 + 0.19 * Math.sin(t * 0.92) + 0.04 * Math.sin(t * 2.7);
      head.rotation.x = -0.06 + 0.048 * Math.sin(t * 1.76);
      head.rotation.z = 0.049 * Math.sin(t * 0.87);
      tail.rotation.y = 0.18 * Math.sin(t * 1.48);
      rib.rotation.x = 0.014 * Math.sin(t * 2.7);
      simulate(t);
      for (let j = 0; j < motes.length; j += 3) {
        motes[j] = 3 * Math.sin(j * 1.71) + 0.14 * Math.sin(t * 0.51 + j);
        motes[j + 1] = 1.31 + 1.42 * Math.cos(j + t * 0.12);
        motes[j + 2] = 2.1 * Math.sin(j * 2.7 + t * 0.18);
      }
      glints.attributes.position.needsUpdate = true;
      clasp.position.set(0, 1.04, 0.84);
      renderer.render(scene, camera);
    }
    controls.enableDamping = false;

    const motion = document.querySelector("#motion");
    let paused = reduced,
      time = 0,
      last = 0;
    function loop(ms) {
      if (last) time += Math.min(80, ms - last);
      last = ms;
      draw(time);
    }
    function update() {
      last = 0;
      motion.textContent = paused ? "Play" : "Pause";
      renderer.setAnimationLoop(paused ? null : loop);
      draw(time);
    }
    motion.onclick = () => {
      paused = !paused;
      update();
    };
    controls.addEventListener("change", () => {
      if (paused) draw(time);
    });
    window.addEventListener("resize", () => draw(time));
    update();
    document.body.dataset.ready = "true";
  },
  undefined,
  () =>
    (document.querySelector("aside").textContent =
      "Mara failed to load. Please reload the page."),
);
