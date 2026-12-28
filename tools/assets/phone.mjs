// The same models and pictures once more, for phones: with pictures the graphics card can use while they are packed (ASTC), which take about a
// sixth of the room. Nobody keeps these files: they are made from the ones in public/ when the site is built, or when the dev server is asked for one.
// What has been made once is kept in .cache/phone; node tools/assets/phone.mjs fills it ahead of time.
// Every model, for phones or not, is split into its shape and its pictures at the same time, see split.mjs.
// public/town/cat.glb -> town/cat.phone.shape.glb and town/cat.phone.pictures.glb, public/town/earth.webp -> town/earth.phone.webp. src/boss/stock.js reads them.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { COLOUR, HEAD, MOST, PACKED, PICTURES, SHAPE, SIGN, TURNED, VERSION, forPhone, plainOf } from "../../src/core/packed.js";
import { contentsOf, read, split, write } from "./split.mjs";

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
  const model = read(file);
  const { gltf } = model;
  if (!gltf.images?.length) return file;
  const contents = contentsOf(model);
  const colours = coloursOf(gltf);
  await Promise.all(gltf.images.map(async (image, i) => {
    const colour = colours.has(i);
    contents.set(image.bufferView, await pack(contents.get(image.bufferView), { colour, glimpse: colour }));
    image.mimeType = PACKED;
  }));
  return write(gltf, contents);
}

/** path: of a picture in public/. */
async function makePicture(path) {
  const file = await readFile(join(root, "public", path));
  const turned = !SKIN.test(path);
  return pack(file, { colour: !(turned && /-(normal|glow)\.webp$/.test(path)), turned, glimpse: !turned });
}

/** What the game loads in place of this file of public/, by path: on a phone, or everywhere else. */
async function make(path, phone) {
  const name = phone ? forPhone(path) : path;
  if (!path.endsWith(".glb")) return { [name]: await makePicture(path) };
  const file = await readFile(join(root, "public", path));
  const { shape, pictures } = split(phone ? await packModel(file) : file, name);
  return { [name.replace(/\.glb$/, SHAPE)]: shape, ...(pictures && { [name.replace(/\.glb$/, PICTURES)]: pictures }) };
}

/** All that is made anew for phones, in public/. */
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
      server.middlewares.use((request, answer, next) => {
        const name = decodeURIComponent(request.url.split("?")[0].slice(1));
        const path = plainOf(name);
        if (path === name || name.includes("..")) return next();
        make(path, name.includes(".phone.")).then((files) => (files[name] ? answer.end(files[name]) : next()), next);
      });
    },
    async closeBundle() {
      if (this.meta.watchMode || !existsSync(out)) return;
      const begun = Date.now();
      const all = await everything();
      let bytes = 0;
      const put = async (path, phone) => {
        for (const [name, file] of Object.entries(await make(path, phone))) {
          if (phone) bytes += file.length;
          await writeFile(join(out, name), file);
        }
      };
      await Promise.all(all.flatMap((path) => (path.endsWith(".glb") ? [put(path, true), put(path, false).then(() => rm(join(out, path)))] : [put(path, true)])));
      console.log(`${all.length} models and pictures for phones, ${Math.round(bytes / 2 ** 20)} MiB, in ${Math.round((Date.now() - begun) / 1000)} s`);
    },
  };
};

if (process.argv[1] === import.meta.filename) await Promise.all((await everything()).map((path) => make(path, true)));
