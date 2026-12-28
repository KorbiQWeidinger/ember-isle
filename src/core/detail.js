// How finely things are drawn. What is far away needs fewer triangles than what is near, and what is out of sight needs none.
// The coarser levels are left-overs of Meshy's own triangles: every corner that stays lies where it was, and none is off by more than a pixel or two.
import { MeshoptSimplifier } from "meshoptimizer/simplifier";
import { Frustum, Vector3 } from "./babylon.js";
import { crowd, sibling } from "./space.js";

const PIXEL = 1 / 2100; // rad, about one pixel of a large screen: faces are looked at closely
const ROUGH = 1 / 600; // the same for rocks, walls and other things that nobody knows by heart
const TURNED = 0.06; // rad and m the camera may move before what it sees is chosen anew
const BROAD = 1; // m, how near its hands and face may be before its middle is
const MARGIN = 0.12; // so much more than it sees is there meanwhile

/** Has to be there before anything here is used. */
export const detailReady = MeshoptSimplifier.ready;

/** How many metres of a surface its whole picture covers, so that a shift of the picture counts like one of the shape. */
function metres(at, uvs, corners) {
  let [real, flat] = [0, 0];
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < corners.length; i += 3) {
    const [p, q, r] = corners.subarray(i, i + 3);
    [a, b, c].forEach((v, j) => Vector3.FromArrayToRef(at, corners[i + j] * 3, v));
    real += Vector3.Cross(b.subtractInPlace(a), c.subtractInPlace(a)).length();
    flat += Math.abs((uvs[q * 2] - uvs[p * 2]) * (uvs[r * 2 + 1] - uvs[p * 2 + 1]) - (uvs[r * 2] - uvs[p * 2]) * (uvs[q * 2 + 1] - uvs[p * 2 + 1]));
  }
  return flat ? Math.sqrt(real / flat) : 0;
}

/** The triangles of a mesh, and after them the same with fewer: { corners, levels: [{ start, count, off: m }] }. off: how far each may be from Meshy's shape. picture: it has one that must not shift. seams: they stay as they are. round: m that a wholly turned normal counts for at least. */
function coarser(mesh, offs, { picture = true, seams = false, round = 0 } = {}) {
  const at = new Float32Array(mesh.getVerticesData("position"));
  const normals = mesh.getVerticesData("normal");
  const uvs = picture ? mesh.getVerticesData("uv") : null;
  const more = Float32Array.from({ length: (at.length / 3) * 5 }, (_, i) => (i % 5 < 3 ? normals[Math.floor(i / 5) * 3 + (i % 5)] : (uvs?.[Math.floor(i / 5) * 2 + (i % 5) - 3] ?? 0)));
  const all = [new Uint32Array(mesh.getIndices())];
  const levels = [{ start: 0, count: all[0].length, off: 0 }];
  const painted = uvs ? metres(at, uvs, all[0]) : 0;
  for (const off of offs) {
    const last = all.at(-1);
    const bent = Math.max(off, round);
    const [fewer] = MeshoptSimplifier.simplifyWithAttributes(last, at, 3, more, 5, [bent, bent, bent, painted, painted], null, 0, off, seams ? ["ErrorAbsolute"] : ["ErrorAbsolute", "Permissive", "RegularizeLight"]);
    if (!fewer.length || fewer.length > last.length * 0.8) continue; // not worth a level
    levels.push({ start: levels.at(-1).start + levels.at(-1).count, count: fewer.length, off });
    all.push(fewer);
  }
  const corners = new Uint32Array(levels.reduce((sum, { count }) => sum + count, 0));
  all.forEach((list, i) => corners.set(list, levels[i].start));
  return { corners, levels };
}
/** Which of its levels a mesh is drawn with from now on. */
function pick(mesh, { start, count }) {
  const [part] = mesh.subMeshes;
  [part.indexStart, part.indexCount] = [start, count];
}
const coarseEnough = (levels, away) => levels.findLastIndex(({ off }) => off <= away * PIXEL);

/** Gives a body coarser levels. Its copies have them too. rest(): see breath.js. */
async function slim(meshes, rest, offs = [0.0012, 0.004, 0.012]) {
  for (const mesh of meshes) {
    const { geometry } = mesh;
    if (geometry.levels || mesh.subMeshes.length !== 1) continue;
    await rest();
    const { corners, levels } = coarser(mesh, offs, { seams: true, round: 0.02 }); // or skin and scales would tear when they move
    geometry.levels = levels;
    const [whole] = levels;
    geometry.getTotalIndices = () => whole.count; // whoever does not ask for a level gets all of Meshy's triangles, once
    geometry.setIndices(corners, mesh.getTotalVertices());
    pick(mesh, whole);
  }
}
/** Leaves out for good what nobody would miss. off: m its shape may change. */
export function thinOut(mesh, off) {
  const { corners, levels } = coarser(mesh, [off], { picture: false, seams: true });
  const { start, count } = levels.at(-1);
  mesh.setIndices(corners.slice(start, start + count));
}

