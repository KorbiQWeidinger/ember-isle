import { resolve } from "node:path";

export default {
  base: "/",
  build: {
    target: "es2022",
    // The boss fight as the start page, and the dressing room at /wardrobe/.
    rollupOptions: { input: ["index.html", "wardrobe/index.html"].map((page) => resolve(import.meta.dirname, page)) },
  },
};
