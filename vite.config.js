import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { phoneFiles } from "./tools/assets/phone.mjs";
import { namedFiles, signs } from "./tools/assets/signs.mjs";

const files = signs();
/** What a page fetches ahead has the address the game will ask for, with its sign. */
const signed = (html) => html.replace(/(<link rel="preload" href="\/)([^"?]+)"/g, (whole, start, path) => (files[path] ? `${start}${path}?v=${files[path]}"` : whole));
/** What every page of the game has in common stands once, in src/core/page/: a page names the file in a comment. */
const shared = {
  name: "shared-page-parts",
  transformIndexHtml: {
    order: "pre",
    handler: (html, { server }) => (server ? (html) => html : signed)(html.replace(/^( *)<!-- (src\/core\/page\/\w+\.html) -->\n/gm, (_, indent, file) => readFileSync(resolve(import.meta.dirname, file), "utf8").replace(/^(?=.)/gm, indent))),
  },
};
/** Safari runs a worker's first file twice when another file imports from it, see src/sky/worker.js. */
const lonelyWorker = {
  name: "lonely-worker",
  generateBundle(_, bundle) {
    const chunks = Object.values(bundle).filter(({ type }) => type === "chunk");
    const firsts = chunks.filter(({ isEntry }) => isEntry).map(({ fileName }) => fileName);
    const guest = chunks.find(({ imports, dynamicImports }) => [...imports, ...dynamicImports].some((name) => firsts.includes(name)));
    if (guest) this.error(`${guest.fileName} imports from the worker's first file (${firsts}): Safari would run that twice`);
  },
};

export default {
  base: "/",
  plugins: [shared, phoneFiles(), namedFiles()],
  define: { __FILES__: JSON.stringify(files) },
  worker: { format: "es", plugins: () => [lonelyWorker] }, // the flight's worker comes in several files, like the pages
  build: {
    target: "es2022",
    // The start screen at /, the opening at /town/, and the boss at /fight/.
    rollupOptions: { input: ["index.html", "town/index.html", "fight/index.html"].map((page) => resolve(import.meta.dirname, page)) },
  },
};
