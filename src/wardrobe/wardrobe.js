// What the character wears: one garment per slot, made of one or several pieces. Changing it touches the garment and the covered regions, nothing else.
import { fitGarment } from "./garment.js";

export function createWardrobe({ character, items, loader, prepare }) {
  const pieces = new Map(); // file -> promise of its mesh, kept after the first load and shared by all items that have it
  const slots = new Map(); // slot -> { item, meshes } that is worn
  const wanted = new Map(); // slot -> latest wish, so that a slow download cannot undo a newer choice

  function loadPiece(file) {
    if (!pieces.has(file)) {
      const piece = loader.loadAsync(file).then(async (gltf) => {
        const mesh = fitGarment(gltf, character);
        await prepare(mesh);
        return mesh;
      });
      piece.catch(() => pieces.delete(file)); // the next try downloads again
      pieces.set(file, piece);
    }
    return pieces.get(file);
  }
  /** All pieces or none: a coat never shows without its belt. */
  const load = (item) => Promise.all(item.assets.map(loadPiece));

  function put(slot, worn) {
    for (const mesh of slots.get(slot)?.meshes ?? []) mesh.removeFromParent();
    if (worn) {
      slots.set(slot, worn);
      character.mesh.parent.add(...worn.meshes);
    } else {
      slots.delete(slot);
    }
    character.hideRegions(new Set([...slots.values()].flatMap(({ item }) => item.covers)));
  }

  return {
    available: (item) => Boolean(item.assets?.length) && item.fits.body === character.id && item.fits.rig === character.rig,
    worn: (slot) => slots.get(slot)?.item.id ?? null,
    /** The meshes of an item, while she is wearing it. */
    meshes: (id) => [...slots.values()].find(({ item }) => item.id === id)?.meshes ?? [],

    /** Starts the download early, for example when a garment is picked up. */
    fetch(id) {
      load(items.find((i) => i.id === id)).catch(() => {}); // equip() reports it
    },

    async equip(id) {
      const item = items.find((i) => i.id === id);
      if (!item || !this.available(item)) throw new Error(`"${id}" is not available for this character`);
      const wish = Symbol(id);
      wanted.set(item.slot, wish);
      const meshes = await load(item);
      if (wanted.get(item.slot) === wish) put(item.slot, { item, meshes });
    },

    remove(slot) {
      wanted.delete(slot);
      put(slot, null);
    },
  };
}
