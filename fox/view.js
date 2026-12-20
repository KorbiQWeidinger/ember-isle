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
controls.maxPolarAngle = 1.61;
controls.enableDamping = true;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
function light(c, i, x, y, z) {
  const l = new T.DirectionalLight(c, i);
  l.position.set(x, y, z);
  scene.add(l);
  return l;
}
const key = light(0xffedcd, 2.25, 3, 5, 3);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 });
key.shadow.normalBias = 0.002;
light(0xffcf91, 2.7, -2, 3, -4);
scene.add(new T.HemisphereLight(0xfffaff, 0xd7b5b4, 1.35));
const ground = new T.Mesh(
  new T.PlaneGeometry(50, 50),
  new T.ShadowMaterial({ opacity: 0.17 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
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
        face ? 0.045 : 0.107,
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
        if (m.material.name === "Madder" || m.material.name === "Linen") {
          m.material.onBeforeCompile = (shader) => {
            shader.vertexShader =
              "varying vec3 weave;\n" +
              shader.vertexShader.replace(
                "#include <begin_vertex>",
                "#include <begin_vertex>\n weave=position;",
              );
            shader.fragmentShader =
              "varying vec3 weave;\n" +
              shader.fragmentShader.replace(
                "#include <color_fragment>",
                `#include <color_fragment>
 float fiber=sin(weave.x*491.+weave.z*508.)*sin(weave.y*401.+weave.x*211.);
 float dye=sin(weave.y*124.+sin(weave.z*72.))*sin(weave.z*102.);
 diffuseColor.rgb*=1.+fiber*.26+dye*.145;
 `,
              );
          };
        }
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
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    function draw(ms = 0) {
      const t = ms * 0.001;
      head.rotation.y =
        -0.24 + 0.19 * Math.sin(t * 0.92) + 0.04 * Math.sin(t * 2.7);
      head.rotation.x = -0.06 + 0.048 * Math.sin(t * 1.76);
      head.rotation.z = 0.049 * Math.sin(t * 0.87);
      tail.rotation.y = 0.18 * Math.sin(t * 1.48);
      rib.rotation.x = 0.014 * Math.sin(t * 2.7);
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
    controls.addEventListener("change", () => draw(time));
    window.addEventListener("resize", () => draw(time));
    update();
    document.body.dataset.ready = "true";
  },
  undefined,
  () =>
    (document.querySelector("aside").textContent =
      "Mara failed to load. Please reload the page."),
);
