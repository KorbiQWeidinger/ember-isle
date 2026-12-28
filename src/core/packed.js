// Pictures for phones, which the graphics card uses while they are packed (ASTC). tools/assets/phone.mjs makes them, src/boss/stock.js reads them.
// One file: a head of numbers, for some a small ordinary picture that the page itself can read, and all levels of the picture.
export const PACKED = "image/astc"; // what a model calls them
export const SIGN = 0x43545341; // "ASTC"
export const HEAD = 24; // bytes: SIGN, width, height, block, flags and the length of the small picture, 4 each
export const [COLOUR, TURNED] = [1, 2]; // flags: it is a colour and no measure; it is upside down, as pictures are that belong to no model

/** px: a square picture that is wider gets this width on a phone, whose small screen does not show more. */
export const MOST = { colour: 1024, other: 512 };

/** Where the phone's own file of this model or picture lies. */
export const forPhone = (address) => address.replace(/\.(glb|webp)(?=\?|$)/, ".phone.$1");

/** A model comes in two files, see tools/assets/split.mjs: what its name ends with. */
export const [SHAPE, PICTURES] = [".shape.glb", ".pictures.glb"];
/** Where the shape of this model lies. */
export const shapeOf = (address) => address.replace(/\.glb(?=\?|$)/, SHAPE);

/** The address of the file it was made from. */
export const plainOf = (address) => address.replace(/(?:\.phone)?(?:\.shape|\.pictures)?\.(glb|webp)(?=\?|$)/, ".$1");
/** A new number makes all of them anew. */
export const VERSION = 3;
/** What is added to the sign of a file's content for the phone's own: it changes with the way they are made. */
export const PACKED_AS = `-${VERSION}-${MOST.colour}-${MOST.other}`;

/** The smallest number OpenGL knows for each size of block; the browser's extension has the same. */
const FORMAT = { 5: 0x93b2, 6: 0x93b4 };

/** Reads such a file: { width, height, colour, turned, format, levels: [{ width, height, data }], glimpse }. */
export async function open(blob) {
  const head = new Uint32Array(await blob.slice(0, HEAD).arrayBuffer());
  const [sign, width, height, block, flags, small] = head;
  if (sign !== SIGN) throw new Error("no picture for phones");
  const all = new Uint8Array(await blob.slice(HEAD + small).arrayBuffer());
  const levels = [];
  for (let [w, h, from] = [width, height, 0]; ; [w, h] = [Math.max(1, w >> 1), Math.max(1, h >> 1)]) {
    const long = Math.ceil(w / block) * Math.ceil(h / block) * 16;
    levels.push({ width: w, height: h, data: all.subarray(from, (from += long)) });
    if (w === 1 && h === 1) break;
  }
  return { width, height, colour: Boolean(flags & COLOUR), turned: Boolean(flags & TURNED), format: FORMAT[block], levels, bytes: all.length, glimpse: small ? blob.slice(HEAD, HEAD + small, "image/webp") : null };
}
