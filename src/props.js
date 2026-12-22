// Scenery: loads the props listed below and keeps the player out of them.
// Models live in public/props/: 1 unit = 1 metre, origin at ground centre, front facing +Z.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { setupCottage } from "./cottage.js";
import { setupCrystal } from "./crystal.js";
import { COTTAGE, SHRINE } from "./layout.js";
import { setupLantern } from "./lantern.js";
import { wintry } from "./winter.js";

// colliders are in the prop's own metres and turn and scale with it:
//   { type: "circle", x, z, r } or { type: "box", x, z, hx, hz } (hx, hz = half sizes)
// A collider with a height `h` also keeps the camera from looking through it.
// floors (optional) are places to stand on: { x0, x1, z0, z1, y }, y = height of the top.
// setup(model) is optional and may return an update(dt, time) function.
const LANTERN = {
  url: "./props/lantern.glb",
  colliders: [{ type: "box", x: 0, z: 0, hx: 0.29, hz: 0.29 }],
  setup: setupLantern,
};
export const PROPS = [
  { ...LANTERN, position: [-2.1, 0, -4.6], rotationY: 0.35 },
  { ...LANTERN, position: [-5.4, 0, -28.6], rotationY: 0.6 },
  {
    url: "./props/crystal.glb",
    position: [SHRINE.x, 0, SHRINE.z],
    rotationY: -0.35,
    scale: 2.2,
    colliders: [{ type: "box", x: 0, z: 0, hx: 0.24, hz: 0.24 }],
    setup: setupCrystal,
  },
  {
    url: "./props/cottage.glb",
    position: [COTTAGE.x, 0, COTTAGE.z],
    rotationY: COTTAGE.turn,
    colliders: [
      { type: "box", x: 0, z: 0, hx: 3.95, hz: 2.4, h: 4.4 }, // house
      { type: "box", x: -0.09, z: 2.9, hx: 1.6, hz: 0.7, h: 4 }, // front bay with the door
      { type: "box", x: -1.52, z: 4.15, hx: 0.12, hz: 0.65 }, // porch railings
      { type: "box", x: 1.44, z: 4.15, hx: 0.12, hz: 0.65 },
      { type: "box", x: -1.3, z: 4.75, hx: 0.22, hz: 0.1 }, // beside the steps
      { type: "box", x: 1.4, z: 4.75, hx: 0.14, hz: 0.1 },
      { type: "box", x: -1.14, z: 5.0, hx: 0.05, hz: 0.25 },
      { type: "box", x: 1.32, z: 5.0, hx: 0.05, hz: 0.25 },
      { type: "box", x: -2.53, z: 2.98, hx: 0.95, hz: 0.36 }, // firewood
      { type: "circle", x: 2.55, z: 3.72, r: 0.36 }, // barrels
      { type: "circle", x: 4.45, z: 2.25, r: 0.36 },
      { type: "circle", x: 0.98, z: 3.95, r: 0.2 }, // flower pot
    ],
    floors: [
      { x0: -1.65, x1: 1.55, z0: 3.4, z1: 4.76, y: 0.74 }, // porch
      { x0: -1.1, x1: 1.25, z0: 4.6, z1: 5.17, y: 0.5 }, // steps
      { x0: -1.1, x1: 1.25, z0: 5.1, z1: 5.48, y: 0.26 },
    ],
    setup: setupCottage,
  },
];

const loader = new GLTFLoader();

