// The loading screen: a dead crystal that fills with fire as the world arrives (for the game its markup is in
// index.html, so it is there before any of the game is; styles: loading.css). Files are fetched here first, which is what the fire follows;
// the loaders of the game then find them in three.js' cache.
import * as THREE from "three";

// Megabytes of each file, for the share of the fire it lights.
export const SIZES = {
  "./elf.glb": 3.8,
  "./fox.glb": 2.5,
  "./golem.glb": 3.4,
  "./world.glb": 9.9,
  "./trees.glb": 8.4,
  "./plants.glb": 0.5,
  "./props/cottage.glb": 3.3,
  "./props/lantern.glb": 2.5,
  "./props/crystal.glb": 0.9,
  "./props/slam.glb": 0.2,
  "./props/blade.glb": 0.5,
  "./elder.glb": 3.6,
  "./props/staff.glb": 0.2,
  "./props/guide.glb": 1.2,
  "./innkeeper.glb": 5.2,
  "./props/innkeeper-tools.glb": 2.8,
};
// Only shown in the gallery so far, so the game does not wait for them.
const NOT_IN_GAME = ["./elder.glb", "./props/staff.glb", "./props/guide.glb", "./innkeeper.glb", "./props/innkeeper-tools.glb"];
const FETCHED = 0.86; // of the fire; the rest is unpacking and the first picture

// The crystal for pages that do not have it in their html.
const EMBERS = [[-46, 0.2, 4.2], [31, 1.1, 3.7], [-12, 1.9, 4.9], [58, 2.6, 4.4], [-70, 3.1, 5.2], [12, 3.6, 4], [-30, 2.2, 5.6], [44, 0.7, 5]];
const CRYSTAL = `<div class="warmth"></div><div class="stone">
  <img src="./loading/crystal-cold.webp" alt=""><img class="lit" src="./loading/crystal-lit.webp" alt="">
  <div class="embers">${EMBERS.map(([x, wait, time]) => `<i style="--x:${x}px;animation-delay:-${wait}s;animation-duration:${time}s"></i>`).join("")}</div></div>`;

/** Puts a cold crystal over `parent`. */
export function placeCrystal(parent) {
  const root = document.createElement("div");
  root.className = "loading inside";
  root.innerHTML = CRYSTAL;
  parent.append(root);
  return root;
}

/** Fetches models into three.js' cache. onShare(0 to 1) follows. Files that fail are left to their own loaders. */
export async function fetchModels(files, onShare) {
  THREE.Cache.enabled = true;
  const loader = new THREE.FileLoader().setResponseType("arraybuffer");
  const total = files.reduce((a, f) => a + SIZES[f], 0);
  const got = {};
  const tell = () => onShare(files.reduce((a, f) => a + SIZES[f] * (got[f] ?? 0), 0) / total);
  await Promise.all(
    files.map(async (file) => {
      try {
        await loader.loadAsync(file, (e) => {
          got[file] = Math.min(1, e.loaded / (SIZES[file] * 1e6));
          tell();
        });
      } catch (err) {
        console.error(`Could not fetch ${file}`, err);
      }
      got[file] = 1;
      tell();
    }),
  );
}

/** root: the element with the crystal; it is removed at the end. */
export function createLoading(root = document.getElementById("loading")) {
  let shown = 0;
  const raise = (share) => {
    shown = Math.max(shown, share);
    root?.style.setProperty("--fire", `${(shown * 100).toFixed(1)}%`);
  };

  return {
    /** Fetches these models, by default everything the first chapter needs. */
    fetch(files = Object.keys(SIZES).filter((f) => !NOT_IN_GAME.includes(f))) {
      return fetchModels(files, (share) => raise(FETCHED * share));
    },
    /** 0 to 1 of what is left after fetching. */
    step(share) {
      raise(FETCHED + (1 - FETCHED) * share);
    },
    /** The crystal blazes up and gives way to what is behind it. keep: leaves the files in the cache for later. */
    finish({ keep = false } = {}) {
      if (!keep) {
        THREE.Cache.enabled = false;
        THREE.Cache.clear();
      }
      raise(1);
      if (!root) return;
      root.classList.add("done");
      setTimeout(() => root.remove(), 2600);
    },
  };
}
