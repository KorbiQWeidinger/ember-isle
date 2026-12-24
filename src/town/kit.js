// Houses from one kit of pieces: walls, windows, doors, roofs and gables are each one model, drawn many times.
// She can go into every house. While she is in one, its roof and its front are taken away so that one can look in.
import * as THREE from "three";
import { HOUSES, KIT } from "./plan.js";

const { wide: W, high: H, thick: T, rise: RISE, eave: EAVE } = KIT;
const NAMES = { w: "wall", W: "wall-window", d: "wall-door", o: "wall-open" };
const DOORWAY = 0.62; // half its width
const AWAY = new THREE.Matrix4().makeScale(0, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);

const slope = Math.hypot(W, RISE);
const steep = Math.atan2(RISE, W);

/** Grey-box pieces, in the sizes the real ones have to have. Origin: middle of the foot, outside to +z. */
export function standInKit() {
  const colour = { plaster: 0xcdbfa6, wood: 0x5b4030, stone: 0x77747c, thatch: 0x9b7d4c, glow: 0xffc879 };
  const materials = Object.fromEntries(Object.entries(colour).map(([name, color]) => [name, new THREE.MeshStandardMaterial({ color, roughness: 1 })]));
  materials.glow.emissive.set(0xff9c40);
  materials.glow.emissiveIntensity = 1.1;
  const box = (material, w, h, d, x = 0, y = 0, z = 0) => ({ geometry: new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), material: materials[material] });
  const frame = [box("wood", 0.16, H, T + 0.06, -W / 2), box("wood", 0.16, H, T + 0.06, W / 2), box("wood", W, 0.16, T + 0.05, 0, H - 0.16)];
  const foot = (w, x) => box("stone", w, 0.55, T + 0.14, x);
  const triangle = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-W, 0), new THREE.Vector2(W, 0), new THREE.Vector2(0, RISE)]), { depth: T, bevelEnabled: false }).translate(0, 0, -T / 2);
  const side = (W - 2 * DOORWAY) / 2;
  const jamb = W / 2 - side / 2;
  return {
    wall: [...frame, foot(W, 0), box("plaster", W, H - 0.5, T, 0, 0.5)],
    "wall-window": [...frame, foot(W, 0), box("plaster", W, 0.5, T, 0, 0.5), box("plaster", W, 0.6, T, 0, H - 0.6), box("plaster", 0.7, H, T, -W / 2 + 0.35), box("plaster", 0.7, H, T, W / 2 - 0.35), box("glow", W - 1.4, 1.1, 0.06, 0, 1)],
    "wall-door": [...frame, foot(side, -jamb), foot(side, jamb), box("plaster", side, H - 0.5, T, -jamb, 0.5), box("plaster", side, H - 0.5, T, jamb, 0.5), box("plaster", W, H - 2.1, T, 0, 2.1), box("wood", 0.12, 2.1, T + 0.1, -DOORWAY), box("wood", 0.12, 2.1, T + 0.1, DOORWAY)],
    "wall-open": frame,
    door: [box("wood", DOORWAY * 2 - 0.1, 2.04, 0.09, DOORWAY - 0.05)], // hinge at x = 0
    roof: [box("thatch", W, 0.26, slope + EAVE, 0, 0, (slope + EAVE) / 2)], // from the ridge down towards +z
    gable: [{ geometry: triangle, material: materials.plaster }],
    chimney: [box("stone", 0.8, 2.6, 0.8)],
    floor: [box("wood", W, 0.06, W, 0, -0.03)],
  };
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
      if (NAMES[front[i]]) put(kind(front[i]), above("front"), compose(x, y, W));
      if (NAMES[back[i]]) put(kind(back[i]), above("back"), compose(x, y, -W, Math.PI));
    }
    for (let i = 0; i < 2; i++) {
      const z = -W + (i + 0.5) * W;
      if (NAMES[left[i]]) put(kind(left[i]), above("side"), compose(-half, y, z, -Math.PI / 2));
      if (NAMES[right[i]]) put(kind(right[i]), above("side"), compose(half, y, z, Math.PI / 2));
    }
  }
  for (let i = 0; i < n; i++) {
    const x = -half + (i + 0.5) * W;
    for (const z of [-W / 2, W / 2]) put("floor", "floor", compose(x, 0.02, z));
    const stretch = 1 + 0.9 / (n * W); // over the gables
    for (const turn of [0, Math.PI]) put("roof", "roof", compose(x * stretch, floors * H + RISE, 0, turn, [stretch, 1, 1], steep));
  }
  for (const s of [-1, 1]) put("gable", "roof", compose(s * half, floors * H, 0, (s * Math.PI) / 2));
  if (chimney !== null) put("chimney", "roof", compose(chimney, floors * H + 1.1, -0.75));
  return out;
}

