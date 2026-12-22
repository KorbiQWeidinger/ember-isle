// Cuts his mouth open under the moustache, puts teeth, a tongue and a dark inside behind it, and adds a jaw bone that
// takes the lower lip, the chin and the beard along. Turning the bone "jaw" around its X axis opens the mouth.
// node mouth.mjs in.glb out.glb   (after `resample`, before `meshopt`; metres here are the model's own units)
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";

const LIPS = [[-0.0386, 0.7454], [-0.031, 0.7487], [-0.019, 0.7514], [-0.004, 0.7523], [0.01, 0.7523], [0.0246, 0.7509], [0.0366, 0.748], [0.0487, 0.7434], [0.054, 0.7405]];
const HINGE = [0.006, 0.775, 0.045]; // below his ears
const CORNER = 0.03; // how softly his cheeks follow at the corners of the mouth
const BACK = 0.095; // z of the back of the mouth

const LIP = [0.36, 0.13, 0.1]; // linear colours
const FLESH = [0.2, 0.045, 0.04];
const DARK = [0.03, 0.007, 0.007];
const TOOTH = [0.36, 0.29, 0.19];
const GAP = [0.13, 0.085, 0.05];
const TONGUE = [0.3, 0.08, 0.07];

const [, , source, target] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(source);
const root = doc.getRoot();
const buffer = root.listBuffers()[0];
const mesh = root.listMeshes()[0];
const face = mesh.listPrimitives()[0];
const skin = root.listSkins()[0];

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x, a, b) => ((t) => t * t * (3 - 2 * t))(clamp((x - a) / (b - a)));
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const unit = (v) => v.map((x) => x / (Math.hypot(...v) || 1));

