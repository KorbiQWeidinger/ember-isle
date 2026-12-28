// What src/core/files.js has to know to keep files in the browser: a short sign of the content of everything in public/, and what the build has named itself.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

const folder = resolve(import.meta.dirname, "../../public");

/** Path in public/ -> sign. */
export const signs = () => Object.fromEntries(
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .map((file) => [file.slice(folder.length + 1).replaceAll("\\", "/"), createHash("sha1").update(readFileSync(file)).digest("hex").slice(0, 10)]),
);

/** For vite.config.js: files.json, the names of all that lies in assets/. */
export const namedFiles = () => ({
  name: "named-files",
  generateBundle(_, bundle) {
    this.emitFile({ type: "asset", fileName: "files.json", source: JSON.stringify(Object.keys(bundle).filter((name) => name.startsWith("assets/") && !/\.(js|css)$/.test(name))) });
  },
});
