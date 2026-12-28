// How everything the game needs comes from the server, and what of it stays in the browser.
// The server is now and then too busy for one of our hundreds of files ("503"), and a phone loses the net for a moment: so each file is asked for
// again, a little later each time, before anybody has to do without it.
// What has come once is kept, each file under a sign of its content. The site is built anew many times a day, and only what has changed since then has
// another sign and is fetched again. What no longer belongs to the game is thrown away. The code itself is left to the browser.
import { PACKED_AS, PICTURES, plainOf, SHAPE } from "./packed.js";

const SIGNS = import.meta.env.PROD ? __FILES__ : {}; // path in public/ -> sign of its content, see tools/assets/signs.mjs. The dev server's files change all the time
const BASE = import.meta.env.BASE_URL;
const STORE = "aythra-files"; // shared with the previews of pull requests, which lie on the same site
const AGAIN = [0.4, 1, 2.5, 5]; // s before each further try
const SPLIT = new RegExp(`(${SHAPE}|${PICTURES})\\?`.replaceAll(".", "\\.")); // models are only fetched in two parts
const PASSING = (status) => status >= 500 || status === 429 || status === 408; // it may be better in a moment

const pause = (seconds) => new Promise((done) => setTimeout(done, seconds * (0.7 + 0.6 * Math.random()) * 1000)); // not all of them at once

async function ask(url) {
  for (let tries = 0; ; tries++) {
    let why;
    try {
      const answer = await fetch(url);
      if (answer.ok) return answer;
      why = new Error(`${answer.status} for ${url}`);
      if (!PASSING(answer.status)) tries = Infinity;
    } catch (error) {
      why = error; // no net
    }
    if (tries >= AGAIN.length) throw why;
    await pause(AGAIN[tries]);
  }
}

/** A file's name with the sign of its content, or null for what is not kept. */
function signed(url) {
  const { origin, pathname } = new URL(url, location.href);
  if (origin !== location.origin || !pathname.startsWith(BASE)) return null;
  const path = pathname.slice(BASE.length);
  if (import.meta.env.PROD && path.startsWith("assets/")) return path; // the build has put a sign into the name
  const plain = plainOf(path);
  if (!Object.hasOwn(SIGNS, plain)) return null;
  return `${path}?v=${SIGNS[plain]}${plain === path ? "" : PACKED_AS}`;
}
const keyOf = (name) => `${location.origin}/kept/${name}`; // no such address exists, it is only a name

// A browser may have no room, or allow no store at all, as in a private window: then everything is fetched, as if there were none
const store = globalThis.caches?.open(STORE).catch(() => null) ?? Promise.resolve(null);
let last = Promise.resolve(); // one file is put away after the other, beside the loading

/** The answer of the server for this address, or what was kept of it. Fails when the file is not there, or does not come however often one asks. */
export async function fetchFile(url) {
  const name = signed(url);
  const kept = name && (await store);
  if (!kept) return ask(url);
  const here = await kept.match(keyOf(name)).catch(() => null);
  if (here) return here;
  const file = await (await ask(BASE + name)).blob(); // with the sign, or a browser might still have an older one
  last = last.then(() => kept.put(keyOf(name), new Response(file))).catch(() => {});
  return new Response(file);
}

/** Throws away what this version of the game no longer has. */
export async function tidy() {
  const kept = await store;
  if (!kept || !import.meta.env.PROD) return;
  const all = await (await ask(`${BASE}files.json`)).json().catch(() => null); // what the build has put into assets/
  if (!Array.isArray(all)) return;
  const assets = new Set(all);
  await last;
  for (const { url } of await kept.keys()) {
    const name = url.slice(keyOf("").length);
    if (name.startsWith("assets/") ? !assets.has(name) : name !== signed(BASE + name) || /\.glb/.test(name) && !SPLIT.test(name)) await kept.delete(url);
  }
}
