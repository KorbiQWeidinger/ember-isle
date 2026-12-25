import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

/** Path in public/boss -> a short sign of its content, for src/boss/address.js. */
const folder = resolve(import.meta.dirname, "public/boss");
const versions = Object.fromEntries(
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => resolve(entry.parentPath, entry.name))
    .map((file) => [file.slice(folder.length + 1).replaceAll("\\", "/"), createHash("sha1").update(readFileSync(file)).digest("hex").slice(0, 8)]),
);

export default {
  base: "/",
  define: { __BOSS_FILES__: JSON.stringify(versions) },
  build: {
    target: "es2022",
    // The start screen at /, the opening at /town/, the boss at /fight/, and the dressing room at /wardrobe/.
    rollupOptions: { input: ["index.html", "town/index.html", "fight/index.html", "wardrobe/index.html"].map((page) => resolve(import.meta.dirname, page)) },
  },
};
