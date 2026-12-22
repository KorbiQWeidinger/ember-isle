import { copyFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { CATALOGUE } from "./src/gallery/catalogue.js";
import { CHAPTERS } from "./src/story/content.js";

// Pages with an address of their own. Each is <name>/index.html, shown at /<name>, and the same page is also
// shown at /<name>/1 up to /<name>/<numbered>; it reads the number from location.pathname.
// Give the page's html <base href="/"> so that files like ./elf.glb are found from every address.
const PAGES = {
  assets: { numbered: CATALOGUE.length },
  story: { numbered: CHAPTERS },
};

// GitHub Pages only serves files that exist, so every address gets a copy of its page.
function pages() {
  let out;
  const own = new RegExp(`^/(${Object.keys(PAGES).join("|")})(/\\d+)?/?(?=$|\\?)`);
  const rewrite = (server) => {
    server.middlewares.use((req, res, next) => {
      req.url = req.url.replace(own, "/$1/index.html");
      next();
    });
  };
  return {
    name: "pages",
    configResolved: (config) => (out = resolve(config.root, config.build.outDir)),
    configureServer: rewrite,
    configurePreviewServer: rewrite,
    closeBundle() {
      for (const [name, { numbered }] of Object.entries(PAGES)) {
        for (let nr = 1; nr <= numbered; nr++) {
          mkdirSync(`${out}/${name}/${nr}`, { recursive: true });
          copyFileSync(`${out}/${name}/index.html`, `${out}/${name}/${nr}/index.html`);
        }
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
