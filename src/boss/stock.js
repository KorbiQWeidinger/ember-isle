// The pictures of the game. Each model has them in a file of their own, apart from its shape (tools/assets/split.mjs), and a page waits only for
// those one sees first: it says at its beginning which sets that are (expect). The others come one after the other once somebody plays.
// Unpacked they take over a gigabyte, more than a phone gives to one page. So a picture is kept packed, as it came from the server.
// They are unpacked one at a time, handed to the graphics card and let go, and only those of the chapters that are near are there. Their quality
// stays as it is, but a phone gets the large ones smaller, which its small screen does not show, and files of its own, whose pictures stay
// packed on the graphics card too (src/core/packed.js). Only a phone that cannot read those takes the ordinary ones.
import { registerGLTFExtension, unregisterGLTFExtension } from "@babylonjs/loaders/glTF/2.0/glTFLoaderExtensionRegistry.js";
import { InternalTexture, RawTexture, Texture } from "../core/babylon.js";
import { fetchFile } from "../core/files.js";
import { forPhone, MOST, open, PACKED as ASTC, shapeOf } from "../core/packed.js";
import { PHONE } from "../core/phone.js";

const WRAP = { 10497: Texture.WRAP_ADDRESSMODE, 33071: Texture.CLAMP_ADDRESSMODE, 33648: Texture.MIRROR_ADDRESSMODE };
const PLAIN = { premultiplyAlpha: "none", colorSpaceConversion: "none" };
const PACKED = "EXT_texture_webp"; // most are; the loader asks here for all others too
const PORTION = 3 * 2 ** 20; // bytes the graphics card gets at once while a page loads
const PAUSE = 60; // ms between two pictures during play, so that no picture of the game waits for more than one

/** most: a square picture that is wider gets this width. */
async function unpack(blob, flip, most) {
  try {
    const image = await createImageBitmap(blob, { ...PLAIN, imageOrientation: flip ? "flipY" : "from-image" });
    if (image.width <= most || image.width !== image.height) return image;
    const less = await createImageBitmap(image, { ...PLAIN, resizeWidth: most, resizeHeight: most, resizeQuality: "medium" });
    image.close();
    return less;
  } catch {
    // An older browser: as an ordinary picture, which the graphics card turns over itself
    const image = new Image();
    image.src = URL.createObjectURL(blob);
    await image.decode();
    URL.revokeObjectURL(image.src);
    return image;
  }
}

/** Hands a picture for phones to the graphics card as it is. Returns Babylon's texture. */
function upload(engine, { width, height, colour, format, levels }) {
  const inner = new InternalTexture(engine, 1); // 1: from an address
  inner._useSRGBBuffer = colour;
  inner.generateMipMaps = true;
  engine._prepareWebGLTexture(inner, "", null, { width, height }, false, false, true, () => {
    levels.forEach((level, i) => engine._uploadCompressedDataToTextureDirectly(inner, format, level.width, level.height, level.data, 0, i));
    return false;
  }, Texture.TRILINEAR_SAMPLINGMODE);
  return inner;
}

/** Calls fn with the unpacked picture of a texture as soon as it is there for the first time. */
export function whenSeen(texture, fn) {
  ((texture.metadata ??= {}).seen ??= []).push(fn);
}

