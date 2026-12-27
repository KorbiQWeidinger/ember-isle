// The six houses. From outside each is one model of Meshy's. Behind its door lies a room, far away, put together from one kit of
// walls, windows and furniture, each one model and drawn many times. The front of a room is left out, so that one can look in.
import { Vector3 } from "../core/babylon.js";
import { flat, rad } from "../core/numbers.js";
import { twin } from "../core/shade.js";
import { crowd, matrixOf, settle, sibling } from "../core/space.js";
import { GROUND, WALL } from "../core/walk.js";
import { floorAt, ROOMS as FAR } from "./levels.js";
import { FURNITURE, HOUSES, KIT, ROOMS } from "./plan.js";

const { wide: W, thick: T } = KIT;
const NAMES = { w: "wall", W: "wall-window", d: "wall-door" };
const SNUG = [1.045, 1.01, 1]; // walls go a little into each other, so that no gap is left
const HANGS = 0.5; // m from the floor: what hangs higher is in nobody's way

/** The sheets as the loader gives them -> piece -> its levels of detail, the finest first: patterns in metres, see pattern(). */
export function openKit(sheets) {
  const kit = {};
  for (const sheet of sheets) {
    settle(sheet.root);
    for (const mesh of sheet.meshes) {
      const [, piece, level] = mesh.name.match(/^(.+)_(\d)$/);
      (kit[piece] ??= [])[+level] = pattern(mesh);
    }
  }
  return kit;
}
/** Takes a mesh out of the world and keeps it as the pattern for others, see sibling(). */
export function pattern(mesh) {
  const place = mesh.computeWorldMatrix(true).clone();
  mesh.parent = mesh.rotationQuaternion = null;
  for (const [key, value] of [["position", 0], ["rotation", 0], ["scaling", 1]]) mesh[key].setAll(value);
  mesh.bakeTransformIntoVertices(place);
  mesh.refreshBoundingInfo();
  mesh.computeWorldMatrix(true);
  mesh.getScene().removeMesh(mesh);
  return mesh;
}

