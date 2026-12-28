// A model in two files: its shape with its moves, and its pictures. The pictures are most of it, and a page begins as soon as it has those that one sees
// first; the others come while somebody plays. Nobody keeps these files: they are made from the models in public/ when the site is built, or when
// the dev server is asked for one. src/core/packed.js knows their names, src/boss/stock.js reads them.
import { PICTURES } from "../../src/core/packed.js";

const [HEAD, CHUNK] = [12, 8]; // bytes in front of a file and of each of its two parts

/** Reads a model: { gltf, body }. */
export function read(file) {
  const long = file.readUInt32LE(HEAD);
  const from = HEAD + CHUNK;
  return { gltf: JSON.parse(file.subarray(from, from + long)), body: file.subarray(from + long + CHUNK) };
}

/** Writes a model from the content of its views: contents: number of a view -> Buffer; a view without one is left out of the body. */
export function write(gltf, contents) {
  const parts = [];
  let size = 0;
  gltf.bufferViews.forEach((view, i) => {
    const content = contents.get(i);
    if (!content) return;
    const gap = Buffer.alloc(-content.length & 7);
    Object.assign(view.extensions?.EXT_meshopt_compression ?? view, { byteOffset: size, byteLength: content.length });
    parts.push(content, gap);
    size += content.length + gap.length;
  });
  gltf.buffers[0].byteLength = size;
  const text = Buffer.from(JSON.stringify(gltf));
  const words = Buffer.concat([text, Buffer.alloc(-text.length & 3, " ")]);
  const head = Buffer.alloc(HEAD + CHUNK);
  ["glTF", 2, HEAD + 2 * CHUNK + words.length + size, words.length, "JSON"].forEach((value, i) => (typeof value === "string" ? head.write(value, 4 * i) : head.writeUInt32LE(value, 4 * i)));
  const second = Buffer.alloc(CHUNK);
  second.writeUInt32LE(size, 0);
  second.write("BIN\0", 4);
  return Buffer.concat([head, words, second, ...parts]);
}

/** The content of every view that lies in the file itself. */
export function contentsOf({ gltf, body }) {
  const contents = new Map();
  gltf.bufferViews.forEach((view, i) => {
    const { buffer, byteOffset = 0, byteLength } = view.extensions?.EXT_meshopt_compression ?? view;
    if (buffer === 0) contents.set(i, body.subarray(byteOffset, byteOffset + byteLength));
  });
  return contents;
}

/** path: of the model in public/, or of the phone's own. Returns { shape, pictures }; pictures is null where there are none. */
export function split(file, path) {
  const model = read(file);
  const { gltf } = model;
  if (!gltf.images?.length) return { shape: file, pictures: null };
  const contents = contentsOf(model);
  // The pictures alone are a model without a shape, so that the server packs and names them like the others
  const album = { asset: gltf.asset, images: [], buffers: [{ byteLength: 0 }], bufferViews: [] };
  const packed = new Map();
  for (const image of gltf.images) {
    packed.set(album.bufferViews.length, contents.get(image.bufferView));
    contents.delete(image.bufferView);
    album.images.push({ mimeType: image.mimeType, bufferView: album.bufferViews.length });
    album.bufferViews.push({ buffer: 0 });
  }
  const pictures = write(album, packed);
  const start = pictures.length - album.buffers[0].byteLength;
  const gone = new Set(gltf.images.map(({ bufferView }) => bufferView));
  gltf.images.forEach((image, i) => {
    const { byteOffset, byteLength } = album.bufferViews[i];
    delete image.bufferView;
    Object.assign(image, { uri: path.replace(/\.glb$/, PICTURES), extras: { from: start + byteOffset, to: start + byteOffset + byteLength } });
  });
  // The views of the pictures go, and all others move up
  const left = gltf.bufferViews.map((_, i) => i).filter((i) => !gone.has(i));
  const now = new Map(left.map((old, i) => [old, i]));
  const move = (thing) => thing?.bufferView !== undefined && (thing.bufferView = now.get(thing.bufferView));
  for (const accessor of gltf.accessors ?? []) {
    move(accessor);
    move(accessor.sparse?.indices);
    move(accessor.sparse?.values);
  }
  gltf.bufferViews = left.map((i) => gltf.bufferViews[i]);
  return { shape: write(gltf, new Map(left.filter((i) => contents.has(i)).map((i) => [now.get(i), contents.get(i)]))), pictures };
}
