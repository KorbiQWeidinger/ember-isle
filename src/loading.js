// The loading screen: a dead crystal that fills with fire as the world arrives (markup and styles are in index.html,
// so it is there before any of the game is). Files are fetched here first, which is what the fire follows;
// the loaders of the game then find them in three.js' cache.
import * as THREE from "three";

// Megabytes of each file, for the share of the fire it lights.
const FILES = {
  "./elf.glb": 3.8,
  "./fox.glb": 2.5,
  "./golem.glb": 3.4,
  "./world.glb": 10.2,
  "./props/cottage.glb": 3.3,
  "./props/lantern.glb": 2.5,
  "./props/crystal.glb": 0.9,
};
const FETCHED = 0.86; // of the fire; the rest is unpacking and the first picture

export function createLoading() {
  const root = document.getElementById("loading");
  const show = (share) => root?.style.setProperty("--fire", `${(share * 100).toFixed(1)}%`);
  let shown = 0;
  const raise = (share) => {
    shown = Math.max(shown, share);
    show(shown);
  };

  return {
    /** Fetches everything the first chapter needs. Files that fail are left to their own loaders. */
    async fetch() {
      THREE.Cache.enabled = true;
      const loader = new THREE.FileLoader().setResponseType("arraybuffer");
      const total = Object.values(FILES).reduce((a, b) => a + b);
      const got = {};
      const tell = () => raise((FETCHED * Object.entries(FILES).reduce((a, [f, mb]) => a + mb * (got[f] ?? 0), 0)) / total);
      await Promise.all(
        Object.entries(FILES).map(async ([file, mb]) => {
          try {
            await loader.loadAsync(file, (e) => {
              got[file] = Math.min(1, e.loaded / (mb * 1e6));
              tell();
            });
          } catch (err) {
            console.error(`Could not fetch ${file}`, err);
          }
          got[file] = 1;
          tell();
        }),
      );
    },
    /** 0 to 1 of what is left after fetching. */
    step(share) {
      raise(FETCHED + (1 - FETCHED) * share);
    },
    /** The crystal blazes up and gives way to the game. */
    finish() {
      THREE.Cache.enabled = false;
      THREE.Cache.clear();
      raise(1);
      if (!root) return;
      root.classList.add("done");
      setTimeout(() => root.remove(), 2600);
    },
  };
}
