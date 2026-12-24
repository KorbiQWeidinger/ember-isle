// Houses from one kit of pieces: walls, windows, doors, roofs and gables are each one model, drawn many times.
// She can go into every house. While she is in one, its roof and its front are taken away so that one can look in.
import * as THREE from "three";
import { FURNITURE, HOUSES, KIT } from "./plan.js";

const { wide: W, high: H, thick: T, rise: RISE } = KIT;
const NAMES = { w: "wall", W: "wall-window", d: "wall-door", o: "wall-open" };
const SOLID = { hearth: [0.95, 0.45], table: [0.85, 0.45], bench: [0.8, 0.2], bed: [0.65, 1], barrel: [0.35, 0.35], anvil: [0.4, 0.35] }; // half of what one cannot walk through
const DOORWAY = 0.57; // half its width
const SNUG = [1.045, 1.01, 1]; // walls go a little into each other, so that no gap is left
const UP = new THREE.Vector3(0, 1, 0);

const steep = Math.atan2(RISE, W);
const FAR = 20; // m from which a house is drawn with fewer triangles
const ROOMS = 13; // m within which one can see into a house

/** The sheets as the loader gives them -> piece -> its levels of detail, [{ geometry, material }], the finest first, in metres. */
export function openKit(sheets) {
  const kit = {};
  for (const sheet of sheets) {
    sheet.updateMatrixWorld(true);
    sheet.traverse((o) => {
      if (!o.isMesh) return;
      const [, piece, level] = o.name.match(/^(.+)_(\d)$/);
      const geometry = o.geometry.clone();
      // The file holds small whole numbers and a matrix; many copies need plain metres
      for (const name of ["position", "normal"]) {
        const from = o.geometry.attributes[name];
        const to = new THREE.BufferAttribute(new Float32Array(from.count * 3), 3);
        for (let i = 0; i < from.count; i++) to.setXYZ(i, from.getX(i), from.getY(i), from.getZ(i));
        geometry.setAttribute(name, to);
      }
      geometry.applyMatrix4(o.matrixWorld);
      kit[piece] ??= [];
      kit[piece][+level] = { geometry, material: o.material };
    });
  }
  return kit;
}

const compose = (x, y, z, turn = 0, size = [1, 1, 1], tilt = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, turn).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt)), new THREE.Vector3(...size));

/** Which piece stands where in one body, before the house is turned. part: what is taken away with it. */
function piecesOf({ front, back, left, right, floors = 1, chimney = null }) {
  const out = [];
  const n = front.length;
  const half = (n * W) / 2;
  const put = (piece, part, matrix) => out.push({ piece, part, matrix });
  for (let floor = 0; floor < floors; floor++) {
    const y = floor * H;
    const above = (part) => (floor ? "roof" : part); // the upper floor goes with the roof
    const kind = (c) => NAMES[floor && "do".includes(c) ? "W" : c];
    for (let i = 0; i < n; i++) {
      const x = -half + (i + 0.5) * W;
      if (NAMES[front[i]]) put(kind(front[i]), above("front"), compose(x, y, W, 0, SNUG));
      if (NAMES[back[i]]) put(kind(back[i]), above("back"), compose(x, y, -W, Math.PI, SNUG));
    }
    for (let i = 0; i < 2; i++) {
      const z = -W + (i + 0.5) * W;
      if (NAMES[left[i]]) put(kind(left[i]), above("side"), compose(-half, y, z, -Math.PI / 2, SNUG));
      if (NAMES[right[i]]) put(kind(right[i]), above("side"), compose(half, y, z, Math.PI / 2, SNUG));
    }
  }
  for (let i = 0; i < n; i++) {
    const x = -half + (i + 0.5) * W;
    for (const z of [-W / 2, W / 2]) put("floor", "floor", compose(x, 0.02, z));
    const stretch = 1 + 0.9 / (n * W); // over the gables
    for (const turn of [0, Math.PI]) put("roof", "roof", compose(x * stretch, floors * H + RISE, 0, turn, [stretch, 1, 1], steep));
  }
  for (const s of [-1, 1]) put("gable", "roof", compose(s * half, floors * H, 0, (s * Math.PI) / 2));
  if (chimney !== null) put("chimney", "roof", compose(chimney, floors * H + 1.15, -0.75));
  return out;
}