/** What moves by itself, such as people: { add, slim, update }. */
export function createBodies() {
  const bodies = [];
  return {
    add(meshes) {
      bodies.push(...meshes.filter((mesh) => mesh.skeleton && mesh.geometry));
    },
    /** Once everybody is dressed. */
    slim: (rest) => slim(bodies, rest),
    /** Before every picture. */
    update(camera) {
      for (const mesh of bodies) {
        if (!mesh.geometry?.levels || !mesh.isEnabled()) continue;
        const { levels } = mesh.geometry;
        const joint = mesh.skeleton?.bones[0]?.getTransformNode() ?? mesh;
        pick(mesh, levels[coarseEnough(levels, Math.max(0, Vector3.Distance(joint.getAbsolutePosition(), camera.globalPosition) - BROAD))]);
      }
    },
  };
}

/** The same pattern gets its levels only once. */
const known = new WeakMap();
function levelsOf(pattern, offs) {
  if (!known.has(pattern)) {
    const { corners, levels } = coarser(pattern, offs);
    const buffer = pattern.getScene().getEngine().createIndexBuffer(corners, undefined, "levels");
    known.set(pattern, { buffer, levels });
  }
  return known.get(pattern);
}

/**
 * One piece in many places that stay where they are. Only the places the camera sees are drawn, each as finely as it needs to be.
 * patterns: the piece, or its own levels, the finest first: [{ mesh, from: m }]. places: [Matrix]. tints: a colour for each, or none.
 * most: m from which on nothing of it is drawn, may be changed later.
 */
export function strew(patterns, places, { tints = null, most = Infinity, offs = [0.012, 0.03, 0.08] } = {}) {
  const levels = [];
  for (const { mesh, from } of patterns) {
    if (patterns.length > 1) levels.push({ set: crowd(sibling(mesh), places.length, Boolean(tints)), from });
    else {
      const { buffer, levels: own } = levelsOf(mesh, offs);
      for (const level of own) {
        const one = sibling(mesh, mesh.name, { buffer, ...level });
        levels.push({ set: crowd(one, places.length, Boolean(tints)), from: level.off / ROUGH });
      }
    }
  }
  patterns[0].mesh.refreshBoundingInfo(); // it may have been scaled since it was loaded, and what is thought too small vanishes
  const { centerWorld, radiusWorld } = patterns[0].mesh.getBoundingInfo().boundingSphere;
  const scale = new Vector3();
  const spots = places.map((matrix, i) => {
    matrix.decompose(scale);
    const size = Math.max(scale.x, scale.y, scale.z);
    return { matrix, tint: tints?.[i], at: Vector3.TransformCoordinates(centerWorld, matrix), r: radiusWorld * size, size };
  });
  return {
    most,
    meshes: levels.map(({ set }) => set.mesh),
    /** sees: { planes, eye }, see createStrewn. */
    choose({ planes, eye }) {
      for (const { matrix, tint, at, r, size } of spots) {
        const away = Vector3.Distance(at, eye) - r;
        if (away > this.most) continue;
        const slack = r + MARGIN + Math.max(0, away) * MARGIN;
        if (planes.some((plane) => plane.dotCoordinate(at) < -slack)) continue;
        let i = levels.length - 1;
        while (i && levels[i].from * size > away) i--;
        levels[i].set.put(matrix, tint);
      }
      for (const { set } of levels) set.flush();
    },
  };
}

/** Everything that is strewn over a place. It chooses anew only when the camera has moved. */
export function createStrewn() {
  const all = [];
  const [stood, looked, ahead] = [new Vector3(NaN, 0, 0), new Vector3(), new Vector3()];
  let wide = "";
  return {
    add(one) {
      all.push(one);
      stood.x = NaN;
      return one;
    },
    /** Its meshes are left to whoever made them. */
    remove(one) {
      all.splice(all.indexOf(one), 1);
    },
    update(camera) {
      const { m } = camera.getViewMatrix(true);
      const eye = camera.position;
      ahead.set(m[2], m[6], m[10]);
      const view = `${camera.fov} ${camera.getEngine().getAspectRatio(camera)}`;
      if (Vector3.Distance(eye, stood) < TURNED * 4 && Vector3.Distance(ahead, looked) < TURNED && wide === view) return;
      stood.copyFrom(eye);
      looked.copyFrom(ahead);
      wide = view;
      const planes = Frustum.GetPlanes(camera.getViewMatrix(true).multiply(camera.getProjectionMatrix()));
      for (const one of all) one.choose({ planes, eye });
    },
  };
}
