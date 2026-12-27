// Hands that take hold of something: an arm is turned at shoulder and elbow until its hand is where the story wants it, on top of
// whatever the body is doing.
import { Quaternion, Vector3 } from "./babylon.js";
import { clamp } from "./numbers.js";
import { find, turnRound, whereIs } from "./space.js";

const [shoulder, elbow, wrist, goal, a, b, axis] = Array.from({ length: 7 }, () => new Vector3());

export const LEGS = ["UpLeg", "Leg", "Foot"];

/** Turns a joint so that the direction from it to `from` points to `to`. */
function aim(node, at, from, to) {
  from.subtractToRef(at, a).normalize();
  to.subtractToRef(at, b).normalize();
  Vector3.CrossToRef(a, b, axis);
  const long = axis.length();
  if (long < 1e-5) return;
  turnRound(node, axis.scaleInPlace(1 / long), Math.atan2(long, Vector3.Dot(a, b)));
}

/** model: a body with the usual joints. limb: arms, or legs with LEGS. Returns reach(side, at, k): "Left" or "Right", a place in the world, and how firmly, 0 to 1. Call it after the body has moved. */
export function createReach(model, limb = ["Arm", "ForeArm", "Hand"]) {
  const arms = Object.fromEntries(["Left", "Right"].map((side) => [side, limb.map((part) => find(model, new RegExp(`${side}${part}$`)))]));
  return (side, at, k = 1) => {
    if (k <= 0) return;
    const [upper, lower, hand] = arms[side];
    whereIs(upper, shoulder);
    whereIs(lower, elbow);
    whereIs(hand, wrist);
    Vector3.LerpToRef(wrist, at, k, goal);
    const [long, short] = [Vector3.Distance(shoulder, elbow), Vector3.Distance(elbow, wrist)];
    const way = clamp(Vector3.Distance(shoulder, goal), Math.abs(long - short) + 0.01, (long + short) * 0.995);
    // First the elbow bends until the hand is as far away as the place is
    elbow.subtractToRef(shoulder, a).normalize();
    wrist.subtractToRef(elbow, b).normalize();
    Vector3.CrossToRef(a, b, axis);
    if (axis.length() < 1e-3) axis.set(1, 0, 0);
    const now = Math.acos(clamp(Vector3.Dot(a, b), -1, 1));
    const wanted = Math.PI - Math.acos(clamp((long * long + short * short - way * way) / (2 * long * short), -1, 1));
    turnRound(lower, axis.normalize(), wanted - now);
    // Then the whole arm points there
    whereIs(hand, wrist);
    aim(upper, shoulder, wrist, goal);
  };
}

/** Turns the head of a body towards a place, as far as a neck goes. Returns look(at, k). */
export function createLook(model) {
  const joints = [/Neck$/, /Head$/].map((name) => find(model, name));
  const [ahead, side, turned] = [new Vector3(), new Vector3(), new Quaternion()];
  return (at, k = 1) => {
    if (k <= 0) return;
    const [, head] = joints;
    whereIs(head, shoulder);
    model.computeWorldMatrix(true).decompose(undefined, turned);
    Vector3.Forward(true).negateInPlace().rotateByQuaternionToRef(turned, ahead);
    at.subtractToRef(shoulder, goal);
    const yaw = clamp(Math.atan2(ahead.z * goal.x - ahead.x * goal.z, ahead.x * goal.x + ahead.z * goal.z), -1.15, 1.15);
    const pitch = clamp(Math.atan2(goal.y, Math.hypot(goal.x, goal.z)), -0.7, 0.7);
    for (const joint of joints) {
      turnRound(joint, Vector3.UpReadOnly, yaw * k * 0.5);
      side.set(ahead.z, 0, -ahead.x).normalize();
      turnRound(joint, side, -pitch * k * 0.5);
    }
  };
}