/** kit: piece -> its levels of detail, [{ geometry, material }], the finest first. */
export function createHouses(scene, kit) {
  const walls = []; // { x, z, turn, hx, hz, tall } boxes nobody walks through
  const lists = new Map(); // piece -> [{ matrix, house, part }]
  const houses = HOUSES.map(({ id, at, turn, bodies }) => {
    const angle = THREE.MathUtils.degToRad(turn);
    const world = compose(at[0], 0, at[1], angle);
    const house = { id, x: at[0], z: at[1], turn: angle, bodies: [], doors: [], open: 0, pieces: [] };
    const local = new THREE.Vector3();
    house.toWorld = (x, z, y = 0) => new THREE.Vector3(x, y, z).applyMatrix4(world);
    const inverse = world.clone().invert();
    house.toLocal = (x, z) => local.set(x, 0, z).applyMatrix4(inverse);
    const block = (x, z, hx, hz, tall = true) => {
      const p = house.toWorld(x, z);
      walls.push({ x: p.x, z: p.z, turn: angle, sin: Math.sin(angle), cos: Math.cos(angle), hx, hz, tall, house });
    };
    for (const body of bodies) {
      const n = body.front.length;
      const half = (n * W) / 2;
      house.bodies.push({ half, front: body.front });
      for (const p of piecesOf(body)) {
        const entry = { house, part: p.part, matrix: world.clone().multiply(p.matrix), piece: p.piece };
        lists.set(p.piece, [...(lists.get(p.piece) ?? []), entry]);
        house.pieces.push(entry);
      }
      const row = (list, along) => {
        [...list].forEach((c, i) => {
          const m = -((list.length * W) / 2) + (i + 0.5) * W;
          if (c === "d") {
            const side = (W / 2 - DOORWAY) / 2;
            along(m - W / 2 + side, side);
            along(m + W / 2 - side, side);
          } else if (c === "o") {
            along(m - W / 2, 0.12);
            along(m + W / 2, 0.12);
          } else if (c !== "-") along(m, W / 2);
        });
      };
      row(body.front, (m, h) => block(m, W, h, T / 2 + 0.05));
      row(body.back, (m, h) => block(m, -W, h, T / 2 + 0.05));
      row(body.left, (m, h) => block(-half, m, T / 2 + 0.05, h));
      row(body.right, (m, h) => block(half, m, T / 2 + 0.05, h));
      const at2 = body.front.indexOf("d");
      if (at2 >= 0) {
        const x = -half + (at2 + 0.5) * W;
        const entry = { house, part: "front", piece: "door", matrix: new THREE.Matrix4(), hinge: compose(x - DOORWAY + 0.05, 0, W), world };
        lists.set("door", [...(lists.get("door") ?? []), entry]);
        house.pieces.push(entry);
        house.doors.push(entry);
        house.door = house.toWorld(x, W);
        house.gap = x;
        house.hall = house.toWorld(x, W - 1.1); // where one stands after coming in
        house.step = house.toWorld(x, W + 1.6); // where one stands in front of it
        house.out = house.toWorld(x, W + 2.7); // where one stands after coming out, with room for the camera
        block(x, W, W / 2, 0.1);
        walls.at(-1).door = true; // only the camera doesn't get through
      }
    }
    house.door ??= house.toWorld(0, W);
    for (const [piece, x, z, way = 0, y = 0] of FURNITURE[id] ?? FURNITURE.small) {
      const entry = { house, part: "room", piece, matrix: world.clone().multiply(compose(x, y, z, THREE.MathUtils.degToRad(way))) };
      lists.set(piece, [...(lists.get(piece) ?? []), entry]);
      house.pieces.push(entry);
      const [hx, hz] = SOLID[piece] ?? [0.4, 0.4];
      if (y > 0) continue;
      const p = house.toWorld(x, z);
      const angle2 = angle + THREE.MathUtils.degToRad(way);
      walls.push({ x: p.x, z: p.z, turn: angle2, sin: Math.sin(angle2), cos: Math.cos(angle2), hx, hz, tall: false, house });
    }
    return house;
  });

  const turning = new THREE.Matrix4();
  function hang(entry, open) {
    entry.matrix.copy(entry.world).multiply(entry.hinge).multiply(turning.makeRotationY(open * 1.75));
  }
  // ---- Drawing: one instanced mesh for each level of a piece; a house is in one of them, by its distance
  const meshes = new Map();
  for (const [piece, entries] of lists) {
    meshes.set(piece, kit[piece].map(({ geometry, material }) => {
      const mesh = new THREE.InstancedMesh(geometry, material, entries.length);
      mesh.castShadow = piece !== "floor";
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // the houses stand all around
      mesh.count = 0;
      scene.add(mesh);
      return mesh;
    }));
    for (const entry of entries) entry.tint = new THREE.Color(1, 1, 1);
  }
  let inside = null;
  const changed = new Set(lists.keys()); // pieces to be written anew
  function show(entry, on) {
    entry.shown = on;
    changed.add(entry.piece);
  }
  function write() {
    for (const piece of changed) {
      const list = meshes.get(piece);
      const n = list.map(() => 0);
      for (const { house, part, shown, matrix, tint } of lists.get(piece)) {
        // In a room one sees that room and nothing else, and without the wall one looks through
        if (inside && (house !== inside || part === "roof" || part === "front")) continue;
        if (!shown || (part === "room" && !house.near)) continue;
        const level = Math.min(list.length - 1, house.level ?? 0);
        list[level].setColorAt(n[level], tint);
        list[level].setMatrixAt(n[level]++, matrix);
      }
      list.forEach((mesh, i) => {
        mesh.count = n[i];
        mesh.visible = n[i] > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      });
    }
    changed.clear();
  }
  for (const house of houses) {
    for (const door of house.doors) hang(door, 0);
    for (const entry of house.pieces) show(entry, true);
  }

  const was = new THREE.Vector3(NaN);
  return {
    drawn: new Set([...meshes.values()].flat()),
    shut: false, // nobody gets in
    /** Blackens a house, 0 to 1. Its roof the most. */
    char(house, k) {
      for (const entry of house.pieces) {
        const left = 1 - k * (entry.part === "roof" ? 0.86 : 0.6);
        entry.tint.setRGB(left, left * 0.97, left * 0.95);
        changed.add(entry.piece);
      }
    },
    houses,
    walls,
    find: (id) => houses.find((h) => h.id === id),
    /** The house she is in, or null. */
    get inside() {
      return inside;
    },
    /** Whether a place is in a house. more: m it may be outside its walls. */
    at(x, z, more = -0.1) {
      return houses.find((house) => {
        const p = house.toLocal(x, z);
        return house.bodies.some(({ half }) => Math.abs(p.x) < half + more && Math.abs(p.z) < W + more);
      }) ?? null;
    },
    /** From now on she is in this house, or outside with null. */
    enter(house) {
      house = house?.gap === undefined ? null : house; // the forge is open, there is no room
      if (house === inside) return;
      inside = house;
      for (const piece of lists.keys()) changed.add(piece);
    },
    /** She has come through a door. */
    arrive(pos) {
      was.copy(pos);
    },
    /** The door she is walking through right now: { house, to: the room or null }. heading: where she looks. */
    crossing(her, heading) {
      if (inside) {
        const p = inside.toLocal(her.x, her.z);
        const out = Math.cos(heading - inside.turn) > 0.35;
        return out && p.z > W - 0.62 && Math.abs(p.x - inside.gap) < 1.1 ? { house: inside, to: null } : null;
      }
      const house = houses.find((h) => {
        if (h.gap === undefined || Math.hypot(her.x - h.door.x, her.z - h.door.z) > 1.2) return false;
        const p = h.toLocal(her.x, her.z);
        return p.z < W + 0.4 && Math.abs(p.x - h.gap) < 0.8;
      });
      return house && Math.cos(heading - house.turn) < -0.35 ? { house, to: house } : null;
    },
    /** With the doors shut she stays in front of them. */
    keepOut(pos) {
      for (const h of houses) {
        if (h.gap === undefined || Math.hypot(pos.x - h.door.x, pos.z - h.door.z) > 1.5) continue;
        const p = h.toLocal(pos.x, pos.z);
        if (Math.abs(p.x - h.gap) > 0.8 || p.z > W + 0.45) continue;
        const out = h.toWorld(p.x, W + 0.45);
        pos.x = out.x;
        pos.z = out.z;
      }
    },
    /** walkers: everybody who opens a door by coming close to it. */
    update(dt, her, walkers = []) {
      // The story has put her somewhere else: no way through a door
      if (!(was.distanceTo(her) < 1.2)) this.enter(this.at(her.x, her.z));
      was.copy(her);
      for (const house of houses) {
        const away = Math.hypot(her.x - house.x, her.z - house.z);
        const level = away > FAR + (house.level ? -1 : 1) ? 1 : 0;
        const close = away < ROOMS;
        if (level !== house.level || close !== house.near) {
          house.level = level;
          house.near = close;
          for (const entry of house.pieces) changed.add(entry.piece);
        }
        if (!house.doors.length) continue;
        const near = [...(this.shut ? [] : [her]), ...walkers].some((p) => Math.hypot(p.x - house.door.x, p.z - house.door.z) < 2.1);
        const open = THREE.MathUtils.clamp(house.open + (near ? dt * 2.6 : -dt * 1.6), 0, 1);
        if (open === house.open) continue;
        house.open = open;
        for (const door of house.doors) {
          hang(door, THREE.MathUtils.smoothstep(open, 0, 1));
          changed.add("door");
        }
      }
      write();
    },
  };
}
