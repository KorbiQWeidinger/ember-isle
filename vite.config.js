import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { phoneFiles } from "./tools/assets/phone.mjs";

/** Path in public/boss -> a short sign of its content, for src/boss/address.js. */
const folder = resolve(import.meta.dirname, "public/boss");
const versions = Object.fromEntries(
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => resolve(entry.parentPath, entry.name))
    .map((file) => [file.slice(folder.length + 1).replaceAll("\\", "/"), createHash("sha1").update(readFileSync(file)).digest("hex").slice(0, 8)]),
);

/** What every page of the game has in common stands once, in src/core/page/: a page names the file in a comment. */
const shared = {
  name: "shared-page-parts",
  transformIndexHtml: {
    order: "pre",
    handler: (html) => html.replace(/^( *)<!-- (src\/core\/page\/\w+\.html) -->\n/gm, (_, indent, file) => readFileSync(resolve(import.meta.dirname, file), "utf8").replace(/^(?=.)/gm, indent)),
  },
};

export default {
  base: "/",
  plugins: [shared, phoneFiles()],
  define: { __BOSS_FILES__: JSON.stringify(versions) },
  worker: { format: "es" }, // the flight's worker comes in several files, like the pages
  build: {
    target: "es2022",
    // The start screen at /, the opening at /town/, and the boss at /fight/.
    rollupOptions: { input: ["index.html", "town/index.html", "fight/index.html"].map((page) => resolve(import.meta.dirname, page)) },
  },
};
