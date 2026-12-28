// What she wears, as the menu shows it: beside the belt with its four things, and on the same rune. Everything belongs together and is put on at once.

/** garment: the material of the model in public/heroine, see heroine.json. */
export const CLOTHES = {
  tunic: { name: "Village tunic", use: "Cream and red, with a leather belt and pouch.", models: [{ file: "clothes/coat", size: 0.98 }] },
  boots: { name: "Leather boots", use: "Made for long ways.", models: [{ file: "clothes/boots", size: 0.68 }] },
  trousers: { name: "Brown trousers", use: "Good for climbing.", models: [{ file: "clothes/trousers", size: 0.92 }] },
};

/** put(): what happens in the world when she puts them on. Returns the same as createBelt(), as far as the menu asks for it. */
export function createClothes(put = () => {}) {
  return {
    things: CLOTHES,
    slots: ["tunic", "boots", null, "trousers"],
    worn: true,
    put, // the part of the game may set its own
    strength: () => 1,
    /** All of them in one go. Returns whether they were still off. */
    take() {
      if (this.worn) return false;
      this.put();
      return true;
    },
  };
}
