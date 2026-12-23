// What the character wears: one garment per slot. Changing it touches the garment and the covered regions, nothing else.
import { fitGarment } from "./garment.js";

export function createWardrobe({ character, items, loader, prepare }) {
  const garments = new Map(); // item id -> promise of its mesh, kept after the first load
  const slots = new Map(); // slot -> { item, garment } that is worn
  const wanted = new Map(); // slot -> latest wish, so that a slow download cannot undo a newer choice

  function load(item) {
    if (!garments.has(item.id)) {
      const garment = loader.loadAsync(item.asset).then(async (gltf) => {
        const mesh = fitGarment(gltf, character);
        await prepare(mesh);
        return mesh;
      });
      garment.catch(() => garments.delete(item.id)); // the next try downloads again
      garments.set(item.id, garment);
    }
    return garments.get(item.id);
  }

  function put(slot, worn) {
    slots.get(slot)?.garment.removeFromParent();
    if (worn) {
      slots.set(slot, worn);
      character.mesh.parent.add(worn.garment);
    } else {
      slots.delete(slot);
    }
    character.hideRegions(new Set([...slots.values()].flatMap(({ item }) => item.covers)));
  }

  return {
    available: (item) => Boolean(item.asset) && item.fits.body === character.id && item.fits.rig === character.rig,
    worn: (slot) => slots.get(slot)?.item.id ?? null,
    /** The mesh of an item he is wearing. */
    garment: (id) => [...slots.values()].find(({ item }) => item.id === id)?.garment,

    /** Starts the download early, for example when a garment is picked up. */
    fetch(id) {
      load(items.find((i) => i.id === id)).catch(() => {}); // equip() reports it
    },

    async equip(id) {
      const item = items.find((i) => i.id === id);
      if (!item || !this.available(item)) throw new Error(`"${id}" is not available for this character`);
      const wish = Symbol(id);
      wanted.set(item.slot, wish);
      const garment = await load(item);
      if (wanted.get(item.slot) === wish) put(item.slot, { item, garment });
    },

    remove(slot) {
      wanted.delete(slot);
      put(slot, null);
    },
  };
}