const [LEFT, RIGHT] = [LIPS[0][0], LIPS.at(-1)[0]];
/** Height of the line between his lips, level beyond the corners. */
function line(x) {
  if (x <= LEFT) return LIPS[0][1];
  for (let i = 1; i < LIPS.length; i++) {
    const [[x0, y0], [x1, y1]] = [LIPS[i - 1], LIPS[i]];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return LIPS.at(-1)[1];
}

// ---- the vertices as plain lists: position, normal, uv, bones, weights
const names = ["POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0"];
const accessors = names.map((n) => face.getAttribute(n));
let vertices = Array.from({ length: accessors[0].getCount() }, (_, i) => accessors.map((a) => a.getElement(i, [])));
let triangles = [];
{
  const index = face.getIndices().getArray();
  for (let i = 0; i < index.length; i += 3) triangles.push([index[i], index[i + 1], index[i + 2]]);
}

function between(i, j, t) {
  const [a, b] = [vertices[i], vertices[j]];
  const bones = new Map();
  for (const [v, share] of [[a, 1 - t], [b, t]]) v[3].forEach((bone, k) => bones.set(bone, (bones.get(bone) ?? 0) + v[4][k] * share));
  const top = strongest(bones);
  vertices.push([mix(a[0], b[0], t), unit(mix(a[1], b[1], t)), mix(a[2], b[2], t), top.map((x) => x[0]), top.map((x) => x[1])]);
  return vertices.length - 1;
}
function strongest(bones) {
  const top = [...bones].filter((x) => x[1] > 0).sort((p, q) => q[1] - p[1]).slice(0, 4);
  while (top.length < 4) top.push([0, 0]);
  const sum = top.reduce((s, x) => s + x[1], 0);
  return top.map(([bone, w]) => [bone, w / sum]);
}

/** Splits every edge for which `where(p, q)` gives a share, on both sides of it alike, so that no gaps open. */
function split(where) {
  const made = new Map();
  const onEdge = (i, j) => {
    // The same end first, whichever triangle asks and also across a seam in the texture.
    const [p, q] = [vertices[i][0], vertices[j][0]];
    const turned = p[0] - q[0] || p[1] - q[1] || p[2] - q[2];
    const [a, b] = turned > 0 ? [j, i] : [i, j];
    const key = `${a},${b}`;
    if (!made.has(key)) {
      const t = where(vertices[a][0], vertices[b][0]);
      made.set(key, t === null ? null : between(a, b, t));
    }
    return made.get(key);
  };
  const out = [];
  for (const [a, b, c] of triangles) {
    const m = [onEdge(a, b), onEdge(b, c), onEdge(c, a)];
    const n = m.filter((x) => x !== null).length;
    if (n === 0) out.push([a, b, c]);
    else if (n === 3) out.push([a, m[0], m[2]], [m[0], b, m[1]], [m[2], m[1], c], [m[0], m[1], m[2]]);
    else {
      // Turn the triangle until the first edge is split, and with two, the edge without a split comes last.
      let [v, e] = [[a, b, c], m];
      while (e[0] === null || (n === 2 && e[1] === null)) [v, e] = [[v[1], v[2], v[0]], [e[1], e[2], e[0]]];
      if (n === 1) out.push([v[0], e[0], v[2]], [e[0], v[1], v[2]]);
      else out.push([e[0], v[1], e[1]], [v[0], e[0], e[1]], [v[0], e[1], v[2]]);
    }
  }
  triangles = out;
  return [...made.values()].filter((x) => x !== null);
}

// ---- finer around the lips, then along the line between them
const middle = (LEFT + RIGHT) / 2;
for (const [size, longest] of [[1.5, 0.009], [1.25, 0.005], [1.12, 0.0032]])
  split((p, q) => {
    const [x, y, z] = mix(p, q, 0.5);
    const near = Math.hypot((x - middle) / (RIGHT - middle), (y - line(x)) / 0.022) < size && z > 0.115;
    return near && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > longest ? 0.5 : null;
  });

const above = (p) => p[1] - line(p[0]);
const cut = split((p, q) => {
  if (p[2] < 0.115 || q[2] < 0.115 || above(p) > 0 === above(q) > 0) return null;
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 30; i++) {
    const t = (lo + hi) / 2;
    if (above(mix(p, q, t)) > 0 === above(p) > 0) lo = t;
    else hi = t;
  }
  const x = mix(p, q, lo)[0];
  return x > LEFT && x < RIGHT ? lo : null;
});
const where = (i) => vertices[i][0].map((x) => x.toFixed(6)).join();
const places = new Map(); // place -> the vertices there, from left to right
for (const i of cut.sort((i, j) => vertices[i][0][0] - vertices[j][0][0])) places.set(where(i), [...(places.get(where(i)) ?? []), i]);
const seam = [...places.values()];
const lower = new Map();
for (const same of seam.slice(1, -1))
  for (const i of same) {
    vertices.push(vertices[i].map((a) => [...a]));
    lower.set(i, vertices.length - 1);
  }
for (const t of triangles) {
  if (!t.some((i) => lower.has(i))) continue;
  // The corner farthest from the line tells the side.
  const side = t.map((i) => above(vertices[i][0])).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
  if (side < 0) t.forEach((i, k) => (t[k] = lower.get(i) ?? i));
}
const isLower = new Set(lower.values());

// ---- the jaw bone
const joints = skin.listJoints();
const JAW = joints.length;
const headAt = joints.findIndex((j) => /Head$/.test(j.getName()));
const binds = skin.getInverseBindMatrices();
const headBind = binds.getElement(headAt, []);
// Its place seen from the head: its axes are those of the model, so that X is the axis of the hinge.
const h = headBind;
const scale = Math.hypot(h[0], h[1], h[2]);
const local = [0, 1, 2].map((k) => h[k] * HINGE[0] + h[4 + k] * HINGE[1] + h[8 + k] * HINGE[2] + h[12 + k]);
const r = (row, col) => h[col * 4 + row] / scale;
const jaw = doc.createNode("jaw").setTranslation(local).setRotation(quaternion(r)).setScale([scale, scale, scale]);
joints[headAt].addChild(jaw);
skin.addJoint(jaw);
const allBinds = new Float32Array((JAW + 1) * 16);
allBinds.set(binds.getArray());
allBinds.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -HINGE[0], -HINGE[1], -HINGE[2], 1], JAW * 16);
binds.setArray(allBinds);

