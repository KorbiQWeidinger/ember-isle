// The six houses. From outside each is one model of Meshy's. Behind its door lies a room, far away, put together from one kit of
// walls, windows and furniture, each one model and drawn many times. The front of a room is left out, so that one can look in.
import * as THREE from "three";
import { floorAt, ROOMS as FAR } from "./levels.js";
import { FURNITURE, HOUSES, KIT, ROOMS } from "./plan.js";

const { wide: W, thick: T } = KIT;
const NAMES = { w: "wall", W: "wall-window", d: "wall-door" };
const SOLID = { hearth: [0.95, 0.45], table: [0.85, 0.45], bench: [0.8, 0.2], bed: [0.65, 1], barrel: [0.35, 0.35],
  workbench: [1.1, 0.6], "lantern-rack": [0.8, 0.4], counter: [1.2, 0.4], chair: [0.4, 0.35], chest: [0.5, 0.33], millstones: [0.9, 0.5], sacks: [0.6, 0.45], crates: [0.8, 0.5] }; // half of what one cannot walk through
const SNUG = [1.045, 1.01, 1]; // walls go a little into each other, so that no gap is left
const UP = new THREE.Vector3(0, 1, 0);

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

const compose = (x, y, z, turn = 0, size = [1, 1, 1]) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, turn), new THREE.Vector3(...size));

/** kit: piece -> its levels of detail, [{ geometry, material }], the finest first. */
export function createHouses(scene, kit) {
  const walls = []; // { x, z, turn, hx, hz, tall } boxes nobody walks through
  const lists = new Map(); // piece -> [{ matrix, house }], the rooms
  const wall = (house, at, turn, hx, hz, tall = true) => walls.push({ x: at.x, z: at.z, turn, sin: Math.sin(turn), cos: Math.cos(turn), hx, hz, tall, house });

  const houses = HOUSES.map(({ id, model, at: [x, z], turn, half: [hx, hz], door, chimney }, i) => {
    const angle = THREE.MathUtils.degToRad(turn);
    const y = floorAt(x, z);
    const world = compose(x, 0, z, angle);
    const front = (side, ahead) => new THREE.Vector3(side, 0, ahead).applyMatrix4(world);
    const house = { id, x, z, y, turn: angle, half: [hx, hz], door: front(door ?? 0, hz), front };
    if (chimney) house.chimney = front(chimney[0], chimney[2]).setY(y + chimney[1]);
    house.step = front(door ?? 0, hz + 1.3); // where one stands in front of it
    house.out = front(door ?? 0, hz + 2.2); // where one stands after coming out, with room for the camera
    const { geometry, material } = kit[model][0];
    house.mesh = new THREE.Mesh(geometry, material.clone());
    house.mesh.position.set(x, y, z);
    house.mesh.rotation.y = angle;
    house.mesh.castShadow = house.mesh.receiveShadow = true;
    geometry.computeBoundingBox();
    house.high = geometry.boundingBox.max.y;
    scene.add(house.mesh);
    if (door === undefined) {
      // Open in front: only its back and its sides stop her
      wall(house, front(0, -hz + 0.4), angle, hx, 0.4);
      for (const s of [-1, 1]) wall(house, front(s * (hx - 0.3), -0.3), angle, 0.3, hz - 0.3);
    } else wall(house, { x, z }, angle, hx, hz);
    const plan = ROOMS[id];
    if (!plan) return house;

    // ---- Its room
    const room = compose(FAR + 40 + i * 40, 0, 0);
    const inverse = room.clone().invert();
    const local = new THREE.Vector3();
    house.toWorld = (x, z, y = 0) => new THREE.Vector3(x, y, z).applyMatrix4(room);
    house.toLocal = (x, z) => local.set(x, 0, z).applyMatrix4(inverse);
    const n = plan.front.length;
    house.wide = (n * W) / 2;
    house.gap = (plan.front.indexOf("d") + 0.5) * W - house.wide;
    house.hall = house.toWorld(house.gap, W - 1.1); // where one stands after coming in
    const put = (piece, matrix) => lists.set(piece, [...(lists.get(piece) ?? []), { house, matrix: room.clone().multiply(matrix) }]);
    for (let k = 0; k < n; k++) {
      const x = -house.wide + (k + 0.5) * W;
      put(NAMES[plan.back[k]], compose(x, 0, -W, Math.PI, SNUG));
      for (const z of [-W / 2, W / 2]) put("floor", compose(x, 0.02, z));
    }
    for (let k = 0; k < 2; k++) {
      const z = -W + (k + 0.5) * W;
      put(NAMES[plan.left[k]], compose(-house.wide, 0, z, -Math.PI / 2, SNUG));
      put(NAMES[plan.right[k]], compose(house.wide, 0, z, Math.PI / 2, SNUG));
    }
    for (const s of [-1, 1]) {
      wall(house, house.toWorld(0, s * W), 0, house.wide, T / 2 + 0.05);
      wall(house, house.toWorld(s * house.wide, 0), 0, T / 2 + 0.05, W);
    }
    for (const [piece, x, z, way = 0, y = 0] of FURNITURE[id]) {
      const angle = THREE.MathUtils.degToRad(way);
      put(piece, compose(x, y, z, angle));
      // Centre of the logs just behind the stone lip.
      if (piece === "hearth") house.hearth = house.toWorld(x - 0.10 * Math.sin(angle), z - 0.10 * Math.cos(angle), y + 0.4);
      if (!y) wall(house, house.toWorld(x, z), angle, ...(SOLID[piece] ?? [0.4, 0.4]), false);
    }
    return house;
  });

  // ---- Drawing the room she is in: one instanced mesh for each piece
  const meshes = new Map();
  for (const [piece, entries] of lists) {
    const { geometry, material } = kit[piece][0];
    const most = Math.max(...houses.map((house) => entries.filter((e) => e.house === house).length));
    const mesh = new THREE.InstancedMesh(geometry, material, most);
    mesh.castShadow = piece !== "floor";
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
    meshes.set(piece, mesh);
  }
  let inside = null;
  function furnish() {
    for (const [piece, mesh] of meshes) {
      const here = lists.get(piece).filter(({ house }) => house === inside);
      here.forEach(({ matrix }, i) => mesh.setMatrixAt(i, matrix));
      mesh.count = here.length;
      mesh.visible = here.length > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  const was = new THREE.Vector3(NaN);
  return {
    drawn: new Set(meshes.values()),
    shut: false, // nobody gets in
    /** Blackens a house, 0 to 1. */
    char(house, k) {
      house.charred = k > 0;
      house.mesh.material.color.setRGB(1 - k * 0.72, 1 - k * 0.74, 1 - k * 0.76);
      house.mesh.material.emissiveIntensity = 1 - k; // nobody is at home
    },
    houses,
    walls,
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
      was.copy(pos);
    },
    /** The door she is walking through right now: { house, to: the house or null }. heading: where she looks. */
    crossing(her, heading) {
      if (inside) {
        const p = inside.toLocal(her.x, her.z);
        return Math.cos(heading) > 0.35 && p.z > W - 0.62 && Math.abs(p.x - inside.gap) < 1.1 ? { house: inside, to: null } : null;
      }
      const house = houses.find((h) => h.toLocal && Math.hypot(her.x - h.door.x, her.z - h.door.z) < 0.75);
      return house && Math.cos(heading - house.turn) < -0.35 ? { house, to: house } : null;
    },
    update(her) {
      // The story has put her somewhere else: no way through a door
      if (!(was.distanceTo(her) < 1.2)) this.enter(this.at(her.x, her.z));
      was.copy(her);
    },
  };
}
