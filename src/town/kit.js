// The six houses. From outside each is one model of Meshy's. Behind its door lies a room, far away, put together from one kit of
// walls, windows and furniture, each one model and drawn many times. The front of a room is left out, so that one can look in.
import { Matrix, Vector3 } from "../core/babylon.js";
import { colour, flat, rad } from "../core/numbers.js";
import { shade, twin, uniform } from "../core/shade.js";
import { crowd, many, matrixOf, settle, sibling } from "../core/space.js";
import { GROUND, WALL } from "../core/walk.js";
import { floorAt, ROOMS as FAR } from "./levels.js";
import { FURNITURE, HOUSES, INNER, KIT, ROOMS } from "./plan.js";

const { wide: W, thick: T } = KIT;
const NAMES = { w: "wall", W: "wall-window", V: "wall-view", d: "wall-door" };
const SNUG = [1.045, 1.01, 1]; // walls go a little into each other, so that no gap is left
const HANGS = 0.5; // m from the floor: what hangs higher is in nobody's way

/** The sheets as the loader gives them -> piece -> its levels of detail, the finest first: patterns in metres, see pattern(). */
export function openKit(sheets) {
  const kit = {};
  for (const sheet of sheets) {
    settle(sheet.root);
    for (const mesh of sheet.meshes) {
      const [, piece, level] = mesh.name.match(/^(.+)_(\d)$/);
      if (kit[piece]?.[level]) throw new Error(`Two sheets have a piece called ${piece}: one would stand wherever the other belongs`);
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

const drapes = { time: uniform(0), open: uniform(0) };
/** Curtains that move a little in the morning air, and make way for whoever comes in between them. */
export function curtained(material) {
  return shade(material, "curtains", {
    uniforms: { drapesTime: drapes.time, drapesOpen: drapes.open },
    vertex: {
      position: /* glsl */ `{
        float hangs = clamp(-positionUpdated.y - 0.08, 0.0, 1.0), side = sign(positionUpdated.x);
        positionUpdated.x += side * (0.06 * hangs + 0.72 * sqrt(hangs) * drapesOpen) * (0.75 - abs(positionUpdated.x));
        positionUpdated.z += hangs * hangs * (0.05 * sin(drapesTime * 1.1 + side) + 0.025 * sin(drapesTime * 2.3 + positionUpdated.x * 5.0) + 0.05 + 0.16 * drapesOpen);
      }`,
    },
  });
}

/** kit: from openKit(). light: from the stage. solids: see walk.js. Everything of a house is as solid as it looks. rest(): see breath.js. */
export async function createHouses(light, kit, solids, rest) {
  const [curtains] = kit.curtains;
  curtains.material = curtained(twin(curtains.material, "curtains"));
  const lists = new Map(); // piece -> [{ matrix, house }], the rooms

  /** Gives a house, or its upper floor, a room of its own. i: which one, they lie side by side. */
  function furnished(house, i) {
    const plan = ROOMS[house.id];
    const middle = FAR + 40 + i * 40;
    house.toWorld = (x, z, y = 0) => new Vector3(middle + x, y, z);
    house.toLocal = (x, z) => ({ x: x - middle, z });
    const n = plan.front.length;
    house.wide = (n * W) / 2;
    if (plan.front.includes("d")) {
      house.gap = (plan.front.indexOf("d") + 0.5) * W - house.wide;
      house.hall = house.toWorld(house.gap, W - 1.1); // where one stands after coming in
    }
    house.day = plan.day ? house.toWorld(plan.day[0], plan.day[2], plan.day[1]) : house.toWorld(house.gap, W - 0.1, 1.3); // the daylight that comes in
    house.sun = plan.sun; // where it stands, if it shines in at the window
    const lay = (piece, matrix, closes = false) => lists.set(piece, [...(lists.get(piece) ?? []), { house, matrix, closes }]);
    const put = (piece, x, y, z, turn = 0, size = 1) => lay(piece, matrixOf(middle + x, y, z, turn, size));
    for (let k = 0; k < n; k++) {
      const x = -house.wide + (k + 0.5) * W;
      put(NAMES[plan.back[k]], x, 0, -W, Math.PI, SNUG);
      for (const z of [-W / 2, W / 2]) put("floor", x, 0.02, z);
      if (!plan.closes) continue;
      lay(NAMES[plan.front[k]], matrixOf(middle + x, 0, W, 0, SNUG), true);
      for (const z of [-W / 2, W / 2]) lay("floor", Matrix.RotationX(Math.PI).multiply(Matrix.Translation(middle + x, KIT.high - 0.05, z)), true);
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
    for (const [piece, x, z, way = 0, y = 0, lean = 0] of FURNITURE[house.id]) {
      const angle = rad(way);
      lay(piece, Matrix.RotationX(rad(lean)).multiply(matrixOf(middle + x, y, z, angle)));
      // Centre of the logs just behind the stone lip.
      if (piece === "hearth") house.hearth = house.toWorld(x - 0.10 * Math.sin(angle), z - 0.10 * Math.cos(angle), y + 0.4);
      if (y < HANGS) solids.model(kit[piece][0], [matrixOf(middle + x, y, z, angle)], WALL);
    }
    return house;
  }

  const houses = [];
  for (const [i, { id, model, at: [x, z], turn, half: [hx, hz], door, chimney }] of HOUSES.entries()) {
    await rest();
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
    houses.push(ROOMS[id] ? furnished(house, i) : house);
  }
  // Upstairs in the hall
  const { x, y, z } = houses.find(({ id }) => id === "home");
  const loft = furnished({ id: "loft", x, y, z }, houses.length);
  const rooms = [...houses.filter((house) => house.toLocal), loft];

  // A ceiling that is only there for the sun: it comes in at the window, not from above
  const lid = sibling(kit.floor[0]);
  lid.material = Object.assign(twin(lid.material, "lid"), { disableColorWrite: true, disableDepthWrite: true, backFaceCulling: false });
  many(lid, lists.get("floor").filter(({ closes }) => closes).map(({ matrix }) => Matrix.Scaling(1.25, 1, 1.25).multiply(matrix)));
  light.shade([lid], { catches: false });
  lid.setEnabled(false);

  // ---- Drawing the room she is in: one mesh for each piece
  const drawn = new Map([...lists].map(([piece, entries]) => {
    const all = crowd(sibling(kit[piece][0]), Math.max(...rooms.map((house) => entries.filter((e) => e.house === house).length)));
    light.shade([all.mesh], { throws: piece !== "floor" && piece !== "view" });
    return [piece, all];
  }));
  let inside = null;
  let closed = false;
  const hidden = new Map(); // piece -> why it is not there now, one or several reasons
  const lights = new Map(); // piece -> a material of its own that can shine
  function furnish() {
    lid.setEnabled(Boolean(inside && ROOMS[inside.id].closes));
    for (const [piece, all] of drawn) {
      if (!hidden.get(piece)?.size) for (const { house, matrix, closes } of lists.get(piece)) if (house === inside && (closed || !closes)) all.put(matrix);
      all.flush();
    }
  }

  const was = new Vector3(NaN, 0, 0);
  return {
    furniture: new Set([lid, ...[...drawn.values()].map(({ mesh }) => mesh)]),
    shut: false, // nobody gets in
    /** How far the curtains upstairs make way, 0 to 1. */
    set parted(k) {
      drapes.open.value = k;
    },
    /** The curtains hang in the air. */
    breathe: (dt) => (drapes.time.value += dt),
    /** With its front wall and its ceiling, for a camera that stands in the room itself. */
    set closed(on) {
      if (on === closed) return;
      closed = on;
      furnish();
    },
    /** The wall with the open window, while the camera comes in through it: only the sun still sees it. */
    set pierced(on) {
      for (const piece of ["wall-view", "view"]) drawn.get(piece).mesh.material = on ? lid.material : kit[piece][0].material;
    },
    has: (piece) => drawn.has(piece),
    /** Takes a piece out of the rooms, or puts it back as soon as there is no other reason left. */
    hide(piece, on = true, why = "") {
      const reasons = hidden.get(piece) ?? new Set();
      if (on === reasons.has(why)) return;
      reasons[on ? "add" : "delete"](why);
      hidden.set(piece, reasons);
      furnish();
    },
    /** Lets a piece of the room shine in its own colours, 0 to 1. The first call makes it ready, so it belongs to the setting up. */
    lit(piece, k) {
      const { mesh } = drawn.get(piece);
      if (!lights.has(piece)) {
        lights.set(piece, (mesh.material = twin(mesh.material, `${piece} that can shine`)));
        mesh.material.emissiveTexture ??= mesh.material.albedoTexture;
      }
      lights.get(piece).emissiveColor = colour(0xffc890, 1.1 * k);
    },
    /** Blackens a house, 0 to 1. */
    char(house, k) {
      house.charred = k > 0;
      house.mesh.material.albedoColor.set(1 - k * 0.72, 1 - k * 0.74, 1 - k * 0.76);
      house.mesh.material.emissiveIntensity = 1 - k; // nobody is at home
    },
    houses,
    find: (id) => houses.find((h) => h.id === id) ?? rooms.find((h) => h.id === id),
    /** What a room is made of, for whoever wants to show it somewhere else: [{ piece, matrix }]. */
    piecesOf: (room) => [...lists].flatMap(([piece, entries]) => entries.filter(({ house }) => house === room).map(({ matrix }) => ({ piece, matrix }))),
    /** The house in whose room she is, or null. */
    get inside() {
      return inside;
    },
    /** In whose room a place is, or null. */
    at(x, z) {
      return x < FAR ? null : (rooms.find((house) => Math.abs(house.toLocal(x, z).x) < house.wide + 1) ?? null);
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
    /** The door she is walking through right now: { to: the house or null, at, turn: where and how she stands on its other side }. heading: where she looks. */
    crossing(her, heading) {
      if (inside) {
        const p = inside.toLocal(her.x, her.z);
        const inner = INNER.find(({ from, at: [x, z], out }) => from === inside.id && Math.abs(p.z - z) < 0.8 && Math.abs(p.x - x) < 0.75 && Math.cos(heading - rad(out)) > 0.5);
        if (inner) {
          const to = this.find(inner.to);
          return { to, at: to.toWorld(...inner.in), turn: rad(inner.turn) };
        }
        return inside.gap !== undefined && Math.cos(heading) > 0.35 && p.z > W - 0.62 && Math.abs(p.x - inside.gap) < 1.1 ? { to: null, at: inside.out, turn: inside.turn } : null;
      }
      const house = houses.find((h) => h.toLocal && Math.hypot(her.x - h.door.x, her.z - h.door.z) < 1.05);
      return house && Math.cos(heading - house.turn) < -0.35 ? { to: house, at: house.hall, turn: Math.PI } : null;
    },
    update(her) {
      // The story has put her somewhere else: no way through a door
      if (!(flat(was, her) < 1.2)) this.enter(this.at(her.x, her.z));
      was.copyFrom(her);
    },
  };
}
