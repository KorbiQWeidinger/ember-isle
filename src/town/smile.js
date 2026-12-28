// Oruun has no joints in his face. When he smiles, the corners of his mouth and his cheeks go up and his brows lose their frown: a small
// movement of the points Meshy gave him, before his body moves them.
import { shade, twin, uniform } from "../core/shade.js";
import { meshesOf } from "../core/space.js";

/** Where in his body, as it stands with its arms spread: middle, how far around it, and where it goes. Measures of his model, x to his left. */
const MOVES = [
  { at: [-0.03, 0.722, 0.165], r: 0.036, by: [-0.0147, 0.02205, -0.0063] }, // the corners of the mouth
  { at: [0.052, 0.722, 0.16], r: 0.036, by: [0.0147, 0.02205, -0.0063] },
  { at: [-0.082, 0.694, 0.155], r: 0.06, by: [-0.0105, 0.0357, 0] }, // the ends of his moustache
  { at: [0.1, 0.692, 0.146], r: 0.06, by: [0.0105, 0.0357, 0] },
  { at: [-0.05, 0.785, 0.135], r: 0.042, by: [-0.0042, 0.0147, 0.0105] }, // his cheeks
  { at: [0.072, 0.785, 0.13], r: 0.042, by: [0.0042, 0.0147, 0.0105] },
  { at: [-0.006, 0.852, 0.147], r: 0.034, by: [-0.0042, 0.02415, 0] }, // the inner ends of his brows
  { at: [0.034, 0.852, 0.15], r: 0.034, by: [0.0042, 0.02415, 0] },
];

/** model: his body, as it is loaded. Returns smile(k), 0 to 1. */
export function smiling(model) {
  const much = uniform(0);
  const vec = (v) => `vec3(${v.map((n) => n.toFixed(4)).join(", ")})`;
  const moves = MOVES.map(({ at, r, by }) => `positionUpdated += smiles * ${vec(by)} * (1.0 - smoothstep(0.0, ${r.toFixed(3)}, distance(position, ${vec(at)})));`).join("\n");
  for (const mesh of meshesOf(model)) mesh.material = shade(twin(mesh.material, "smiling"), "smile", { uniforms: { smiles: much }, vertex: { position: moves } });
  return (k) => (much.value = k);
}
