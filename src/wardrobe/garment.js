// Puts a loaded garment on the character's own skeleton.
import * as THREE from "three";

const TOLERANCE = 0.0005; // metres a point of the cloth may be off because the two bind poses differ

const parentName = (bone) => (bone.parent?.isBone ? bone.parent.name : null);

/**
 * Finds the live bone for every joint that carries cloth and checks that it is really the same one: same name, same
 * parent, and a bind pose that puts every point of the cloth where the garment's own would.
 */
function matchJoints(garment, skeleton) {
  const { bones, boneInverses } = garment.skeleton;
  const { position, skinIndex, skinWeight } = garment.geometry.attributes;
  const match = new Map(); // joint number in the garment -> bone number in the character
  const mine = new THREE.Vector3();
  const live = new THREE.Vector3();
  let drift = 0;

  for (let v = 0; v < position.count; v++) {
    for (let k = 0; k < 4; k++) {
      if (!skinWeight.getComponent(v, k)) continue;
      const joint = skinIndex.getComponent(v, k);
      if (!match.has(joint)) {
        const bone = bones[joint];
        const found = skeleton.bones.findIndex((b) => b.name === bone.name);
        if (found < 0) throw new Error(`The character has no bone "${bone.name}"`);
        if (parentName(bone) !== parentName(skeleton.bones[found])) throw new Error(`Bone "${bone.name}" hangs on another parent`);
        match.set(joint, found);
      }
      mine.fromBufferAttribute(position, v).applyMatrix4(boneInverses[joint]);
      live.fromBufferAttribute(position, v).applyMatrix4(skeleton.boneInverses[match.get(joint)]);
      drift = Math.max(drift, mine.distanceTo(live));
    }
  }
  if (!(drift <= TOLERANCE)) throw new Error(`Bind poses differ by ${(drift * 1000).toFixed(2)} mm`);
  return { match, drift };
}

/** Returns a mesh that moves with the character's skeleton. The joints from the file are dropped. */
export function fitGarment(gltf, character) {
  const found = [];
  gltf.scene.traverse((o) => {
    if (o.isSkinnedMesh) found.push(o);
  });
  if (found.length !== 1 || gltf.animations.length) throw new Error("A garment file holds one skinned mesh and no animations");
  const [source] = found;
  const { match, drift } = matchJoints(source, character.skeleton);

  const { geometry } = source;
  const { skinIndex, skinWeight } = geometry.attributes;
  const joints = new Uint16Array(skinIndex.count * 4); // renumbered to the character's order; the weights stay
  for (let v = 0; v < skinIndex.count; v++) {
    for (let k = 0; k < 4; k++) {
      if (skinWeight.getComponent(v, k)) joints[v * 4 + k] = match.get(skinIndex.getComponent(v, k));
    }
  }
  geometry.setAttribute("skinIndex", new THREE.BufferAttribute(joints, 4));

  const garment = new THREE.SkinnedMesh(geometry, source.material);
  garment.name = source.name;
  garment.castShadow = garment.receiveShadow = true;
  garment.frustumCulled = false;
  garment.bind(character.skeleton, character.mesh.bindMatrix);
  garment.userData = { joints: match.size, drift };
  return garment;
}
