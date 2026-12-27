// Hands that take hold of something: an arm is turned at shoulder and elbow until its hand is where the story wants it, on top of
// whatever the body is doing. Also feet that take real steps, and heads that turn.
import { Quaternion, Vector3 } from "./babylon.js";
import { clamp, smoothstep, wrap } from "./numbers.js";
import { find, turnOf, turnRound, whereIs } from "./space.js";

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

/** Turns a joint in the world so that what looks along x0, y0 looks along x1, y1, all of them unit vectors and the pairs at right angles. */
const [z0, z1, now, wanted, difference] = [new Vector3(), new Vector3(), new Quaternion(), new Quaternion(), new Quaternion()];
function turnTo(node, x0, y0, x1, y1, k) {
  Vector3.CrossToRef(x0, y0, z0);
  Vector3.CrossToRef(x1, y1, z1);
  Quaternion.RotationQuaternionFromAxisToRef(x0, y0, z0, now);
  Quaternion.RotationQuaternionFromAxisToRef(x1, y1, z1, wanted);
  wanted.multiplyToRef(now.conjugateInPlace(), difference);
  if (difference.w < 0) difference.scaleInPlace(-1);
  const angle = 2 * Math.acos(clamp(difference.w, -1, 1));
  if (angle > 1e-4) turnRound(node, axis.set(difference.x, difference.y, difference.z).normalize(), angle * k);
}

/**
 * Hands that close round something. model: a body whose hands have fingers. thick: m from its bones to its palm.
 * Returns hold(side, at, { palm, along, k, curl }): at: what the palm touches; palm: where the palm faces; along: where the fingers point,
 * at a right angle to it; k: how firmly it is there, 0 to 1; curl: rad the fingers are bent. Call it after the body has moved.
 */
export function createHold(model, { thick = 0.03 } = {}) {
  const reach = createReach(model);
  const hands = Object.fromEntries(["Left", "Right"].map((side) => {
    const one = (name) => find(model, new RegExp(`${side}Hand${name}$`));
    const fingers = ["Index", "Middle", "Ring", "Pinky"].map((name) => [1, 2, 3].map((n) => one(name + n)).filter(Boolean)).filter((joints) => joints.length);
    const [hand, thumb] = [one(""), one("Thumb1")];
    // The small girl has one finger and a thumb
    const [first, last] = one("Index1") ? [one("Index1"), one("Pinky1")] : [thumb, one("Middle1")];
    const rest = [thumb, ...fingers.flat()].filter(Boolean).map((joint) => ({ joint, lies: joint.rotationQuaternion.clone() }));
    return [side, { hand, fingers, thumb, rest, first, last, long: 0.8 * Vector3.Distance(whereIs(hand, a), Vector3.Center(whereIs(first, b), whereIs(last, goal))) }];
  }));
  const [forth, across, palmNow, middle, place, bent] = Array.from({ length: 6 }, () => new Vector3());
  /** Where its fingers and its palm look now. */
  function see({ hand, first, last }, side) {
    whereIs(first, across);
    whereIs(last, middle);
    Vector3.CenterToRef(across, middle, forth);
    across.subtractInPlace(middle);
    forth.subtractInPlace(whereIs(hand, middle)).normalize();
    Vector3.CrossToRef(forth, across, palmNow);
    palmNow.scaleInPlace(side === "Left" ? 1 : -1).normalize();
  }
  return (side, at, { palm, along, k = 1, curl = 0, thumb = 0 }) => {
    const one = hands[side];
    if (one.closed) for (const { joint, lies } of one.rest) joint.rotationQuaternion.copyFrom(lies); // no clip moves the fingers
    one.closed = k > 0;
    if (k <= 0) return;
    place.copyFrom(at).addInPlace(bent.copyFrom(along).scaleInPlace(-one.long)).addInPlace(bent.copyFrom(palm).scaleInPlace(-thick));
    reach(side, place, k);
    see(one, side);
    turnTo(one.hand, forth, palmNow, along, palm, k);
    see(one, side);
    Vector3.CrossToRef(forth, palmNow, bent).normalize();
    for (const joints of one.fingers) for (const joint of joints) turnRound(joint, bent, (curl * k) / joints.length);
    if (one.thumb && thumb) turnRound(one.thumb, forth, (side === "Left" ? 1 : -1) * thumb * k);
  };
}