/** kit: piece -> [{ geometry, material, matrix }]. */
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
        house.step = house.toWorld(x, W + 1.6); // where one stands in front of it
      }
    }
    house.door ??= house.toWorld(0, W);
    return house;
  });

  const turning = new THREE.Matrix4();
  function hang(entry, open) {
    entry.matrix.copy(entry.world).multiply(entry.hinge).multiply(turning.makeRotationY(open * 1.75));
  }
  // ---- Drawing: one instanced mesh for each part of a piece
  const meshes = new Map();
  for (const [piece, entries] of lists) {
    const parts = kit[piece];
    if (!parts) continue;
    meshes.set(piece, parts.map((part) => {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, entries.length);
      mesh.castShadow = piece !== "floor";
      mesh.receiveShadow = true;
      mesh.userData.base = part.matrix ?? new THREE.Matrix4();
      for (let i = 0; i < entries.length; i++) mesh.setColorAt(i, new THREE.Color(1, 1, 1));
      scene.add(mesh);
      return mesh;
    }));
    entries.forEach((entry, i) => (entry.index = i));
  }
  const full = new THREE.Matrix4();
  function show(entry, on) {
    entry.shown = on;
    for (const mesh of meshes.get(entry.piece) ?? []) {
      mesh.setMatrixAt(entry.index, on ? full.multiplyMatrices(entry.matrix, mesh.userData.base) : AWAY);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  for (const house of houses) {
    for (const door of house.doors) hang(door, 0);
    for (const entry of house.pieces) show(entry, true);
  }
  for (const list of meshes.values()) for (const mesh of list) mesh.computeBoundingSphere();

  let inside = null;
  return {
    /** Blackens a house, 0 to 1. Its roof the most. */
    char(house, k) {
      const tint = new THREE.Color();
      for (const entry of house.pieces) {
        const left = 1 - k * (entry.part === "roof" ? 0.86 : 0.6);
        for (const mesh of meshes.get(entry.piece) ?? []) {
          mesh.setColorAt(entry.index, tint.setRGB(left, left * 0.97, left * 0.95));
          mesh.instanceColor.needsUpdate = true;
        }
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
    /** walkers: everybody who opens a door by coming close to it. */
    update(dt, her, walkers = []) {
      // Once in, she is in until she is well out again, so that nothing flickers on the doorstep.
      const now = this.at(her.x, her.z, inside ? 0.35 : -0.3);
      if (now !== inside) {
        for (const house of [inside, now]) if (house) for (const entry of house.pieces) if (["roof", "front"].includes(entry.part)) show(entry, house !== now);
        inside = now;
      }
      for (const house of houses) {
        if (!house.doors.length) continue;
        const near = [her, ...walkers].some((p) => Math.hypot(p.x - house.door.x, p.z - house.door.z) < 2.1);
        const open = THREE.MathUtils.clamp(house.open + (near ? dt * 2.6 : -dt * 1.6), 0, 1);
        if (open === house.open) continue;
        house.open = open;
        for (const door of house.doors) {
          hang(door, THREE.MathUtils.smoothstep(open, 0, 1));
          if (door.shown) show(door, true);
        }
      }
    },
  };
}
