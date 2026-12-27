// The sky between the pages: while a page loads, the Dawnwing flies above the clouds; when it is there, the bird dives and the clouds open.
// On the start screen it is the picture behind the words. Every page has it, by src/core/page/loading.html. The picture itself is in flight.js, drawn by worker.js.
import { firstOf } from "../progress.js";
import { DIVES } from "./dives.js";
import { createFlightMusic } from "./music.js";
import { REGIONS, regionOf } from "./regions.js";

const FALLING = "aythra-falling"; // kept from one page to the next: it is in the middle of a dive
const PATIENCE = 6; // s the opening waits for a bird that is late

const base = import.meta.env.BASE_URL;
const element = document.getElementById("loading");
const page = /\/(town|fight)\//.exec(location.pathname)?.[1] ?? "title";
const params = new URLSearchParams(location.search);
const still = params.has("inspect") || params.has("still"); // for tools/, which turn the clock by hand
const pause = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

/** Whether the page before has ended in a dive. */
function fell() {
  try {
    const falling = sessionStorage.getItem(FALLING) !== null;
    sessionStorage.removeItem(FALLING);
    return falling;
  } catch {
    return false;
  }
}

function createSky() {
  const falling = fell();
  const region = regionOf(page, firstOf(page) ?? (page === "town" ? "dawn" : null));
  element.style.setProperty("--white", REGIONS[region].white);
  element.classList.toggle("falling", falling);
  const music = createFlightMusic(`${base}sky/`);
  let worker = null;
  let here = false; // the bird can be seen
  let arrive;
  const there = new Promise((resolve) => (arrive = resolve));

  const measure = () => {
    const ratio = Math.min(devicePixelRatio, innerWidth * innerHeight > 1.6e6 ? 1.25 : 1.75);
    return { width: Math.round(innerWidth * ratio), height: Math.round(innerHeight * ratio) };
  };
  const resize = () => worker?.postMessage({ say: "size", ...measure() });
  function end() {
    removeEventListener("resize", resize);
    worker?.postMessage({ say: "end" });
    worker = null;
  }

  const canvas = element.querySelector("canvas");
  // An older browser, which cannot draw beside the page, shows the empty sky
  if (!still && canvas.transferControlToOffscreen) {
    try {
      worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }) => {
        if (data === "there") arrive((here = true)), element.classList.add("there");
        else if (data.trouble) console.warn("No flight:", data.trouble), arrive(), end();
      };
      worker.onerror = (event) => (console.warn("No flight:", event.message), arrive(), end());
      const offscreen = canvas.transferControlToOffscreen();
      const files = Object.fromEntries(Object.entries({ bird: "sky/dawnwing.glb", clouds: "sky/clouds.webp", peaks: "sky/peaks.glb", sunrise: "sky/sunrise.webp", ...(page === "title" && { letters: "sky/letters.glb" }) }).map(([name, path]) => [name, new URL(base + path, location.href).href]));
      worker.postMessage({ say: "begin", canvas: offscreen, ...measure(), files, region, falling, seed: Math.floor(Math.random() * 1000) }, [offscreen]);
      addEventListener("resize", resize);
    } catch (error) {
      console.warn("No flight:", error.message);
      arrive();
    }
  } else arrive();

  let begun = falling ? 0 : null; // when the dive began, ms
  let chosen = null; // the start screen waits here until somebody says where to go
  return {
    region,
    ctx: music.ctx,
    /**
     * It dives, as DIVES has it. When the promise is kept, there is nothing but white, and the world may begin behind it.
     * begins(lead): called when it turns downwards, with the s until then.
     */
    async dive(kind, begins = () => {}) {
      await chosen;
      if (kind === "opening") await Promise.race([there, pause(PATIENCE)]);
      if (here) this.fall(kind);
      const left = here ? Math.max(0, DIVES[kind].white - (performance.now() - begun) / 1000) : 0;
      begins(left);
      music.end(kind === "opening" ? 1.6 : 2);
      await pause(left);
      element.classList.add("white");
    },
    /** It dives at once, whether the world is there or not: then it goes on falling through the white. */
    fall(kind) {
      if (begun !== null) return;
      begun = performance.now();
      worker?.postMessage({ say: "unname" });
      worker?.postMessage({ say: "dive", kind });
    },
    /** It goes on falling on the next page. */
    async plunge(kind, href) {
      this.fall(kind);
      await pause(DIVES[kind].white);
      try {
        sessionStorage.setItem(FALLING, "");
      } catch {
        // Then it flies there once more
      }
      location.href = href;
    },
    /** It goes on flying, however ready the world is, until this promise is kept. */
    until(promise) {
      chosen = promise;
    },
    /** The clouds open. quick: at once. */
    clear(quick = false) {
      element.classList.add("white", "done");
      music.end(1);
      setTimeout(() => (end(), element.remove()), quick ? 0 : 1300);
    },
  };
}

/** The one sky of this page. */
export const sky = createSky();

/** Up into the clouds, and on to another page, which begins in the same clouds. */
export function ascend(href) {
  const clouds = document.createElement("div");
  clouds.className = "loading white rising";
  const [, to, at] = /(town|fight)?\/?(?:\?at=(\w+))?$/.exec(href) ?? [];
  clouds.style.setProperty("--white", REGIONS[regionOf(to, at)].white);
  document.body.append(clouds);
  setTimeout(() => (location.href = href), 1100);
}