/**
 * Real steps in any direction, also sideways, backwards and under a load: a foot stands still on the ground until the body has gone on, then
 * it is lifted and set down where the body is going. Returns step(dt, k, { back, deep }): k: how much of it is seen, 0 to 1, the rest is
 * what the clip does; back: m the feet stay behind the hips; deep: m the knees bend. Call it when the body has moved.
 */
export function createSteps(model, { wide, stride = 0.2, swing = 0.3, high = 0.09 }) {
  const reach = createReach(model, LEGS);
  const feet = ["Left", "Right"].map((side) => ({ side, node: find(model, new RegExp(`${side}Foot$`)), out: side === "Left" ? wide : -wide, at: new Vector3(), from: new Vector3(), to: new Vector3(), home: new Vector3(), yaw: 0, a: 0, b: 0, t: -1, lies: new Quaternion() }));
  const [last, speed, turned] = [new Vector3(), new Vector3(), new Quaternion()];
  let walking = false;
  return (dt, k, { back = 0, deep = 0 } = {}) => {
    const { position, rotation } = model;
    if (k <= 0) {
      walking = false;
      last.copyFrom(position);
      return;
    }
    const [s, c] = [Math.sin(rotation.y), Math.cos(rotation.y)];
    for (const foot of feet) {
      whereIs(foot.node, foot.home);
      foot.up = foot.home.y; // as high as the ankle is in the clip
      foot.home.set(position.x + foot.out * c - back * s, foot.up, position.z - foot.out * s - back * c);
      turnOf(foot.node, foot.lies);
      if (!walking) {
        whereIs(foot.node, foot.at);
        Object.assign(foot, { yaw: rotation.y, t: -1 });
      }
    }
    if (!walking) last.copyFrom(position);
    walking = true;
    if (dt > 0) {
      position.subtractToRef(last, a).scaleInPlace(1 / dt);
      Vector3.LerpToRef(speed, a, Math.min(1, dt * 12), speed);
      last.copyFrom(position);
    }
    const far = (foot) => Math.hypot(foot.home.x - foot.at.x, foot.home.z - foot.at.z) + 0.25 * Math.abs(wrap(rotation.y - foot.yaw));
    if (feet.every(({ t }) => t < 0)) {
      const [one, other] = feet;
      const next = far(one) > far(other) ? one : other;
      if (far(next) > (speed.length() > 0.15 ? stride : 0.07)) Object.assign(next, { t: 0, a: next.yaw }).from.copyFrom(next.at);
    }
    for (const foot of feet) {
      if (foot.t >= 0) {
        foot.t = Math.min(1, foot.t + dt / swing);
        // It comes down where the body will be in the middle of the next step
        const ahead = swing * (1 - foot.t) + swing * 0.5;
        foot.to.set(foot.home.x + speed.x * ahead, foot.home.y, foot.home.z + speed.z * ahead);
        const way = smoothstep(foot.t, 0, 1);
        Vector3.LerpToRef(foot.from, foot.to, way, foot.at);
        foot.yaw = foot.a + wrap(rotation.y - foot.a) * way;
      }
      foot.lift = foot.t >= 0 ? high * Math.sin(foot.t * Math.PI) ** 1.2 : 0;
      if (foot.t === 1) foot.t = -1;
      foot.at.y = foot.up;
    }
    position.y -= deep * k;
    for (const { side, node, at, lift, lies, yaw } of feet) {
      goal.copyFrom(at).y += lift;
      reach(side, goal.clone(), k);
      // The sole stays flat, and looks where the foot was set down
      Quaternion.RotationAxisToRef(Vector3.UpReadOnly, wrap(yaw - rotation.y) * k, turned);
      const world = turned.multiply(lies);
      node.rotationQuaternion = turnOf(node.parent, now).conjugateInPlace().multiply(world);
    }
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
