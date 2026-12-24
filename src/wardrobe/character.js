// The one character: one skeleton, one mixer. Clothes are added to it, nothing here is ever replaced.
import * as THREE from "three";

const FADE = 0.35; // seconds from one move to the next
const QUICK = 0.15; // into a jump and out of it
const NOTHING = new THREE.MeshBasicMaterial({ visible: false });

/** Sorts the triangles so that each region is one group that can be hidden. Only the copy in memory changes, not the file. */
function splitIntoRegions(mesh, map) {
  const { geometry } = mesh;
  const old = geometry.index.array;
  if (old.length / 3 !== map.triangles || geometry.attributes.position.count !== map.vertices || crc32(old) !== map.indexCrc32) {
    throw new Error("The regions file was made for another version of the body. Run tools/heroine/export.py again.");
  }
  const regionOf = new Uint8Array(map.triangles); // 0 = always visible
  const names = Object.keys(map.regions);
  names.forEach((name, r) => {
    const runs = map.regions[name];
    for (let i = 0; i < runs.length; i += 2) regionOf.fill(r + 1, runs[i], runs[i] + runs[i + 1]);
  });

  const sorted = new old.constructor(old.length);
  geometry.clearGroups();
  let to = 0;
  for (let r = 0; r <= names.length; r++) {
    const start = to;
    for (let t = 0; t < map.triangles; t++) {
      if (regionOf[t] !== r) continue;
      sorted.set(old.subarray(t * 3, t * 3 + 3), to);
      to += 3;
    }
    geometry.addGroup(start, to - start, r);
  }
  geometry.setIndex(new THREE.BufferAttribute(sorted, 1));

  const skin = mesh.material;
  mesh.material = [skin, ...names.map(() => skin)];
  return (hidden) => names.forEach((name, r) => (mesh.material[r + 1] = hidden.has(name) ? NOTHING : skin));
}

/** Same checksum as zlib's, over the triangle list written as 32-bit numbers. */
function crc32(index) {
  const bytes = new Uint8Array(Uint32Array.from(index).buffer);
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}

/** The A pose her skeleton was bound in, as a clip that stands still. */
function restClip({ bones, boneInverses }) {
  const world = boneInverses.map((inverse) => inverse.clone().invert());
  const [at, turn, size] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
  const tracks = bones.flatMap((bone, i) => {
    const parent = bones.indexOf(bone.parent);
    const local = parent < 0 ? world[i] : boneInverses[parent].clone().multiply(world[i]);
    local.decompose(at, turn, size);
    return [
      new THREE.VectorKeyframeTrack(`${bone.name}.position`, [0], at.toArray()),
      new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, [0], turn.toArray()),
      new THREE.VectorKeyframeTrack(`${bone.name}.scale`, [0], size.toArray()),
    ];
  });
  return new THREE.AnimationClip("A pose", 1, tracks);
}

export async function loadCharacter(loader, body) {
  const [gltf, regions] = await Promise.all([
    loader.loadAsync(body.asset),
    fetch(body.regions).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${body.regions}: ${r.status}`)))),
  ]);
  // Her body, and what never comes off: the hair band is a mesh of its own on the same joints.
  const parts = [];
  gltf.scene.traverse((o) => {
    if (o.isSkinnedMesh) parts.push(o);
  });
  for (const part of parts) {
    part.castShadow = part.receiveShadow = true;
    part.frustumCulled = false; // its box does not follow the moves
  }
  const mesh = parts.find((part) => part.name === "Heroine");

  const mixer = new THREE.AnimationMixer(gltf.scene);
  const actions = Object.fromEntries(
    Object.entries(body.moves).map(([name, clip]) => [name, mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, clip))]),
  );
  const rest = mixer.clipAction(restClip(mesh.skeleton));
  const all = [rest, ...Object.values(actions)];
  let move = "idle";
  let posing = false;
  let fade = FADE;
  all.forEach((action) => action.setEffectiveWeight(action === actions[move] ? 1 : 0).play());

  return {
    id: body.id,
    rig: body.rig,
    root: gltf.scene,
    mesh,
    skeleton: mesh.skeleton,
    mixer,
    actions,
    clips: gltf.animations,
    hideRegions: splitIntoRegions(mesh, regions),
    get move() {
      return move;
    },
    set move(next) {
      if (next === move) return;
      if (!actions[next].getEffectiveWeight()) actions[next].time = 0;
      fade = next === "jump" || move === "jump" ? QUICK : FADE;
      move = next;
    },
    /** While she poses, her move goes on unseen, so that she picks it up again where it would be by then. */
    get posing() {
      return posing;
    },
    set posing(on) {
      posing = on;
      fade = FADE;
    },
    update(seconds) {
      const shown = posing ? rest : actions[move];
      const before = shown.getEffectiveWeight();
      const weight = Math.min(before + seconds / fade, 1);
      // The others share what is left, so that the weights always add up to 1.
      for (const action of all) if (action !== shown) action.setEffectiveWeight(weight === 1 ? 0 : (action.getEffectiveWeight() * (1 - weight)) / (1 - before));
      shown.setEffectiveWeight(weight);
      mixer.update(seconds);
    },
  };
}
