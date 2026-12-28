// What is solid in the world, and how somebody walks through it. Babylon's physics (Havok) finds every wall, rock and step.
// Nobody is pushed about by it: it is only asked, so nothing has to be reckoned while everybody stands still.
import HavokPhysics from "@babylonjs/havok";
import HAVOK from "@babylonjs/havok/lib/esm/HavokPhysics.wasm?url";
import {
  HavokPlugin, PhysicsBody, PhysicsCharacterController, PhysicsMotionType, PhysicsRaycastResult, PhysicsShapeBox, PhysicsShapeCapsule, PhysicsShapeContainer, PhysicsShapeCylinder,
  PhysicsShapeMesh, ProximityCastResult, Quaternion, TransformNode, Vector3,
} from "./babylon.js";
import { fetchFile } from "./files.js";
import { clamp } from "./numbers.js";

const STEP = 0.42; // m, what one simply steps onto
const JUMPED = 1.3; // m in one moment: somebody was put there and did not walk
const TALL = 1.5; // m
/** What a thing stops. */
export const GROUND = 1; // it is walked on
export const WALL = 2; // it stops people
export const VIEW = 4; // it stops the camera
const FREE = { supportedState: 0, isSurfaceDynamic: false, averageSurfaceNormal: Vector3.Zero(), averageSurfaceVelocity: Vector3.Zero(), averageAngularSurfaceVelocity: Vector3.Zero() };

/** Nothing that is solid ever moves. Babylon's walker asks each thing it touches for its speed, hundreds of times for a wolf among rocks: here the answer costs nothing. */
class Still extends HavokPlugin {
  getLinearVelocityToRef(body, into) {
    into.setAll(0);
  }
  getAngularVelocityToRef(body, into) {
    into.setAll(0);
  }
  getMassProperties() {
    return WEIGHTLESS;
  }
}
const WEIGHTLESS = { centerOfMass: Vector3.Zero(), mass: 0, inertia: Vector3.Zero(), inertiaOrientation: Quaternion.Identity() };

/** Loads the physics, 2 MB, and makes a world of solid things. */
export const loadSolids = async (scene) => createSolids(scene, await HavokPhysics({ wasmBinary: await (await fetchFile(HAVOK)).arrayBuffer() }));

