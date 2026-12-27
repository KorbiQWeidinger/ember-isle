// Things in the world: finding them in a model, copying them, and saying where they are.
import { Axis, Geometry, Matrix, Mesh, Quaternion, TransformNode, Vector3 } from "./babylon.js";

const ONE = Vector3.One();
const [parentTurn, unused] = [new Quaternion(), new Vector3()];

/** An empty thing that holds others. */
export function holder(name, scene, ...inside) {
  const node = new TransformNode(name, scene);
  for (const one of inside) one.parent = node;
  return node;
}
/** The first node with this name in a model, or whose name fits a pattern. */
export const find = (root, name) => root.getDescendants(false).find((node) => (typeof name === "string" ? node.name === name : name.test(node.name))) ?? null;
/** Everything of a model that can be seen. */
export const meshesOf = (root) => [root, ...root.getDescendants(false)].filter((node) => node.getTotalVertices?.());
/** One more of a model without joints. It shares its shape and its pictures. */
export function copyOf(model, parent = null) {
  const copy = model.clone(model.name, parent);
  copy.parent = parent;
  copy.setEnabled(true);
  return copy;
}
/** One more mesh with the same shape on the graphics card, to be drawn in places of its own. part: only these of its triangles, see detail.js. */
export function sibling(mesh, name = mesh.name, part = null) {
  const scene = mesh.getScene();
  const shape = new Geometry(Geometry.RandomId(), scene);
  for (const kind of mesh.getVerticesDataKinds()) shape.setVerticesBuffer(mesh.getVertexBuffer(kind), null, false);
  const corners = part?.buffer ?? mesh.geometry.getIndexBuffer();
  corners.references++;
  shape.setIndexBuffer(corners, mesh.getTotalVertices(), part?.count ?? mesh.getTotalIndices(), corners.is32Bits);
  const one = new Mesh(name, scene);
  shape.applyToMesh(one);
  if (part) [one.subMeshes[0].indexStart, one.subMeshes[0].indexCount] = [part.start, part.count];
  one.material = mesh.material;
  one.sideOrientation = mesh.sideOrientation; // which side of a leaf is its front
  return one;
}
/** Where a node is in the world, now. */
export function whereIs(node, into) {
  node.computeWorldMatrix(true).getTranslationToRef(into);
  return into;
}
/** A point of a node, in the world. */
export const inWorld = (node, x, y, z, into) => Vector3.TransformCoordinatesFromFloatsToRef(x, y, z, node.computeWorldMatrix(true), into);
/** How a node is turned in the world. */
export function turnOf(node, into) {
  node.computeWorldMatrix(true).decompose(unused, into);
  return into;
}
/** Turns a node round an axis of the world, on top of how it already lies. */
export function turnRound(node, axis, angle) {
  turnOf(node.parent, parentTurn).conjugateInPlace();
  const own = axis.applyRotationQuaternion(parentTurn);
  node.rotationQuaternion = Quaternion.RotationAxis(own, angle).multiply(node.rotationQuaternion);
}
/** Sees that a whole model lies where its joints say, before something is read from it. */
export function settle(root) {
  root.computeWorldMatrix(true);
  for (const node of root.getDescendants(false)) {
    node.markAsDirty();
    node.computeWorldMatrix();
  }
}
/** The corners of the box around a model, in the world: { min, max }. */
export function boxOf(root) {
  settle(root);
  const [min, max] = [ONE.scale(Infinity), ONE.scale(-Infinity)];
  const at = new Vector3();
  for (const mesh of meshesOf(root)) {
    const { minimum, maximum } = mesh.getBoundingInfo();
    for (let i = 0; i < 8; i++) {
      Vector3.TransformCoordinatesFromFloatsToRef(i & 1 ? maximum.x : minimum.x, i & 2 ? maximum.y : minimum.y, i & 4 ? maximum.z : minimum.z, mesh.getWorldMatrix(), at);
      min.minimizeInPlace(at);
      max.maximizeInPlace(at);
    }
  }
  return { min, max };
}

/** Shows or hides a node with all that hangs on it. */
export const show = (node, on) => node.isEnabled(false) !== Boolean(on) && node.setEnabled(Boolean(on));
/** A mesh that is drawn in many places at once. places: [Matrix],. */
export function many(mesh, places) {
  const numbers = new Float32Array(places.length * 16);
  places.forEach((matrix, i) => matrix.copyToArray(numbers, i * 16));
  mesh.thinInstanceSetBuffer("matrix", numbers, 16, true);
  return mesh;
}
/** A direction of the camera in the world: 0 to its right, 1 upwards, 2 back to where it stands. */
export function eyeAxis(camera, i, into) {
  const { m } = camera.getViewMatrix(true);
  return into.set(m[i], m[i + 4], m[i + 8]);
}
/** Where a point of the world is, seen from the camera: right, up, and minus the m ahead. */
export const seenFrom = (camera, x, y, z, into) => Vector3.TransformCoordinatesFromFloatsToRef(x, y, z, camera.getViewMatrix(true), into);
/** The matrix of something that stands at a place. turn: rad. size: one number or three. */
export function matrixOf(x, y, z, turn = 0, size = 1) {
  const [a, b, c] = Array.isArray(size) ? size : [size, size, size];
  return Matrix.Compose(new Vector3(a, b, c), Quaternion.RotationAxis(Axis.Y, turn), new Vector3(x, y, z));
}
/** A mesh that is drawn at other places in every picture. most: how many at once. put(matrix, tint): one more in the next picture. flush(): that was all. */
export function crowd(mesh, most, tinted = false) {
  const places = new Float32Array(most * 16);
  const tints = tinted && new Float32Array(most * 4).fill(1);
  if (tinted) mesh.thinInstanceSetBuffer("color", tints, 4, false);
  mesh.thinInstanceSetBuffer("matrix", places, 16, false);
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.isVisible = false;
  let n = 0;
  return {
    mesh,
    put(matrix, tint) {
      if (n === most) return;
      if (tint) tint.toArray(tints, 4 * n);
      matrix.copyToArray(places, 16 * n++);
    },
    flush() {
      mesh.isVisible = n > 0;
      if (n) {
        mesh.thinInstanceCount = n; // never 0: Babylon would take it for a single mesh and make another shader
        mesh.thinInstanceBufferUpdated("matrix");
        if (tinted) mesh.thinInstanceBufferUpdated("color");
      }
      n = 0;
    },
  };
}
