// Choosing with a thumb: she is touched, time slows, and the four things she carries float around her. The thumb slides
// towards one and lets go. Without a slide they stay until one of them is touched. There is no button for it on the screen.
import { CreatePlane, Material, Vector2 } from "../core/babylon.js";
import { lightUp, onLayer, RING } from "../core/layers.js";
import { clamp, near } from "../core/numbers.js";
import { shade, surface, uniform } from "../core/shade.js";
import { holder, show } from "../core/space.js";
import { showFlame, showItem } from "./show.js";

const WAY = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // up, right, down, left; y upwards
const SLIDE = 26; // px until a direction counts
const AHEAD = 1; // m in front of the camera, where they float
export const SLOW = 0.12; // how fast the world goes on meanwhile

/** ready(id): are the pictures of this thing there? They hang in front of the camera, over the world, in units of the picture's smaller side, so that a thumb finds everything on every screen. */
export function createRing({ scene, camera, belt, models, ready }) {
  const board = holder("ring", scene);
  board.parent = camera;
  board.position.z = -AHEAD;
  /** One more thing of it. */
  const add = (root) => {
    root.parent = board;
    onLayer(root, RING);
    for (const mesh of root.getChildMeshes(false)) mesh.renderingGroupId = 1;
    return root;
  };
  for (const light of lightUp(scene, RING, [[0xfff0dc, 3.2, [-2, 3, 4]], [0x9fc4ff, 1.6, [3, 1, -1]]], [0xcfd6ff, 0x4a3a44, 1.5])) light.parent = camera;

  // The evening closes in around her
  const [hole, wide, dark] = [uniform(new Vector2(), "vec2"), uniform(1), uniform(0)];
  const night = CreatePlane("night", { size: 1 }, scene);
  Object.assign(night, { parent: camera, layerMask: RING, renderingGroupId: 1, alwaysSelectAsActiveMesh: true });
  night.position.z = -1.6 * AHEAD;
  night.material = shade(surface("night", scene, { unlit: true, backFaceCulling: false, transparencyMode: Material.MATERIAL_ALPHABLEND, fogEnabled: false, disableDepthWrite: true }), "night", {
    uniforms: { hole, wide, dark },
    vertex: { pars: "varying vec2 onScreen;", end: "onScreen = position.xy * 2.0;" },
    fragment: {
      pars: "varying vec2 onScreen;",
      alpha: /* glsl */ `{
        vec2 d = (onScreen - hole) * vec2(max(wide, 1.0), max(1.0 / wide, 1.0));
        surfaceAlbedo = vec3(0.012, 0.014, 0.035);
        alpha = dark * mix(0.12, 0.8, smoothstep(0.15, 1.15, length(d)));
      }`,
    },
  });

  const flame = add(showFlame(models));
  let things = [];
  let open = false;
  let shown = 0;
  let chosen = -1;
  let thumb = null;
  let refused = 0;
  let time = 0;
  const centre = new Vector2(); // px
  const shift = new Vector2(); // px the picture moves, so that she stands between them
  const small = () => Math.min(innerWidth, innerHeight);
  const tall = () => innerWidth < innerHeight;
  const radius = () => small() * (tall() ? 0.33 : 0.27); // to the sides
  const reach = () => radius() * (tall() ? 1.45 : 1); // up and down: held upright, she fills more of the picture

  function build() {
    for (const { root } of things) root.dispose();
    things = belt.slots.map((id) => {
      const { root, frozen } = id ? showItem(id, models, !belt.strength(id)) : { root: holder("nothing", scene) };
      return { id, root: add(root), frozen, big: 1 };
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
    update(dt) {
      time += dt;
      shown += ((open ? 1 : 0) - shown) * near(open ? 14 : 18, dt);
      refused = Math.max(0, refused - dt * 3);
      const there = shown > 0.01;
      show(board, there);
      show(night, there);
      camera.unfreezeProjectionMatrix();
      if (!there) return;
      const [w, h] = [innerWidth, innerHeight];
      // The picture of the world moves so far that there is room on every side of her
      const lens = camera.getProjectionMatrix(true).clone();
      const [right, down] = [(2 * shift.x * shown) / w, (2 * shift.y * shown) / h];
      lens.addAtIndex(8, right).addAtIndex(9, -down);
      camera.freezeProjectionMatrix(lens);
      // What hangs in front of the camera stays where it is on the screen
      const half = [AHEAD / lens.m[0], AHEAD / lens.m[5]]; // m from the middle to the edge
      const unit = (2 * half[1] * small()) / h;
      board.position.set((right - 1) * half[0], (1 - down) * half[1], -AHEAD);
      board.scaling.setAll(unit);
      night.position.set(right * half[0] * 1.6, -down * half[1] * 1.6, -1.6 * AHEAD);
      night.scaling.set(3.2 * half[0], 3.2 * half[1], 1);
      hole.value.set((centre.x / w) * 2 - 1, 1 - (centre.y / h) * 2);
      wide.value = w / h;
      dark.value = shown;
      const [cx, cy] = [centre.x / small(), -centre.y / small()];
      let burns = false;
      things.forEach(({ id, root, frozen }, i) => {
        const thing = things[i];
        const on = i === chosen;
        show(root, frozen || !id || ready(id));
        thing.big += ((on ? 1.3 : 1) - thing.big) * near(16, dt);
        const [x, y] = WAY[i];
        const far = ((x ? radius() : reach()) / small()) * (0.45 + 0.55 * shown) * (on ? 1.06 : 1);
        const shake = on && frozen ? Math.sin(time * 60) * 0.004 * (0.3 + refused) : 0;
        root.position.set(cx + x * far + shake, cy + y * far + Math.sin(time * 1.7 + i * 1.6) * 0.006, 0);
        root.rotation.y = on ? Math.sin(time * 2.2) * 0.35 : Math.sin(time * 0.8 + i) * 0.16;
        root.scaling.setAll(Math.max(0.001, 0.19 * thing.big * shown));
        if (on && !frozen) {
          burns = true;
          flame.position.set(root.position.x, root.position.y - 0.13, -0.3);
          flame.scaling.setAll(0.34 * shown * (1 + 0.05 * Math.sin(time * 13)));
        }
      });
      show(flame, burns);
    },
  };
}