/** kit: from openKit(). light: from the stage. solids: see walk.js. Everything of a house is as solid as it looks. */
export function createHouses(light, kit, solids) {
  const lists = new Map(); // piece -> [{ matrix, house }], the rooms

  const houses = HOUSES.map(({ id, model, at: [x, z], turn, half: [hx, hz], door, chimney }, i) => {
    const angle = rad(turn);
    const y = floorAt(x, z);
    const world = matrixOf(x, 0, z, angle);
    const front = (side, ahead, y = 0) => Vector3.TransformCoordinates(new Vector3(side, y, ahead), world);
    const house = { id, x, z, y, turn: angle, half: [hx, hz], door: front(door ?? 0, hz), front };
    if (chimney) house.chimney = front(chimney[0], chimney[2], y + chimney[1]);
    house.step = front(door ?? 0, hz + 1.3); // where one stands in front of it
    house.out = front(door ?? 0, hz + 2.2); // where one stands after coming out, with room for the camera
    house.mesh = sibling(kit[model][0]);
    house.mesh.material = twin(house.mesh.material, "house");
    house.mesh.position.set(x, y, z);
    house.mesh.rotation.y = angle;
    house.high = house.mesh.getBoundingInfo().maximum.y;
    light.shade([house.mesh], { stands: true });
    solids.model(kit[model][0], [matrixOf(x, y, z, angle)]);
    const plan = ROOMS[id];
    if (!plan) return house;

    // ---- Its room
    const middle = FAR + 40 + i * 40;
    house.toWorld = (x, z, y = 0) => new Vector3(middle + x, y, z);
    house.toLocal = (x, z) => ({ x: x - middle, z });
    const n = plan.front.length;
    house.wide = (n * W) / 2;
    house.gap = (plan.front.indexOf("d") + 0.5) * W - house.wide;
    house.hall = house.toWorld(house.gap, W - 1.1); // where one stands after coming in
    const put = (piece, x, y, z, turn = 0, size = 1) => lists.set(piece, [...(lists.get(piece) ?? []), { house, matrix: matrixOf(middle + x, y, z, turn, size) }]);
    for (let k = 0; k < n; k++) {
      const x = -house.wide + (k + 0.5) * W;
      put(NAMES[plan.back[k]], x, 0, -W, Math.PI, SNUG);
      for (const z of [-W / 2, W / 2]) put("floor", x, 0.02, z);
    }
    for (let k = 0; k < 2; k++) {
      const z = -W + (k + 0.5) * W;
      put(NAMES[plan.left[k]], -house.wide, 0, z, -Math.PI / 2, SNUG);
      put(NAMES[plan.right[k]], house.wide, 0, z, Math.PI / 2, SNUG);
    }
    solids.walls([{ x: middle, z: 0, hx: house.wide, hz: W, y: -0.98, high: 1 }], GROUND);
    solids.walls([-1, 1].flatMap((s) => [
      { x: middle, z: s * W + (s > 0 ? 0.3 : 0), hx: house.wide, hz: T / 2 + 0.05 }, { x: middle + s * house.wide, z: 0, hx: T / 2 + 0.05, hz: W },
    ]), WALL);
    for (const [piece, x, z, way = 0, y = 0] of FURNITURE[id]) {
      const angle = rad(way);
      put(piece, x, y, z, angle);
      // Centre of the logs just behind the stone lip.
      if (piece === "hearth") house.hearth = house.toWorld(x - 0.10 * Math.sin(angle), z - 0.10 * Math.cos(angle), y + 0.4);
      if (y < HANGS) solids.model(kit[piece][0], [matrixOf(middle + x, y, z, angle)], WALL);
    }
    return house;
  });

  // ---- Drawing the room she is in: one mesh for each piece
  const drawn = new Map([...lists].map(([piece, entries]) => {
    const all = crowd(sibling(kit[piece][0]), Math.max(...houses.map((house) => entries.filter((e) => e.house === house).length)));
    light.shade([all.mesh], { throws: piece !== "floor" });
    return [piece, all];
  }));
  let inside = null;
  function furnish() {
    for (const [piece, all] of drawn) {
      for (const { house, matrix } of lists.get(piece)) if (house === inside) all.put(matrix);
      all.flush();
    }
  }

  const was = new Vector3(NaN, 0, 0);
  return {
    furniture: new Set([...drawn.values()].map(({ mesh }) => mesh)),
    shut: false, // nobody gets in
    /** Blackens a house, 0 to 1. */
    char(house, k) {
      house.charred = k > 0;
      house.mesh.material.albedoColor.set(1 - k * 0.72, 1 - k * 0.74, 1 - k * 0.76);
      house.mesh.material.emissiveIntensity = 1 - k; // nobody is at home
    },
    houses,
    find: (id) => houses.find((h) => h.id === id),
    /** The house in whose room she is, or null. */
    get inside() {
      return inside;
    },
    /** In whose room a place is, or null. */
    at(x, z) {
      return x < FAR ? null : (houses.find((house) => house.toLocal && Math.abs(house.toLocal(x, z).x) < house.wide + 1) ?? null);
    },
    /** Whether a place is under a house. more: m it may be outside its walls. */
    covers(x, z, more = 0) {
      return houses.some(({ x: hx, z: hz, turn, half }) => {
        const [dx, dz] = [x - hx, z - hz];
        return Math.abs(dx * Math.cos(turn) - dz * Math.sin(turn)) < half[0] + more && Math.abs(dx * Math.sin(turn) + dz * Math.cos(turn)) < half[1] + more;
      });
    },
    /** From now on she is in this house, or outside with null. */
    enter(house) {
      if (house === inside) return;
      inside = house;
      furnish();
    },
    /** She has come through a door. */
    arrive(pos) {
      was.copyFrom(pos);
    },
    /** The door she is walking through right now: { house, to: the house or null }. heading: where she looks. */
    crossing(her, heading) {
      if (inside) {
        const p = inside.toLocal(her.x, her.z);
        return Math.cos(heading) > 0.35 && p.z > W - 0.62 && Math.abs(p.x - inside.gap) < 1.1 ? { house: inside, to: null } : null;
      }
      const house = houses.find((h) => h.toLocal && Math.hypot(her.x - h.door.x, her.z - h.door.z) < 1.05);
      return house && Math.cos(heading - house.turn) < -0.35 ? { house, to: house } : null;
    },
    update(her) {
      // The story has put her somewhere else: no way through a door
      if (!(flat(was, her) < 1.2)) this.enter(this.at(her.x, her.z));
      was.copyFrom(her);
    },
  };
}