/** havok: the loaded engine, from HavokPhysics(). */
export function createSolids(scene, havok) {
  scene.enablePhysics(Vector3.Zero(), new Still(true, havok));
  scene.physicsEnabled = false;
  const engine = scene.getPhysicsEngine();
  const hit = new PhysicsRaycastResult();
  const [from, to, at, size, turned] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Quaternion()];

  function body(shape, stops) {
    shape.filterMembershipMask = stops;
    shape.filterCollideMask = ~0;
    let it = null;
    const thing = {
      /** Is it there? A gate that opens is not. */
      set there(on) {
        if (on === Boolean(it)) return;
        it?.dispose();
        it = on ? new PhysicsBody(new TransformNode("solid", scene), PhysicsMotionType.STATIC, false, scene) : null;
        if (it) it.shape = shape;
      },
    };
    thing.there = true;
    return thing;
  }

  const solids = {
    /** An upright, round thing: a post, a trunk, a column. */
    post(x, z, r, { y = -1, high = 9, stops = WALL | VIEW } = {}) {
      return body(new PhysicsShapeCylinder(new Vector3(x, y, z), new Vector3(x, y + high, z), r, scene), stops);
    },
    /** Walls: [{ x, z, turn, hx, hz, y, high }], hx to the sides and hz to the front from the middle. */
    walls(list, stops = WALL | VIEW) {
      const all = new PhysicsShapeContainer(scene);
      for (const { x, z, turn = 0, hx, hz, y = -1, high = 9 } of list) all.addChild(new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(hx * 2, high, hz * 2), scene), new Vector3(x, y + high / 2, z), Quaternion.RotationAxis(Vector3.Up(), turn));
      return body(all, stops);
    },
    /** A model as it is, in one or many places: [Matrix]. */
    model(mesh, places = [mesh.computeWorldMatrix(true)], stops = WALL | VIEW) {
      const all = new PhysicsShapeContainer(scene);
      const plain = mesh.clone("solid", null, true);
      plain.position.setAll(0);
      plain.scaling.setAll(1);
      plain.rotationQuaternion = Quaternion.Identity();
      if (plain.hasThinInstances) plain.thinInstanceSetBuffer("matrix", null);
      const shape = new PhysicsShapeMesh(plain, scene);
      plain.dispose();
      for (const place of places) {
        place.decompose(size, turned, at);
        all.addChild(shape, at, turned, size);
      }
      return body(all, stops);
    },
    /** How much of a way is free, 0 to 1. what: which things count. */
    free(a, b, what = VIEW) {
      engine.raycastToRef(from.set(a.x, a.y, a.z), to.set(b.x, b.y, b.z), hit, { membership: ~0, collideWith: what });
      return hit.hasHit ? clamp(hit.hitDistance / Math.max(Vector3.Distance(from, to), 1e-6), 0, 1) : 1;
    },
    /** How high the ground, or something else, is below a point, or null. deep: m it may be further down. */
    below(x, y, z, deep = 60, what = GROUND) {
      engine.raycastToRef(from.set(x, y, z), to.set(x, y - deep, z), hit, { membership: ~0, collideWith: what });
      return hit.hasHit ? hit.hitPointWorld.y : null;
    },

    /** The place nearest to this one where somebody can stand without anything in them. r: m, how broad. */
    room(x, z, r, feet, high = TALL) {
      const shape = new PhysicsShapeCapsule(new Vector3(0, STEP + r, 0), new Vector3(0, high - r, 0), r, scene);
      shape.filterMembershipMask = ~0;
      shape.filterCollideMask = WALL;
      const query = { shape, position: at, rotation: Quaternion.Identity(), maxDistance: 0.02, shouldHitTriggers: false };
      const [touched, unused] = [new ProximityCastResult(), new ProximityCastResult()];
      const fits = (px, pz) => {
        const ground = solids.below(px, feet + 0.6, pz, 1.2);
        if (ground === null) return false;
        at.set(px, ground, pz);
        engine.getPhysicsPlugin().shapeProximity(query, touched, unused);
        return !touched.hasHit;
      };
      let found = { x, z };
      search: for (let d = 0; d < 2; d += 0.1) for (let i = 0; i < Math.max(1, d * 40); i++) {
        const a = (i / Math.max(1, d * 40)) * 2 * Math.PI;
        if (!fits(x + Math.sin(a) * d, z + Math.cos(a) * d)) continue;
        found = { x: x + Math.sin(a) * d, z: z + Math.cos(a) * d };
        break search;
      }
      shape.dispose();
      return found;
    },

    /**
     * Somebody who walks. r: m, how broad. Returns { ground, move }:
     * move(pos, dt): pos is where they want to be, y counted from the ground. They get as far as the things around them allow, slide along walls,
     * go up steps and slopes, and stand in the air when the ground ends. Returns pos.
     * careful: they never step over an edge, but go along it.
     */
    walker(r, high = TALL, careful = false) {
      // Its foot hangs a step above the ground: what is lower does not stop it
      const middle = STEP + Math.max(high - STEP, 2 * r) / 2;
      const controller = new PhysicsCharacterController(new Vector3(0, middle, 0), { capsuleHeight: Math.max(high - STEP, 2 * r), capsuleRadius: r }, scene);
      Object.assign(controller, { maxSlopeCosine: 0.6, dynamicFriction: 0, staticFriction: 0 }); // they slide along walls
      const [last, way] = [new Vector3(NaN, NaN, NaN), new Vector3()];
      const walker = {
        ground: 0, // m, how high it is below them
        move(pos, dt) {
          const { x, z } = pos;
          let feet = walker.ground + pos.y;
          if (!(Math.hypot(x - last.x, z - last.z) < JUMPED)) {
            // Put there: on the ground nearest to where they were told to stand
            walker.ground = solids.below(x, feet + STEP + 1, z) ?? solids.below(x, 60, z, 200) ?? 0;
            last.set(x, 0, z);
            return pos;
          }
          if (dt <= 0) return pos;
          way.set((x - last.x) / dt, 0, (z - last.z) / dt);
          if (way.lengthSquared() > 1e-8) {
            controller.setPosition(at.set(last.x, feet + middle, last.z));
            controller.setVelocity(way);
            controller.integrate(dt, FREE, Vector3.ZeroReadOnly);
            const there = controller.getPosition();
            [pos.x, pos.z] = [there.x, there.z];
          }
          const below = () => solids.below(pos.x, feet + STEP + 0.05, pos.z);
          const deep = () => careful && feet - ((ground = below()) ?? -Infinity) > 2 * STEP;
          let ground = below();
          if (deep()) {
            const { x: nx, z: nz } = pos;
            for (const [px, pz] of [[nx, last.z], [last.x, nz], [last.x, last.z]]) {
              [pos.x, pos.z] = [px, pz];
              if (!deep()) break;
            }
          }
          if (ground === null) {
            // Nothing there at all: the world ends here
            [pos.x, pos.z] = [last.x, last.z];
            return pos;
          }
          // On the ground they follow it up and down; in the air, or beyond an edge, it falls away under them
          const stays = pos.y <= 1e-3 && feet - ground < STEP;
          if (ground > feet) feet = ground;
          pos.y = stays ? 0 : feet - ground;
          walker.ground = ground;
          last.set(pos.x, 0, pos.z);
          return pos;
        },
        /** They are somewhere else from now on, and nothing was in between. high: m, about how high the ground is there. */
        put(high = walker.ground) {
          walker.ground = high;
          last.x = NaN;
        },
      };
      return walker;
    },
  };
  return solids;
}
