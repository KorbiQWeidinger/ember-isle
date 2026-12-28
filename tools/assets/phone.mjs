// The same models and pictures once more, for phones: with pictures the graphics card can use while they are packed (ASTC), which take about a
// sixth of the room. Nobody keeps these files: they are made from the ones in public/ when the site is built, or when the dev server is asked for one.
// What has been made once is kept in .cache/phone; node tools/assets/phone.mjs fills it ahead of time.
// public/town/cat.glb -> town/cat.phone.glb, public/town/earth.webp -> town/earth.phone.webp. src/boss/stock.js reads them.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { COLOUR, HEAD, MOST, PACKED, SIGN, TURNED, forPhone } from "../../src/core/packed.js";

const VERSION = 3; // of what is made here: a new number makes all of it anew
const LOOSE = /^(boss|sky|town)\//; // what the game loads one by one; icons, the menu and the first loading picture belong to the page
const SKIN = /\/characters\/|\/wolf-white\./; // lies on a model like the model's own picture; all others are turned over, see stage.surface and stage.skin
const VAST = 2000; // a picture with a longer side than that, and not square, is a sky or the clouds: soft, so large blocks do
const GLIMPSE = 256; // see whenSeen() in stock.js

const root = resolve(import.meta.dirname, "../..");
const cache = join(root, ".cache/phone");
const run = promisify(execFile);

/** The encoder's program for this machine: the npm package brings one for each. */
function encoder() {
  const require = createRequire(import.meta.url);
  const kind = `${process.platform}-${process.arch}`;
  const folder = join(dirname(require.resolve(`@astcenc/${kind}/package.json`)), "bin");
  return join(folder, "astcenc");
}

// ---- As many at a time as the machine has cores
let free = availableParallelism();
const queue = [];
async function turn(job) {
  if (!free) await new Promise((go) => queue.push(go));
  else free--;
  try {
    return await job();
  } finally {
    if (queue.length) queue.shift()();
    else free++;
  }
}

const LIGHT = Float32Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const back = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** The next smaller level, as the graphics card makes it: the middle of four, and of colours in light. */
function half({ data, width, height, channels }, colour) {
  const [w, h] = [Math.max(1, width >> 1), Math.max(1, height >> 1)];
  const less = Buffer.alloc(w * h * channels);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [x1, y1] = [Math.min(2 * x + 1, width - 1), Math.min(2 * y + 1, height - 1)];
    const four = [2 * y * width + 2 * x, 2 * y * width + x1, y1 * width + 2 * x, y1 * width + x1];
    for (let c = 0; c < channels; c++) {
      const curved = colour && c < 3;
      let sum = 0;
      for (const at of four) sum += curved ? LIGHT[data[at * channels + c]] : data[at * channels + c];
      less[(y * w + x) * channels + c] = Math.round(curved ? back(sum / 4) : sum / 4);
    }
  }
  return { data: less, width: w, height: h, channels };
}

/** A picture as phones get it, see packed.js. colour: or a measure, such as a normal map. turned: upside down. glimpse: with a small one the page can read. */
async function pack(picture, { colour, turned = false, glimpse = false }) {
  const name = createHash("sha1").update(picture).update(JSON.stringify([VERSION, colour, turned, glimpse, MOST])).digest("hex");
  const kept = join(cache, name);
  if (existsSync(kept)) return readFile(kept);
  return turn(async () => {
    const { width, height, hasAlpha } = await sharp(picture).metadata();
    const most = colour ? MOST.colour : MOST.other;
    let image = sharp(picture);
    if (width === height && width > most) image = image.resize(most, most);
    if (turned) image = image.flip();
    const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
    const { width: w, height: h, channels } = info;
    const vast = w !== h && Math.max(w, h) > VAST;
    const block = vast || (colour && !hasAlpha) ? 6 : 5;
    const folder = await mkdtemp(join(tmpdir(), "phone-"));
    try {
      const levels = [];
      for (let level = { data, width: w, height: h, channels }, i = 0; ; level = half(level, colour), i++) {
        const [from, to] = [join(folder, `${i}.png`), join(folder, `${i}.astc`)];
        await sharp(level.data, { raw: { width: level.width, height: level.height, channels } }).png({ compressionLevel: 1 }).toFile(from);
        await run(encoder(), [colour ? "-cs" : "-cl", from, to, `${block}x${block}`, "-medium", "-silent", "-j", "1"]);
        levels.push((await readFile(to)).subarray(16)); // without the encoder's own head
        if (level.width === 1 && level.height === 1) break;
      }
      const small = glimpse ? await sharp(picture).resize(GLIMPSE, GLIMPSE, { fit: "fill" }).webp({ quality: 90 }).toBuffer() : Buffer.alloc(0);
      const head = Buffer.alloc(HEAD);
      [SIGN, w, h, block, (colour ? COLOUR : 0) | (turned ? TURNED : 0), small.length].forEach((value, i) => head.writeUInt32LE(value, 4 * i));
      const whole = Buffer.concat([head, small, ...levels]);
      await mkdir(cache, { recursive: true });
      await writeFile(`${kept}.${process.pid}`, whole);
      await rename(`${kept}.${process.pid}`, kept); // never half a file, also when two make the same one
      return whole;
    } finally {
      await rm(folder, { recursive: true });
    }
  });
}

