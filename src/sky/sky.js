// The sky between the pages: while a page loads, the Dawnwing flies above the clouds; when it is there, the bird dives and the clouds open.
// On the start screen it is the picture behind the words. Every page has it, by src/core/page/loading.html. The picture itself is in flight.js, drawn by worker.js,
// or by the page itself where a browser cannot do that.
import { onLeave } from "../boss/keep.js";
import { debug, note, readout } from "../core/page/debug.js";
import { PHONE } from "../core/phone.js";
import { firstOf } from "../progress.js";
import { DIVES } from "./dives.js";
import { createFlightMusic } from "./music.js";
import { REGIONS, regionOf } from "./regions.js";

const FALLING = "aythra-falling"; // kept from one page to the next: it is in the middle of a dive
const LATE = 16; // s until a flight that has not begun is given up
const PATIENCE = 6; // s the opening waits for a bird that is late

const base = import.meta.env.BASE_URL;
const element = document.getElementById("loading");
const page = /\/(town|fight)\//.exec(location.pathname)?.[1] ?? "title";
const params = new URLSearchParams(location.search);
const still = params.has("inspect"); // for tools/, which turn the clock by hand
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
  let flight = null; // { say, stop }: a flight that is drawn, see fly.js
  let flown = false; // the bird is where it belongs
  const steps = {}; // name -> what to call when the flight has come so far
  const come = Object.fromEntries(["there", "full", "flown"].map((step) => [step, new Promise((resolve) => (steps[step] = resolve))]));

  const measure = () => {
    const { clientWidth: w, clientHeight: h } = element;
    const ratio = Math.min(devicePixelRatio, w * h > 1.6e6 ? 1.25 : 1.75);
    return { width: Math.round(w * ratio), height: Math.round(h * ratio) };
  };
  const sized = new ResizeObserver(() => flight?.say({ say: "size", ...measure() })); // not the window, see stage.js
  function end() {
    sized.disconnect();
    flight?.say({ say: "end" });
    flight = null;
  }
  function tell(step) {
    if (step.numbers) return readout(step.numbers);
    note(`flight: ${step}`);
    if (step === "flown") flown = true;
    if (step !== "full") element.classList.add(step);
    steps[step]();
  }
  /** Without a flight there is the empty sky, and the name in plain letters. */
  function none(why) {
    if (!still) console.warn("No flight:", why);
    end();
    flown = false;
    element.classList.remove("there", "flown");
    element.classList.add("lost");
    for (const done of Object.values(steps)) done();
  }

  const files = Object.fromEntries(Object.entries({ bird: "sky/dawnwing.glb", clouds: "sky/clouds.webp", peaks: "sky/peaks.glb", sunrise: "sky/sunrise.webp", ...(page === "title" && { letters: "sky/letters.glb", words: "sky/words.glb" }) }).map(([name, path]) => [name, new URL(base + path, location.href).href]));
  const how = () => ({ ...measure(), files, region, falling, phone: PHONE, debug, seed: Math.floor(Math.random() * 1000) });
  /** Beside the page, on a thread of its own. */
  function beside(wrong) {
    const canvas = element.querySelector("canvas");
    if (!canvas.transferControlToOffscreen) throw new Error("this browser cannot draw beside the page");
    const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    flight = { say: (message) => worker.postMessage(message), stop: () => worker.terminate() };
    worker.onmessage = ({ data }) => (data.trouble ? wrong(data.trouble) : tell(data));
    worker.onerror = (event) => wrong(event.message);
    const offscreen = canvas.transferControlToOffscreen();
    worker.postMessage({ say: "begin", canvas: offscreen, ...how() }, [offscreen]);
  }
  /** In the page itself. Only for the start screen, which loads the game after it: they would take each other's pictures (see stock.js). */
  async function within(wrong) {
    const canvas = document.createElement("canvas");
    element.querySelector("canvas").replaceWith(canvas);
    const { startFlight } = await import("./fly.js");
    flight = startFlight({ canvas, ...how() }, tell, wrong);
  }
  function begin() {
    let over = false;
    const wrong = (why) => {
      if (over) return;
      over = true;
      flight?.stop?.();
      flight = null;
      if (page !== "title" || element.classList.contains("there")) return none(why);
      note(`flight beside the page: ${why}`);
      within(none).catch(none);
    };
    try {
      beside(wrong);
      setTimeout(() => !element.classList.contains("there") && wrong("it does not come"), LATE * 1000);
    } catch (error) {
      wrong(error.message);
    }
    sized.observe(element);
    onLeave(() => {
      const { stop } = flight ?? {};
      end();
      stop?.(); // the browser may put the page to sleep before the other thread has heard of it
    });
  }
  if (still) none();
  else begin();
  // Whatever happens to the flight, the game comes
  pause(LATE * 2.5).then(() => (steps.full(), pause(LATE))).then(steps.flown);

  let begun = falling ? 0 : null; // when the dive began, ms
  let chosen = null; // the start screen waits here until somebody says where to go
  let done;
  return {
    region,
    /** Kept when all of the flight is loaded, or there is none. */
    full: come.full,
    /** Kept when the bird is there and the name can be read. */
    flown: come.flown,
    /** Kept when the page behind it is ready. */
    ready: new Promise((resolve) => (done = resolve)),
    ctx: music.ctx,
    /** The page behind it is ready. Kept when somebody has said where to go: on the start screen that takes a while, elsewhere it is known. */
    async choice() {
      note("the game is ready");
      done();
      await chosen;
    },
    /**
     * It dives, as DIVES has it. When the promise is kept, there is nothing but white, and the world may begin behind it.
     * begins(lead): called when it turns downwards, with the s until then.
     */
    async dive(kind, begins = () => {}) {
      await this.choice();
      if (kind === "opening") await Promise.race([come.flown, pause(PATIENCE)]);
      if (flown) this.fall(kind);
      const left = flown ? Math.max(0, DIVES[kind].white - (performance.now() - begun) / 1000) : 0;
      begins(left);
      music.end(kind === "opening" ? 1.6 : 2);
      await pause(left);
      element.classList.add("white");
    },
    /** What one can choose, in letters of stone: see title.js. */
    words: (words) => flight?.say({ say: "choose", words }),
    /** It dives at once, whether the world is there or not: then it goes on falling through the white. */
    fall(kind) {
      if (begun !== null) return;
      begun = performance.now();
      flight?.say({ say: "unname" });
      flight?.say({ say: "dive", kind });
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
