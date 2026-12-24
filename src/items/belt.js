// The four things she carries. Each lies in one direction of the cross: up, right, down, left. What she has found and
// where she put it stays in the browser.

/** models: files in public/boss, shown together. turn: rad, how a model leans when it is shown. */
export const ITEMS = {
  sword: { name: "Sword and shield", use: "For close fights. The shield throws ice back.", models: [{ file: "characters/shield", size: 0.8, at: [0.02, -0.02, 0] }, { file: "characters/sword", size: 1.12, turn: -0.72, at: [0.02, 0, 0.16] }] },
  bow: { name: "Bow", use: "Reaches what flies.", models: [{ file: "items/quiver", size: 0.62, turn: 0.2, at: [0.12, 0.03, 0] }, { file: "items/bow", size: 1.08, turn: -0.5, at: [-0.05, 0, 0.14] }] },
  hammer: { name: "Hammer", use: "Breaks armour of ice.", models: [{ file: "items/hammer", size: 1.05, turn: -0.6 }] },
  lantern: { name: "Lantern", use: "Melts ice and lights fires.", models: [{ file: "items/lantern", size: 0.92 }] },
};
// For now she has all four from the beginning, for the last fight follows right after the town
const START = { found: { sword: 2, bow: 1, hammer: 1, lantern: 1 }, slots: ["sword", "bow", "hammer", "lantern"], hand: "sword" };

/** found: what she has at the beginning. key: where the browser keeps it, null for not at all. */
export function createBelt({ key = "ember-isle-belt", found = START.found } = {}) {
  let state = structuredClone({ ...START, found });
  try {
    const kept = key && JSON.parse(localStorage.getItem(key));
    const known = (id) => id === null || id in ITEMS;
    if (kept?.slots?.length === 4 && kept.slots.every(known) && kept.found?.[kept.hand]) state = { ...state, ...kept, found: { ...state.found, ...kept.found } };
  } catch {
    // A private window keeps nothing: she starts with what she has at the beginning.
  }
  const watchers = [];
  function save() {
    try {
      if (key) localStorage.setItem(key, JSON.stringify(state));
    } catch {
      // See above
    }
    for (const fn of watchers) fn(state);
  }
  return {
    /** The ids in the four directions, null where nothing is. */
    get slots() {
      return state.slots;
    },
    get hand() {
      return state.hand;
    },
    /** 0: not found yet. 1 to 3: how strong it is. */
    strength: (id) => state.found[id] ?? 0,
    /** What she has found and does not carry in one of the four directions. */
    get spare() {
      return Object.keys(state.found).filter((id) => state.found[id] && !state.slots.includes(id));
    },
    find(id, strength = 1) {
      state.found[id] = Math.max(state.found[id] ?? 0, strength);
      if (!state.slots.includes(id) && state.slots.includes(null)) state.slots[state.slots.indexOf(null)] = id;
      save();
    },
    /** Takes the thing in this direction into her hands. Returns false if there is none. */
    take(slot) {
      const id = state.slots[slot];
      if (!id || !state.found[id]) return false;
      if (state.hand !== id) {
        state.hand = id;
        save();
      }
      return true;
    },
    /** Puts a thing in a direction. What was there goes to where it came from. */
    put(id, slot) {
      const from = state.slots.indexOf(id);
      const before = state.slots[slot];
      if (from === slot) return;
      if (from >= 0) state.slots[from] = before;
      state.slots[slot] = id;
      if (!state.slots.includes(state.hand)) state.hand = state.slots.find((one) => one && state.found[one]) ?? state.hand;
      save();
    },
    watch: (fn) => watchers.push(fn),
  };
}
