// Scenery: loads the props listed below and keeps the player out of them.
// Models live in public/props/: 1 unit = 1 metre, origin at ground centre, front facing +Z.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { setupCampfire } from "./campfire.js";
import { setupLantern } from "./lantern.js";

// colliders are in the prop's own metres and turn and scale with it:
//   { type: "circle", x, z, r } or { type: "box", x, z, hx, hz } (hx, hz = half sizes)
// setup(model) is optional and may return an update(dt, time) function.
const PROPS = [
  {
    url: "./props/lantern.glb",
    position: [-0.9, 0, -2.6],
    rotationY: 0.35,
    colliders: [{ type: "box", x: 0, z: 0, hx: 0.29, hz: 0.29 }],
    setup: setupLantern,
  },
  {
    url: "./props/campfire.glb",
    position: [0.95, 0, -2.9],
    colliders: [{ type: "circle", x: 0, z: 0, r: 0.5 }],
    setup: setupCampfire,
  },
];

export function loadProps(scene, list = PROPS) {
  const loader = new GLTFLoader();
  const updates = [];

  const colliders = list.flatMap(({ position, rotationY = 0, scale = 1, colliders = [] }) => {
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
    }));
  });

  // Models stream in after the game has started; colliders work from the first frame.
  const ready = Promise.all(
    list.map(async ({ url, position, rotationY = 0, scale = 1, setup }) => {
      try {
        const model = (await loader.loadAsync(url)).scene;
        model.traverse((o) => {
          if (o.isMesh) o.castShadow = o.receiveShadow = true;
        });
        model.position.fromArray(position);
        model.rotation.y = rotationY;
        model.scale.setScalar(scale);
        const update = setup?.(model);
        if (update) updates.push(update);
        scene.add(model);
      } catch (err) {
        console.error(`Could not load prop ${url}`, err);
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

  return {
    ready,
    resolveCollisions,
    update(dt, time) {
      for (const u of updates) u(dt, time);
    },
  };
}