/** The pictures come and go in sets, one for each part of the game. What is in no set stays. breathe(): see src/core/breath.js, or none where nobody has to wait. */
export function createStock(scene, { breathe = null, phone = PHONE } = {}) {
  const engine = scene.getEngine();
  const packs = phone && Boolean(engine.getCaps().astc);
  const all = new Map(); // texture -> { blob or fetch, set, here }
  let near = new Set(); // sets that should be there
  const kept = new Set(); // sets that stay from now on
  let hurry = true; // nobody is playing yet
  const borrowed = new Set(); // sets that are kept only for the moment, while the world stands still
  const asleep = new Set(); // sets that are away for the moment, although the world needs them
  let awake = true; // or on their way back
  let carried = []; // the sets of what she holds or looks at
  let asked = []; // sets in the order somebody asked for them: they come in this order
  let working = null;

  // Babylon does not draw a thing at all while one of its pictures is away. So each has a single dot until its own is there
  const dot = RawTexture.CreateRGBATexture(Uint8Array.of(128, 128, 255, 255), 1, 1, scene, false).getInternalTexture();
  function empty(texture) {
    texture.releaseInternalTexture();
    dot.incrementReferences();
    texture._texture = dot;
  }

  /** A texture whose picture is still packed. blob: or a function that fetches it as soon as it is needed. turned: it is upside down, as pictures are that belong to no model. */
  function keep(blob, { set = "always", turned = false, colour = true, wrap = [] } = {}) {
    const texture = new Texture(null, scene, { invertY: turned, useSRGBBuffer: colour });
    texture.gammaSpace = false; // the graphics card itself turns colours into light
    texture.isBlocking = false;
    empty(texture);
    [texture.wrapU, texture.wrapV] = [0, 1].map((i) => WRAP[wrap[i]] ?? Texture.WRAP_ADDRESSMODE);
    all.set(texture, { ...(typeof blob === "function" ? { fetch: blob } : { blob }), set, here: false, most: !phone ? Infinity : colour ? MOST.colour : MOST.other });
    return texture;
  }
  const ask = (...sets) => (asked = [...asked.filter((set) => !sets.includes(set)), ...sets]);
  const wanted = ({ set }) => !asleep.has(set) && (set === "always" || kept.has(set) || borrowed.has(set) || carried.includes(set) || near.has(set));

  /** A picture for phones: see packed.js. */
  async function bringPacked(texture, one) {
    const picture = await open(one.blob);
    const { colour, turned, glimpse } = picture;
    if (colour !== texture._useSRGBBuffer || turned !== texture.invertY) throw new Error("tools/assets/phone.mjs has packed it for another use");
    const seen = texture.metadata?.seen ?? [];
    if (seen.length) {
      const image = await unpack(glimpse, false, Infinity);
      for (const fn of seen) fn(image);
      image.close?.();
      texture.metadata.seen = [];
    }
    if (!wanted(one)) return;
    texture.releaseInternalTexture();
    texture._texture = upload(engine, picture);
    one.here = true;
    one.bytes = picture.bytes;
  }
  const packedOf = (one) => (one.coming ??= one.fetch().catch((error) => ((one.coming = null), Promise.reject(error)))).then((blob) => (one.blob = blob));
  /** Fetches all that is wanted, side by side: they are unpacked one after the other. */
  function fetchAhead() {
    for (const one of all.values()) if (!one.blob && wanted(one)) packedOf(one).catch(() => {}); // bring() asks again
  }
  /** Fetches, one after the other, what only later parts of the game need. */
  async function fetchRest() {
    for (const one of all.values()) if (!one.blob) await packedOf(one).catch(() => {}); // then again when it is needed
  }
  async function bring(texture, one) {
    if (!one.blob) await packedOf(one);
    if (one.blob.type === ASTC) return bringPacked(texture, one);
    const image = await unpack(one.blob, texture.invertY, one.most);
    for (const fn of texture.metadata?.seen ?? []) fn(image);
    if (texture.metadata) texture.metadata.seen = [];
    if (wanted(one)) {
      texture.updateURL(`data:picture-${texture.uniqueId}`, image);
      one.here = true;
      one.bytes = (image.width * image.height * 4 * 4) / 3; // on the graphics card, smaller levels included
    }
    image.close?.();
  }
  /** One after the other, until everything that is near is there. */
  async function work(step) {
    const failed = new Set();
    let sent = 0;
    for (;;) {
      const [next] = [...all].filter(([texture, one]) => !one.here && wanted(one) && !failed.has(texture)).sort(([, a], [, b]) => asked.indexOf(a.set) - asked.indexOf(b.set));
      if (!next) break;
      await bring(...next).catch((error) => {
        console.warn("A picture is missing:", error.message);
        failed.add(next[0]);
        next[1].here = true; // the fight goes on without it
      });
      step?.();
      sent += next[1].bytes ?? 0;
      if (!hurry && !borrowed.size && awake) await new Promise((done) => setTimeout(done, PAUSE));
      else if (hurry && breathe && sent > PORTION) {
        sent = 0;
        await breathe();
      }
    }
  }

  /** Takes what nobody wants any more off the graphics card. */
  function clear() {
    for (const [texture, one] of all) {
      if (!one.here || wanted(one)) continue;
      empty(texture);
      one.here = false;
    }
  }
  function bringAll(step) {
    fetchAhead();
    working = Promise.resolve(working).then(() => work(step));
    return working;
  }

  // Takes the pictures out of a model without unpacking them, instead of the loader's own way
  unregisterGLTFExtension(PACKED);
  registerGLTFExtension(PACKED, false, (loader) => {
    let coming = null; // the file with all pictures of this model
    const album = (uri) => (coming ??= fetchFile(`${import.meta.env.BASE_URL}${uri}`).then((answer) => answer.blob()).catch((error) => ((coming = null), Promise.reject(error))));
    return {
      name: PACKED,
      enabled: true,
      dispose() {},
      async _loadTextureAsync(context, texture, assign) {
        const { images, samplers } = loader.gltf;
        const image = images[texture.extensions?.[PACKED]?.source ?? texture.source];
        const { wrapS, wrapT } = samplers?.[texture.sampler] ?? {};
        const colour = !texture._textureInfo.nonColorData;
        // A picture that several materials share is unpacked only once
        const mine = ((texture.shared ??= {})[colour] ??= keep(async () => (await album(image.uri)).slice(image.extras.from, image.extras.to, image.mimeType), { set: null, colour, wrap: [wrapS, wrapT] })); // sort() says where it belongs
        assign(mine);
        return mine;
      },
    };
  });

  return {
    /** Where the shape of this model lies, or the phone's own file of it. */
    file: (address) => shapeOf(packs ? forPhone(address) : address),
    /** These sets are the first that will be needed: they are fetched as soon as it is known where they are. */
    expect(sets) {
      near = new Set(sets);
      ask(...sets);
    },
    /** A picture of its own. plain: the ordinary file, also on a phone. */
    async picture(address, { plain = false, ...how } = {}) {
      const small = packs && !plain;
      async function get() {
        const blob = await (await fetchFile(small ? forPhone(address) : address)).blob();
        return small ? blob.slice(0, blob.size, ASTC) : blob;
      }
      if (!how.set || how.set === "always") return keep(await get(), how);
      const texture = keep(get, how); // what belongs to a later part waits
      fetchAhead();
      return texture;
    },
    /** Says to which set the pictures of a model belong, and has them fetched if that one is wanted. container: a loaded file. */
    sort(container, set = "always") {
      for (const material of container.materials) for (const texture of material.getActiveTextures()) if (all.has(texture)) all.get(texture).set = set;
      fetchAhead();
    },
    /** These sets are needed now or soon, all others go. step: called after each picture. Returns a promise of all being there. */
    want(sets, step) {
      near = new Set(sets);
      ask(...sets);
      clear();
      return bringAll(step);
    },
    /** This set is needed too, and stays. */
    keep(set) {
      if (kept.has(set)) return;
      kept.add(set);
      ask(set);
      bringAll();
    },
    /** This set is never needed again. */
    forget(set) {
      kept.delete(set);
      for (const [texture, one] of all) if (one.set === set) all.delete(texture), texture.dispose();
    },
    /** This set is needed until it is given back. */
    borrow(set) {
      borrowed.add(set);
      ask(set);
      return bringAll();
    },
    /** Only these of her things are needed now. */
    carry(sets) {
      carried = sets;
      clear();
      bringAll();
    },
    /** Away for the moment, to make room. wake() brings all of these back. */
    rest(set) {
      asleep.add(set);
      awake = false;
      clear();
    },
    wake() {
      if (asleep.size) {
        asleep.clear();
        bringAll();
      }
      awake = !this.missing;
    },
    get resting() {
      return !awake;
    },
    giveBack(set) {
      borrowed.delete(set);
      clear();
    },
    /** It need not stay any longer. */
    drop(set) {
      if (!kept.delete(set)) return;
      clear();
    },
    /** Is all of this there? */
    has: (...sets) => [...all.values()].every((one) => one.here || !sets.includes(one.set)),
    /** From now on somebody plays. */
    calm() {
      hurry = false;
      return fetchRest();
    },
    /** How many are still to come. */
    get missing() {
      return [...all.values()].filter((one) => !one.here && wanted(one)).length;
    },
    get working() {
      return working;
    },
    /** Bytes on the graphics card. */
    get bytes() {
      return [...all.values()].reduce((sum, one) => sum + (one.here ? (one.bytes ?? 0) : 0), 0);
    },
    textures: all,
  };
}