function quaternion(m) {
  const w = Math.sqrt(Math.max(0, 1 + m(0, 0) + m(1, 1) + m(2, 2))) / 2;
  if (w < 1e-3) throw new Error("the head is upside down");
  return unit([(m(2, 1) - m(1, 2)) / (4 * w), (m(0, 2) - m(2, 0)) / (4 * w), (m(1, 0) - m(0, 1)) / (4 * w), w]);
}

/** How far a point of his face follows the jaw. */
function follow([x, y, z], under) {
  const down = line(x) - y;
  const u = Math.abs(x - middle) / (RIGHT - middle);
  const soft = CORNER + 0.03 * smooth(u, 1, 2);
  const cheek = smooth(down, -0.4 * soft, soft);
  const lips = 1 - Math.min(1, u) ** 4;
  const w = under ? cheek + (1 - cheek) * lips : cheek * (1 - lips);
  const beard = 1 - 0.55 * smooth(-y, -0.7, -0.6) - 0.45 * smooth(-y, -0.6, -0.5);
  return w * beard * smooth(z, 0.045, 0.11) * (1 - smooth(Math.abs(x - middle), 0.07, 0.115));
}
vertices.forEach((v, i) => {
  const w = follow(v[0], isLower.has(i) || (!lower.has(i) && above(v[0]) < 0));
  if (w < 0.004) return;
  const bones = new Map(v[3].map((bone, k) => [bone, 0]));
  v[3].forEach((bone, k) => bones.set(bone, bones.get(bone) + v[4][k] * (1 - w)));
  const rest = [...bones].sort((p, q) => q[1] - p[1]).slice(0, 3);
  const sum = rest.reduce((s, x) => s + x[1], 0) || 1;
  const top = strongest(new Map([[JAW, w], ...rest.map(([bone, b]) => [bone, (b / sum) * (1 - w)])]));
  [v[3], v[4]] = [top.map((x) => x[0]), top.map((x) => x[1])];
});

