// Small sums that every part of the game needs.
import { Color3, Vector3 } from "./babylon.js";

export const clamp = (x, low, high) => Math.min(Math.max(x, low), high);
export const lerp = (a, b, k) => a + (b - a) * k;
/** 0 below a, 1 above b, softly in between. */
export const smoothstep = (x, a, b) => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
export const rad = (degrees) => (degrees * Math.PI) / 180;
export const degrees = (rad) => (rad * 180) / Math.PI;
/** An angle between -180 and 180 degrees. */
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** How much of the way to a goal is done in dt seconds, at the same pace however many pictures a second there are. */
export const near = (rate, dt) => 1 - Math.exp(-rate * dt);
export const between = (a, b) => a + (b - a) * Math.random();
/** rad between two directions. */
export const angleBetween = (a, b) => Math.acos(clamp(Vector3.Dot(a, b) / Math.max(a.length() * b.length(), 1e-9), -1, 1));
/** m between two points on the ground. */
export const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** Moves a vector the share k of the way to another. */
export const go = (vector, to, k) => Vector3.LerpToRef(vector, to, k, vector);
/** A colour as painters write it, 0xrrggbb, in the light the graphics card counts with. much: brighter or darker. */
export const colour = (hex, much = 1) => new Color3((hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255).toLinearSpace().scale(much);
/** One more point, so many m along these directions from another: past(at, ahead, 2, across, 1). */
export function past(from, ...steps) {
  const at = from.clone();
  for (let i = 0; i < steps.length; i += 2) steps[i].scaleAndAddToRef(steps[i + 1], at);
  return at;
}
/** A colour between two others, much: brighter or darker. */
export function blend(into, from, to, k, much = 1) {
  Color3.LerpToRef(from, to, k, into);
  return into.scaleToRef(much, into);
}