/** Loads one entry of the list. Returns its model, its bounds without smoke and glow, and update(dt, time) if it has one. */
export async function loadProp({ url, scale = 1, setup }) {
  const model = (await loader.loadAsync(url)).scene;
  model.traverse((o) => {
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
  model.scale.setScalar(scale);
  const box = new THREE.Box3().setFromObject(model);
  const update = setup?.(model);
  // After setup, which gives some materials shaders of their own.
  const seen = new Set();
  model.traverse((o) => {
    if (o.material?.isMeshStandardMaterial && !seen.has(o.material)) wintry(o.material, { settle: url.includes("crystal") ? 0.5 : 0.9 });
    seen.add(o.material);
  });
  return { model, box, update };
}

/** solids: more things to keep out of, in the same form as the list but without a model.
 *  list: the models to load, all of PROPS unless told otherwise. */
export function loadProps(scene, solids = [], list = PROPS) {
  const updates = [];

  const colliders = [...list, ...solids].flatMap(({ position, rotationY = 0, scale = 1, colliders = [] }) => {
    const cos = Math.cos(rotationY);
    const sin = Math.sin(rotationY);
    return colliders.map((c) => ({
      x: position[0] + (c.x * cos + c.z * sin) * scale,
      z: position[2] + (c.z * cos - c.x * sin) * scale,
      cos,
      sin,
      // A circle is a box without size and with a rounded edge.
      hx: c.type === "box" ? c.hx * scale : 0,
      hz: c.type === "box" ? c.hz * scale : 0,
      r: c.type === "circle" ? c.r * scale : 0,
      h: (c.h ?? 0) * scale,
    }));
  });
  const walls = colliders.filter((c) => c.h > 0);
  const floors = [...list, ...solids].flatMap(({ position, rotationY = 0, scale = 1, floors = [] }) =>
    floors.map((f) => ({ ...f, y: f.y * scale, ox: position[0], oz: position[2], cos: Math.cos(rotationY) / scale, sin: Math.sin(rotationY) / scale })),
  );

  const ready = Promise.all(
    list.map(async (prop) => {
      try {
        const { model, update } = await loadProp(prop);
        model.position.fromArray(prop.position);
        model.rotation.y = prop.rotationY ?? 0;
        if (update) updates.push(update);
        scene.add(model);
      } catch (err) {
        console.error(`Could not load prop ${prop.url}`, err);
      }
    }),
  );

  /** Moves `position` (x, z) out of every collider, for a player of the given radius. */
  function resolveCollisions(position, radius) {
    for (const c of colliders) {
      const dx = position.x - c.x;
      const dz = position.z - c.z;
      let lx = dx * c.cos - dz * c.sin;
      let lz = dx * c.sin + dz * c.cos;
      const nx = THREE.MathUtils.clamp(lx, -c.hx, c.hx);
      const nz = THREE.MathUtils.clamp(lz, -c.hz, c.hz);
      const gap = Math.hypot(lx - nx, lz - nz);
      if (c.r < 0) continue;
      const reach = radius + c.r;
      if (gap >= reach) continue;
      if (gap > 1e-6) {
        lx = nx + ((lx - nx) / gap) * reach;
        lz = nz + ((lz - nz) / gap) * reach;
      } else if (c.hx - Math.abs(lx) < c.hz - Math.abs(lz)) {
        lx = (lx < 0 ? -1 : 1) * (c.hx + reach); // inside the box: leave by the nearest side
      } else {
        lz = (lz < 0 ? -1 : 1) * (c.hz + reach);
      }
      position.x = c.x + lx * c.cos + lz * c.sin;
      position.z = c.z + lz * c.cos - lx * c.sin;
    }
  }

  /** Height of the ground, porch or step under a point. */
  function floorHeight(x, z) {
    let y = 0;
    for (const f of floors) {
      const lx = (x - f.ox) * f.cos - (z - f.oz) * f.sin;
      const lz = (x - f.ox) * f.sin + (z - f.oz) * f.cos;
      if (lx > f.x0 && lx < f.x1 && lz > f.z0 && lz < f.z1) y = Math.max(y, f.y);
    }
    return y;
  }

  /** How far one can see from `from` towards `to` before a wall: 1 = all the way. */
  function clearView(from, to, margin = 0.3) {
    let clear = 1;
    for (const c of walls) {
      const ax = (from.x - c.x) * c.cos - (from.z - c.z) * c.sin;
      const az = (from.x - c.x) * c.sin + (from.z - c.z) * c.cos;
      const dx = (to.x - from.x) * c.cos - (to.z - from.z) * c.sin;
      const dz = (to.x - from.x) * c.sin + (to.z - from.z) * c.cos;
      let enter = 0;
      let leave = clear;
      if (c.r < 0) continue;
      for (const [a, d, half] of [[ax, dx, c.hx + c.r + margin], [az, dz, c.hz + c.r + margin]]) {
        if (Math.abs(d) < 1e-6) {
          if (Math.abs(a) > half) leave = -1;
          continue;
        }
        const t0 = (-half - a) / d;
        const t1 = (half - a) / d;
        enter = Math.max(enter, Math.min(t0, t1));
        leave = Math.min(leave, Math.max(t0, t1));
      }
      // Leaving a wall's margin is fine (the player may stand right against it).
      if (enter > 0 && enter < leave && from.y + (to.y - from.y) * enter < c.h) clear = enter;
    }
    return clear;
  }

  return {
    ready,
    /** Adds a round obstacle that comes up later, h metres high. Returns it; r = -1 takes it away again. */
    addSolid(x, z, r, h = 0) {
      const c = { x, z, cos: 1, sin: 0, hx: 0, hz: 0, r, h };
      colliders.push(c);
      if (h > 0) walls.push(c);
      return c;
    },
    resolveCollisions,
    floorHeight,
    clearView,
    update(dt, time) {
      for (const u of updates) u(dt, time);
    },
  };
}