// ---- inside the mouth: a bag from lip to lip, teeth and a tongue. [position, colour, share of the jaw]
const inside = [];
const insideTriangles = [];
function grid(rows) {
  const first = inside.length;
  const n = rows[0].length;
  inside.push(...rows.flat());
  for (let i = 0; i + 1 < rows.length; i++)
    for (let k = 0; k + 1 < n; k++) {
      const a = first + i * n + k;
      insideTriangles.push([a, a + n, a + 1], [a + 1, a + n, a + n + 1]);
    }
}
const share = (i) => vertices[i][3].reduce((s, bone, k) => s + (bone === JAW ? vertices[i][4][k] : 0), 0);
{
  const rows = Array.from({ length: 9 }, () => []);
  for (const [i] of seam) {
    const [x, y, z] = vertices[i][0];
    const [top, bottom] = [share(i), share(lower.get(i) ?? i)];
    const u = 1 - Math.abs((x - middle) / (RIGHT - middle)) ** 2; // the bag closes towards the corners
    const deep = (d) => z - (z - BACK) * d * (0.25 + 0.75 * u);
    const xs = (d) => middle + (x - middle) * (1 - 0.25 * d);
    rows[0].push([[x, y, z], LIP, top]);
    rows[1].push([[x, y + 0.001 * u, z - 0.004], LIP, top]);
    rows[2].push([[xs(0.2), y + 0.011 * u, deep(0.3)], FLESH, top]);
    rows[3].push([[xs(0.8), y + 0.016 * u, deep(0.8)], DARK, top]);
    rows[4].push([[xs(1), y, deep(1)], DARK, (top + bottom) / 2]);
    rows[5].push([[xs(0.8), y - 0.018 * u, deep(0.8)], DARK, bottom]);
    rows[6].push([[xs(0.2), y - 0.014 * u, deep(0.35)], FLESH, bottom]);
    rows[7].push([[x, y - 0.002 * u, z - 0.005], LIP, bottom]);
    rows[8].push([[x, y, z], LIP, bottom]);
  }
  grid(rows);
}
/** A row of teeth on an arch: `edge` is the height of the cutting edge, `gum` where they begin. */
function teeth(count, width, front, edge, gum, jawShare) {
  for (let n = 0; n < count; n++) {
    const from = (n - count / 2) * width;
    const rows = [];
    for (const [t, back, tone] of [[0, 0.003, 0.8], [0, 0.0006, 1], [0.25, 0, 1], [1, 0.0005, 0.55]])
      rows.push([0, 0.12, 0.5, 0.88, 1].map((s, k) => {
        const x = from + s * width;
        const side = k === 0 || k === 4;
        const round = t === 0 && side ? 0.0012 * Math.sign(gum - edge) : 0;
        const colour = side ? GAP : TOOTH.map((c) => c * tone * (1 - 0.6 * Math.abs(x) / 0.03));
        return [[middle + x, edge + (gum - edge) * t + round, front - 24 * x * x - back - (side ? 0.0014 : 0)], colour, jawShare];
      }));
    grid(gum > edge ? rows.reverse() : rows);
  }
}
teeth(12, 0.0062, 0.1475, 0.7455, 0.757, 0);
teeth(10, 0.0052, 0.1435, 0.7455, 0.732, 1);
{
  const rows = [];
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * Math.PI * 0.62; // from the tip up and back
    rows.push(Array.from({ length: 9 }, (_, k) => {
      const s = (k / 8) * 2 - 1;
      const arch = Math.sqrt(1 - s * s * 0.999);
      const z = 0.114 + 0.022 * Math.cos(a) * arch;
      return [[middle + s * 0.017, 0.735 + 0.0085 * Math.sin(a) * arch - (Math.abs(s) < 0.1 ? 0.0008 : 0), z], mix(DARK, TONGUE, smooth(z, 0.1, 0.13)), 1];
    }));
  }
  grid(rows.reverse());
}
const insideNormals = inside.map(() => [0, 0, 0]);
for (const t of insideTriangles) {
  const [a, b, c] = t.map((i) => inside[i][0]);
  const [u, v] = [b.map((x, k) => x - a[k]), c.map((x, k) => x - a[k])];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  for (const i of t) n.forEach((x, k) => (insideNormals[i][k] += x));
}

// ---- back into the file
const list = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
names.forEach((_, n) => {
  const From = accessors[n].getArray().constructor;
  accessors[n].setArray((n === 3 ? Uint8Array : From).from(vertices.flatMap((v) => v[n])));
});
face.getIndices().setArray(Uint32Array.from(triangles.flat()));
mesh.addPrimitive(
  doc.createPrimitive()
    .setAttribute("POSITION", list("VEC3", Float32Array.from(inside.flatMap((v) => v[0]))))
    .setAttribute("NORMAL", list("VEC3", Float32Array.from(insideNormals.flatMap(unit))))
    .setAttribute("COLOR_0", list("VEC3", Float32Array.from(inside.flatMap((v) => v[1]))))
    .setAttribute("JOINTS_0", list("VEC4", Uint8Array.from(inside.flatMap(() => [headAt, JAW, 0, 0]))))
    .setAttribute("WEIGHTS_0", list("VEC4", Float32Array.from(inside.flatMap((v) => [1 - v[2], v[2], 0, 0]))))
    .setIndices(list("SCALAR", Uint16Array.from(insideTriangles.flat())))
    .setMaterial(doc.createMaterial("mouth").setRoughnessFactor(1).setDoubleSided(true).setMetallicFactor(0)),
);
await io.write(target, doc);
console.log(`${triangles.length} + ${insideTriangles.length} triangles, ${seam.length} points along the lips`);