/** Which pictures of a model are colours: what is only used as a measure is none. */
function coloursOf({ materials = [], textures = [] }) {
  const colours = new Set();
  const sourceOf = ({ index }) => textures[index].extensions?.EXT_texture_webp?.source ?? textures[index].source;
  for (const { pbrMetallicRoughness: { baseColorTexture } = {}, emissiveTexture } of materials) {
    for (const used of [baseColorTexture, emissiveTexture]) if (used) colours.add(sourceOf(used));
  }
  return colours;
}

/** A model with its pictures exchanged. Everything else stays byte for byte. */
async function packModel(file) {
  const long = file.readUInt32LE(12);
  const gltf = JSON.parse(file.subarray(20, 20 + long));
  if (!gltf.images?.length) return file;
  const body = file.subarray(28 + long);
  const colours = coloursOf(gltf);
  const pictures = new Map(); // number of its view -> its new content
  await Promise.all(gltf.images.map(async (image, i) => {
    const { byteOffset = 0, byteLength } = gltf.bufferViews[image.bufferView];
    const colour = colours.has(i);
    pictures.set(image.bufferView, await pack(body.subarray(byteOffset, byteOffset + byteLength), { colour, glimpse: colour }));
    image.mimeType = PACKED;
  }));
  const parts = [];
  let size = 0;
  gltf.bufferViews.forEach((view, i) => {
    const place = view.extensions?.EXT_meshopt_compression ?? view;
    if (place.buffer !== 0) return;
    const { byteOffset = 0, byteLength } = place;
    const content = pictures.get(i) ?? body.subarray(byteOffset, byteOffset + byteLength);
    const gap = Buffer.alloc(-content.length & 7);
    Object.assign(place, { byteOffset: size, byteLength: content.length });
    parts.push(content, gap);
    size += content.length + gap.length;
  });
  gltf.buffers[0].byteLength = size;
  const text = Buffer.from(JSON.stringify(gltf));
  const words = Buffer.concat([text, Buffer.alloc(-text.length & 3, " ")]);
  const head = Buffer.alloc(20);
  ["glTF", 2, 28 + words.length + size, words.length, "JSON"].forEach((value, i) => (typeof value === "string" ? head.write(value, 4 * i) : head.writeUInt32LE(value, 4 * i)));
  const second = Buffer.alloc(8);
  second.writeUInt32LE(size, 0);
  second.write("BIN\0", 4);
  return Buffer.concat([head, words, second, ...parts]);
}

/** path: in public/. */
async function make(path) {
  const file = await readFile(join(root, "public", path));
  if (path.endsWith(".glb")) return packModel(file);
  const turned = !SKIN.test(path);
  return pack(file, { colour: !(turned && /-(normal|glow)\.webp$/.test(path)), turned, glimpse: !turned });
}

/** All that phones have files of their own for, in public/. */
async function everything() {
  const all = await readdir(join(root, "public"), { recursive: true });
  return all.map((path) => path.replaceAll("\\", "/")).filter((path) => path.endsWith(".glb") || (path.endsWith(".webp") && LOOSE.test(path)));
}

/** For vite.config.js. */
export const phoneFiles = () => {
  let out = null;
  return {
    name: "phone-files",
    configResolved: (config) => (out = resolve(config.root, config.build.outDir)),
    configureServer(server) {
      server.middlewares.use(async (request, answer, next) => {
        const [, name, kind] = /^\/(.+)\.phone\.(glb|webp)(?:\?|$)/.exec(request.url) ?? [];
        if (!name || name.includes("..")) return next();
        make(`${name}.${kind}`).then((file) => answer.end(file), next);
      });
    },
    async closeBundle() {
      if (this.meta.watchMode || !existsSync(out)) return;
      const begun = Date.now();
      const all = await everything();
      let bytes = 0;
      await Promise.all(all.map(async (path) => {
        const file = await make(path);
        bytes += file.length;
        await writeFile(join(out, forPhone(path)), file);
      }));
      console.log(`${all.length} models and pictures for phones, ${Math.round(bytes / 2 ** 20)} MiB, in ${Math.round((Date.now() - begun) / 1000)} s`);
    },
  };
};

if (process.argv[1] === import.meta.filename) await Promise.all((await everything()).map(make));
