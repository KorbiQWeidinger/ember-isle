// Choosing with a thumb: she is touched, time slows, and the four things she carries float around her. The thumb slides
// towards one and lets go. Without a slide they stay until one of them is touched. There is no button for it on the screen.
import * as THREE from "three";
import { showFlame, showItem } from "./show.js";

const { damp, clamp } = THREE.MathUtils;
const WAY = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // up, right, down, left; y upwards
const SLIDE = 26; // px until a direction counts
export const SLOW = 0.12; // how fast the world goes on meanwhile

/** ready(id): are the pictures of this thing there? Drawn over the world, in units of the picture's smaller side, so that a thumb finds everything on every screen. */
export function createRing({ belt, models, ready }) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
  const key = new THREE.DirectionalLight(0xfff0dc, 3.2);
  key.position.set(-2, 3, 4);
  const cold = new THREE.DirectionalLight(0x9fc4ff, 1.6);
  cold.position.set(3, 1, -1);
  scene.add(key, cold, new THREE.HemisphereLight(0xcfd6ff, 0x4a3a44, 1.5));

  // The evening closes in around her
  const shade = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: { hole: { value: new THREE.Vector2() }, wide: { value: 1 }, dark: { value: 0 } },
      vertexShader: "varying vec2 at; void main() { at = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: `varying vec2 at; uniform vec2 hole; uniform float wide, dark;
        void main() {
          vec2 d = (at - hole) * vec2(max(wide, 1.0), max(1.0 / wide, 1.0));
          gl_FragColor = vec4(0.012, 0.014, 0.035, dark * mix(0.12, 0.8, smoothstep(0.15, 1.15, length(d))));
        }`,
    }),
  );
  shade.renderOrder = -1;
  shade.frustumCulled = false;
  scene.add(shade);

  const flame = showFlame(models);
  scene.add(flame);
  let things = [];
  let open = false;
  let shown = 0;
  let chosen = -1;
  let thumb = null;
  let refused = 0;
  let time = 0;
  const centre = new THREE.Vector2(); // px
  const shift = new THREE.Vector2(); // px the picture moves, so that she stands between them
  const small = () => Math.min(innerWidth, innerHeight);
  const tall = () => innerWidth < innerHeight;
  const radius = () => small() * (tall() ? 0.33 : 0.27); // to the sides
  const reach = () => radius() * (tall() ? 1.45 : 1); // up and down: held upright, she fills more of the picture

  function build() {
    for (const { root } of things) scene.remove(root);
    things = belt.slots.map((id) => {
      const root = id ? showItem(id, models, !belt.strength(id)) : new THREE.Group();
      scene.add(root);
      return { id, root, big: 1 };
    });
  }
  let old = true;
  belt.watch(() => (old = true));

  /** Which one lies in this direction from her, or -1. */
  function towards(dx, dy, least) {
    if (Math.hypot(dx, dy) < least) return -1;
    return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy < 0 ? 0 : 2;
  }
  function close(take) {
    open = false;
    const slot = chosen;
    if (!take || slot < 0) return null;
    if (belt.take(slot)) return belt.hand;
    refused = 1;
    return null;
  }

  return {
    scene,
    camera,
    get open() {
      return open;
    },
    get visible() {
      return shown > 0.01;
    },
    /** her: { x, y } in px, the middle of her body. */
    begin(her, x, y) {
      if (old) build();
      old = false;
      const [side, high] = [radius(), reach()].map((r) => r * 1.06 + small() * 0.13);
      centre.set(clamp(her.x, side, innerWidth - side), clamp(her.y, high, innerHeight - high));
      shift.set(her.x - centre.x, her.y - centre.y);
      open = true;
      chosen = -1;
      thumb = { x, y, slid: false };
    },
    /** A second touch, while they float: on one of them, or beside them. */
    touch(x, y) {
      thumb = { x, y, slid: true };
      chosen = towards(x - centre.x, y - centre.y, radius() * 0.45);
    },
    move(x, y) {
      if (!thumb) return;
      const way = towards(x - thumb.x, y - thumb.y, SLIDE);
      if (way >= 0) {
        chosen = way;
        thumb.slid = true;
      }
    },
    /** Returns the id she takes into her hands, or null. */
    release() {
      if (!open || !thumb) return null;
      const { slid } = thumb;
      thumb = null;
      return slid ? close(true) : null;
    },
    cancel: () => close(false),
    /** Moves the picture of the world so far that there is room on every side of her. */
    frame(eye) {
      if (shown > 0.01) eye.setViewOffset(innerWidth, innerHeight, shift.x * shown, shift.y * shown, innerWidth, innerHeight);
      else if (eye.view) eye.clearViewOffset();
    },
    update(dt) {
      time += dt;
      shown = damp(shown, open ? 1 : 0, open ? 14 : 18, dt);
      refused = Math.max(0, refused - dt * 3);
      const [w, h] = [innerWidth, innerHeight];
      Object.assign(camera, { left: 0, right: w / small(), top: 0, bottom: -h / small() });
      camera.updateProjectionMatrix();
      shade.material.uniforms.hole.value.set((centre.x / w) * 2 - 1, 1 - (centre.y / h) * 2);
      shade.material.uniforms.wide.value = w / h;
      shade.material.uniforms.dark.value = shown;
      const [cx, cy] = [centre.x / small(), -centre.y / small()];
      flame.visible = false;
      things.forEach((thing, i) => {
        const on = i === chosen;
        const { frozen } = thing.root.userData;
        thing.root.visible = frozen || !thing.id || ready(thing.id);
        thing.big = damp(thing.big, on ? 1.3 : 1, 16, dt);
        const [x, y] = WAY[i];
        const far = ((x ? radius() : reach()) / small()) * (0.45 + 0.55 * shown) * (on ? 1.06 : 1);
        const shake = on && frozen ? Math.sin(time * 60) * 0.004 * (0.3 + refused) : 0;
        thing.root.position.set(cx + x * far + shake, cy + y * far + Math.sin(time * 1.7 + i * 1.6) * 0.006, 1);
        thing.root.rotation.y = on ? Math.sin(time * 2.2) * 0.35 : Math.sin(time * 0.8 + i) * 0.16;
        thing.root.scale.setScalar(Math.max(0.001, 0.19 * thing.big * shown));
        if (on && !frozen) {
          flame.visible = true;
          flame.position.set(thing.root.position.x, thing.root.position.y - 0.13, -1);
          flame.scale.setScalar(0.34 * shown * (1 + 0.05 * Math.sin(time * 13)));
        }
      });
    },
  };
}
