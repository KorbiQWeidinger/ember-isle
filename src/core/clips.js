// The moves of a character, as Babylon's animation groups, and new ones put together from those that are recorded.
import { Animation, AnimationGroup } from "./babylon.js";

export const RATE = 60; // frames a second, as the loader counts them
const TURN = "rotationQuaternion";

export const lengthOf = (clip) => clip.to / RATE;
/** Is it a track of these joints? */
export const moves = (pattern) => ({ target }) => pattern.test(target.name);

function track({ animation, target }, change) {
  const { name, targetProperty, dataType } = animation;
  const copy = new Animation(name, targetProperty, RATE, dataType, Animation.ANIMATIONLOOPMODE_CYCLE);
  copy.setKeys(animation.getKeys().map(change));
  return { animation: copy, target };
}
export function clipOf(name, scene, tracks) {
  const clip = new AnimationGroup(name, scene);
  for (const { animation, target } of tracks) clip.addTargetedAnimation(animation, target);
  return clip;
}
/** The same moves for another model with the same joints. */
export function lent(clip, name, nodes) {
  const tracks = clip.targetedAnimations.map(({ animation, target }) => ({ animation, target: nodes.get(target.name) }));
  return clipOf(name, clip.getScene(), tracks.filter(({ target }) => target));
}
/** The same tracks, slower or faster, so that they last as long as another move. */
export const lasting = (tracks, before, after) => tracks.map((one) => track(one, ({ frame, value }) => ({ frame: (frame * after) / before, value })));

/** Leaves out the up and down of the hips above standing height: in the air the game moves her itself. */
export function onTheSpot(clip, standing) {
  for (const { animation, target } of clip.targetedAnimations) {
    if (animation.targetProperty === "position" && /Hips$/.test(target.name)) for (const { value } of animation.getKeys()) value.y = Math.min(value.y, standing);
  }
  return clip;
}
/** The same move from its end to its beginning. */
export function backwards(clip, name) {
  const { to } = clip;
  const tracks = clip.targetedAnimations.map((one) => track(one, (key) => key));
  for (const { animation } of tracks) animation.setKeys(animation.getKeys().map(({ frame, value }) => ({ frame: to - frame, value })).reverse());
  return clipOf(name, clip.getScene(), tracks);
}

/** Leaves out what never moves in any of these clips, such as the size of every joint: less to count in every picture. */
export function thin(clips) {
  const busy = new Set();
  const key = ({ animation, target }) => `${target.uniqueId} ${animation.targetProperty}`;
  const same = (a, b) => ["x", "y", "z", "w"].every((axis) => Math.abs((a[axis] ?? 0) - (b[axis] ?? 0)) < 1e-5);
  for (const clip of clips) for (const one of clip.targetedAnimations) {
    if (!busy.has(key(one)) && one.animation.getKeys().some(({ value }) => !same(value, one.target[one.animation.targetProperty]))) busy.add(key(one));
  }
  return clips.map((clip) => {
    const slim = clipOf(clip.name, clip.getScene(), clip.targetedAnimations.filter((one) => busy.has(key(one))));
    slim.normalize(0, clip.to);
    return slim;
  });
}
/** Does a joint have a track of its own? */
export const turns = (clip, node) => clip.targetedAnimations.some(({ target, animation }) => target === node && animation.targetProperty === TURN);
