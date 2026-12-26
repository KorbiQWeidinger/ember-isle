// Puts a thing into a hand and closes the fingers around it.
import { Quaternion, Vector3 } from "../core/babylon.js";
import { find, holder, inWorld } from "../core/space.js";

/** Only the fingers of one hand. grip: bone name -> quaternion of the closed fingers; those of this side are used. */
export function createGrip(model, side, grip) {
  const fingers = Object.entries(grip)
    .filter(([name]) => name.includes(`${side}Hand`))
    .map(([name, q]) => ({ bone: find(model, name), closed: Quaternion.FromArray(q).normalize() }))
    .filter((f) => f.bone);
  return {
    /** After the moves have posed her: they open the hand anew every time. */
    close() {
      for (const { bone, closed } of fingers) bone.rotationQuaternion.copyFrom(closed);
    },
  };
}

/**
 * thing: its grip at the origin, pointing up +y. fit: where it was placed by eye, { joint, position, quaternion } from clips.json.
 * grip: as for createGrip().
 */
export function createFitted(model, side, thing, { joint, position, quaternion }, grip = {}) {
  const bone = find(model, joint);
  const size = new Vector3();
  bone.computeWorldMatrix(true).decompose(size);
  const metre = 1 / size.x;
  const group = holder("held", model.getScene(), thing);
  group.parent = bone;
  Vector3.FromArray(position).scaleToRef(metre, group.position);
  group.rotationQuaternion = Quaternion.FromArray(quaternion).normalize();
  group.scaling.setAll(metre);
  return {
    group,
    ...createGrip(model, side, grip),
    /** A point of its shaft, m from the grip, in the world. */
    point: (y, into) => inWorld(group, 0, y, 0, into),
  };
}
