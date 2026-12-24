// The pictures of the fight. Unpacked they take over a gigabyte, more than a phone gives to one page. So a model keeps
// its pictures packed, as they came from the server. They are unpacked one at a time, handed to the graphics card and
// let go, and only those of the chapters that are near are there. Their quality stays as it is.
import * as THREE from "three";

const WRAP = { 10497: THREE.RepeatWrapping, 33071: THREE.ClampToEdgeWrapping, 33648: THREE.MirroredRepeatWrapping };
const PLAIN = { premultiplyAlpha: "none", colorSpaceConversion: "none" };
const PAUSE = 60; // ms between two pictures during play, so that no picture of the game waits for more than one

async function unpack(blob, flip) {
  try {
    return await createImageBitmap(blob, { ...PLAIN, imageOrientation: flip ? "flipY" : "from-image" });
  } catch {
    // An older browser: as an ordinary picture, which the graphics card turns over itself
    const image = new Image();
    image.src = URL.createObjectURL(blob);
    await image.decode();
    URL.revokeObjectURL(image.src);
    return image;
  }
}

/** Calls fn with the unpacked picture of a texture as soon as it is there for the first time. */
export function whenSeen(texture, fn) {
  if (texture.image?.width) fn(texture.image);
  else (texture.userData.seen ??= []).push(fn);
}

/** The pictures come and go in sets, one for each part of the game. What is in no set stays. */
export function createStock(renderer) {
  const all = new Map(); // texture -> { blob, set, here }
  let near = new Set(); // sets that should be there
  const kept = new Set(); // sets that stay from now on
  let hurry = true; // nobody is playing yet
  const borrowed = new Set(); // sets that are kept only for the moment, while the world stands still
  const asleep = new Set(); // sets that are away for the moment, although the world needs them
  let awake = true; // or on their way back
  let carried = []; // the sets of what she holds or looks at
  let working = null;

  function keep(texture, blob, set = "always") {
    all.set(texture, { blob, set, here: false });
    return texture;
  }
  const wanted = ({ set }) => !asleep.has(set) && (set === "always" || kept.has(set) || borrowed.has(set) || carried.includes(set) || near.has(set));

  async function bring(texture, one) {
    const image = await unpack(one.blob, texture.flipY);
    for (const fn of texture.userData.seen ?? []) fn(image);
    delete texture.userData.seen;
    if (wanted(one)) {
      texture.source.data = image;
      texture.needsUpdate = true;
      renderer.initTexture(texture);
      one.here = true;
      one.bytes = (image.width * image.height * 4 * 4) / 3; // on the graphics card, smaller levels included
    }
    image.close?.();
  }
  /** One after the other, until everything that is near is there. */
  async function work(step) {
    const failed = new Set();
    for (;;) {
      const next = [...all].find(([texture, one]) => !one.here && wanted(one) && !failed.has(texture));
      if (!next) break;
      await bring(...next).catch((error) => {
        console.warn("A picture is missing:", error.message);
        failed.add(next[0]);
        next[1].here = true; // the fight goes on without it
      });
      step?.();
      if (!hurry && !borrowed.size && awake) await new Promise((done) => setTimeout(done, PAUSE));
    }
  }

  /** Takes what nobody wants any more off the graphics card. */
  function clear() {
    for (const [texture, one] of all) {
      if (!one.here || wanted(one)) continue;
      texture.dispose();
      texture.source.data = null;
      texture.version = 0;
      one.here = false;
    }
  }
  function bringAll(step) {
    working = Promise.resolve(working).then(() => work(step));
    return working;
  }

  return {
    /** For GLTFLoader.register(): takes the pictures out of a model without unpacking them. */
    plugin: (parser) => ({
      name: "EXT_texture_webp", // instead of the loader's own
      async loadTexture(index) {
        const { json } = parser;
        const { sampler, source, extensions } = json.textures[index];
        const { bufferView, mimeType } = json.images[extensions?.EXT_texture_webp?.source ?? source];
        const { wrapS, wrapT } = json.samplers?.[sampler] ?? {};
        const texture = new THREE.Texture();
        texture.flipY = false;
        texture.wrapS = WRAP[wrapS] ?? THREE.RepeatWrapping;
        texture.wrapT = WRAP[wrapT] ?? THREE.RepeatWrapping;
        parser.associations.set(texture, { textures: index });
        return keep(texture, new Blob([await parser.getDependency("bufferView", bufferView)], { type: mimeType }));
      },
    }),
    /** A picture of its own. */
    async picture(address, set) {
      const answer = await fetch(address);
      if (!answer.ok) throw new Error(`${address}: ${answer.status}`);
      return keep(new THREE.Texture(), await answer.blob(), set);
    },
    /** Says to which set the pictures of a model belong. */
    sort(root, set) {
      root.traverse((o) => {
        for (const material of [o.material ?? []].flat()) for (const value of Object.values(material)) if (all.has(value)) all.get(value).set = set;
      });
    },
    /** These sets are needed now or soon, all others go. step: called after each picture. Returns a promise of all being there. */
    want(sets, step) {
      near = new Set(sets);
      clear();
      return bringAll(step);
    },
    /** This set is needed too, and stays. */
    keep(set) {
      if (kept.has(set)) return;
      kept.add(set);
      bringAll();
    },
    /** This set is needed until it is given back. */
    borrow(set) {
      borrowed.add(set);
      bringAll();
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
    calm: () => (hurry = false),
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
