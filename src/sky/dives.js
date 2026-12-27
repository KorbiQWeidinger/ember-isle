/** The dives, from the moment somebody has chosen: when it folds its wings and when all is white, s. How deep it has gone by then, m. */
export const DIVES = {
  opening: { fold: 0.35, white: 4.2, deep: 82 },
  home: { fold: 0.2, white: 2.4, deep: 52 },
};
/**
 * How the camera sees the bird while it falls through the white, from the bird: to its left, up, ahead, by its size. The flight ends like
 * this and the world begins like this, so that nobody sees where the one goes over into the other.
 */
export const FALL = { from: [0.2, 2.15, -1.35], at: [0, -0.15, 0.42], fov: 48 };
/** How much wider it sees on a screen that stands upright. */
export const TALL = 1.26;
