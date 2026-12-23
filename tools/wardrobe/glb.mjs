// Reads and writes just enough of a GLB for the wardrobe tools. Bytes that are not touched stay exactly as they were.
import { readFileSync, writeFileSync } from "node:fs";

const ARRAYS = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function readGlb(path) {
  const file = readFileSync(path);
  if (file.toString("latin1", 0, 4) !== "glTF") throw new Error(`${path} is not a GLB`);
  const jsonLength = file.readUInt32LE(12);
  const json = JSON.parse(file.toString("utf8", 20, 20 + jsonLength));
  const bin = file.subarray(28 + jsonLength);

  const bytesOfView = (i) => {
    const view = json.bufferViews[i];
    return bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  };
  const bytesOf = (i) => {
    const a = json.accessors[i];
    if (json.bufferViews[a.bufferView].byteStride || a.sparse) throw new Error("Interleaved and sparse data are not supported");
    const start = a.byteOffset ?? 0;
    return bytesOfView(a.bufferView).subarray(start, start + a.count * SIZES[a.type] * ARRAYS[a.componentType].BYTES_PER_ELEMENT);
  };
  const read = (i) => new ARRAYS[json.accessors[i].componentType](Uint8Array.from(bytesOf(i)).buffer);
  return { json, bytesOf, bytesOfView, read };
}

export function writeGlb(path, json, chunks) {
  const pad = (buffer, fill) => Buffer.concat([buffer, Buffer.alloc((4 - (buffer.length % 4)) % 4, fill)]);
  const views = [];
  const parts = [];
  let offset = 0;
  for (const { bytes, target } of chunks) {
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(target && { target }) });
    const part = pad(Buffer.from(bytes), 0);
    parts.push(part);
    offset += part.length;
  }
  const bin = Buffer.concat(parts);
  const text = pad(Buffer.from(JSON.stringify({ ...json, bufferViews: views, buffers: [{ byteLength: bin.length }] })), 0x20);
  const head = Buffer.alloc(20);
  head.write("glTF", 0, "latin1");
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + text.length + bin.length, 8);
  head.writeUInt32LE(text.length, 12);
  head.write("JSON", 16, "latin1");
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(bin.length, 0);
  binHead.write("BIN\0", 4, "latin1");
  writeFileSync(path, Buffer.concat([head, text, binHead, bin]));
}
