import { copyFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { ADDRESSES } from "./src/gallery/catalogue.js";
import { CHAPTERS } from "./src/story/content.js";

// Pages with an address of their own: <name>/index.html, and every address it is shown at. The page finds out from
// location.pathname which one it is. Give its html <base href="/"> so that files like ./elf.glb are found from all of them.
const PAGES = {
  assets: ADDRESSES,
  story: ["story", ...Array.from({ length: CHAPTERS }, (_, i) => `story/${i + 1}`)],
};

// GitHub Pages only serves files that exist, so every address gets a copy of its page.
function pages() {
  let out;
  const pageOf = new Map(Object.entries(PAGES).flatMap(([name, addresses]) => addresses.map((address) => [address, name])));
  const rewrite = (server) => {
    server.middlewares.use((req, res, next) => {
      const [path, query] = req.url.split("?");
      const page = pageOf.get(path.replace(/^\/|\/$/g, ""));
      if (page) req.url = `/${page}/index.html${query ? `?${query}` : ""}`;
      next();
    });
  };
  return {
    name: "pages",
    configResolved: (config) => (out = resolve(config.root, config.build.outDir)),
    configureServer: rewrite,
    configurePreviewServer: rewrite,
    closeBundle() {
      for (const [address, page] of pageOf) {
        if (address === page) continue;
        mkdirSync(`${out}/${address}`, { recursive: true });
        copyFileSync(`${out}/${page}/index.html`, `${out}/${address}/index.html`);
      }
    },
  };
}

export default {
  base: "/",
  plugins: [pages()],
  build: {
    target: "es2022",
    assetsDir: "build", // "assets" is the gallery's address
    rollupOptions: { input: ["", ...Object.keys(PAGES)].map((name) => resolve(import.meta.dirname, name, "index.html")) },
  },
};
