// Every visible asset comes from Meshy (CLAUDE.md). Stops the build when a model, a picture or a shape made by code is on no list in assets/.
// usage: node tools/assets/check.mjs [folder of the repository]
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { extname, join, resolve } from "node:path";

/** Home-made things from before the rule that still wait for a Meshy piece. This number only ever goes down, and all of them are gone. */
const OLD = 0;

const ASSET = new Set(".glb .gltf .fbx .obj .stl .ply .usdz .png .jpg .jpeg .webp .avif .gif .svg .ktx2 .basis .hdr .exr .env .dds .mp4 .webm".split(" "));
const CODE = new Set([".js", ".mjs", ".ts", ".jsx", ".tsx", ".html"]);
const SKIP = new Set(["node_modules", "dist", "tools", "docs", "assets"]); // not part of the site
/** Shapes and pictures made by code, in Babylon.js, and in Three.js should it ever come back. */
const SHAPE = new RegExp([
  String.raw`\bnew\s+(?:\w+\.)?(\w*(?:Geometry|VertexData|CanvasTexture|DataTexture|DynamicTexture|RawTexture|OffscreenCanvas))\s*\(`,
  String.raw`\bnew\s+(Mesh)\s*\(`,
  String.raw`\b(RawTexture|VertexData|MeshBuilder|Mesh)\.Create\w+\s*\(`,
  String.raw`(?<![\w.])(Create(?:Tiled|Dashed|Greased|Ico|Geodesic|Torus)?(?:Box|Sphere|Goldberg|Polyhedron|Cylinder|Capsule|Torus|Knot|Disc|Plane|Ground\w*|Lathe|Ribbon|Tube|Extru\w+|Polygon\w*|Line\w*|Decal|Text))\s*\(`,
  "createElement\\(\\s*[\"'`](canvas)[\"'`]",
].join("|"), "g");
const PURPOSES = ["carrier", "effect", "unseen", "old"];

const root = resolve(process.argv[2] ?? join(import.meta.dirname, "../.."));
const problems = [];
const notes = [];

const files = readdirSync(root, { withFileTypes: true })
  .filter((entry) => !entry.name.startsWith(".") && !SKIP.has(entry.name))
  .flatMap((entry) =>
    entry.isDirectory()
      ? readdirSync(join(root, entry.name), { recursive: true, withFileTypes: true })
          .filter((inner) => inner.isFile())
          .map((inner) => join(inner.parentPath, inner.name).slice(root.length + 1).replaceAll("\\", "/"))
      : [entry.name],
  );

const listed = new Set();
const allowed = new Map(); // "file shape" -> how often
let old = 0;
const folder = join(root, "assets");
const filled = (value) => typeof value === "string" && value.trim() !== "";
for (const name of existsSync(folder) ? readdirSync(folder).filter((file) => file.endsWith(".json")) : []) {
  const list = JSON.parse(readFileSync(join(folder, name), "utf8"));
  for (const entry of list.assets ?? []) {
    const label = `assets/${name}: ${entry.files?.[0] ?? "an entry without files"}`;
    if (!filled(entry.picture)) problems.push(`${label}: "picture" is missing. Which picture in our style was it made from?`);
    if (!filled(entry.meshy) && !filled(entry.korbi)) problems.push(`${label}: "meshy" is missing. Which Meshy order made it?`);
    for (const file of entry.files ?? []) {
      listed.add(file);
      if (!existsSync(join(root, file))) notes.push(`assets/${name}: ${file} is gone, take it off the list`);
    }
  }
  // Light is no thing to look at: a measured glow around everything, which only shines back from Meshy's surfaces
  for (const { file, why } of list.light ?? []) {
    if (!/\.(env|hdr|exr)$/.test(file) || !filled(why)) problems.push(`assets/${name}: ${file}: "light" is for .env, .hdr and .exr, with a "why"`);
    else listed.add(file);
  }
  for (const { file, shape, count, as, why } of list.code ?? []) {
    const label = `assets/${name}: ${shape} in ${file}`;
    if (!PURPOSES.includes(as)) problems.push(`${label}: "as" has to be one of ${PURPOSES.join(", ")}`);
    if (!filled(why)) problems.push(`${label}: "why" is missing`);
    if (!Number.isInteger(count) || count < 1) problems.push(`${label}: "count" has to be a whole number from 1`);
    if (as === "old") {
      old += count;
      if (name !== "old.json") problems.push(`${label}: "old" is only for what was there before the rule. Order the piece from Meshy`);
    }
    allowed.set(`${file} ${shape}`, (allowed.get(`${file} ${shape}`) ?? 0) + count);
  }
}
if (old > OLD) problems.push(`assets/old.json: ${old} home-made things, at most ${OLD} are left from before the rule. No new ones`);

for (const file of files) {
  const kind = extname(file).toLowerCase();
  if (ASSET.has(kind) && !listed.has(file)) problems.push(`${file}: on no list in assets/. Which picture and which Meshy order is it from?`);
  if (!CODE.has(kind)) continue;
  const found = new Map();
  for (const [, ...kinds] of readFileSync(join(root, file), "utf8").matchAll(SHAPE)) {
    const name = kinds.find(Boolean);
    found.set(name, (found.get(name) ?? 0) + 1);
  }
  for (const [shape, count] of found) {
    const may = allowed.get(`${file} ${shape}`) ?? 0;
    if (count > may) problems.push(`${file}: makes ${count} x ${shape} in code, ${may} allowed. Visible things come from Meshy`);
  }
}

for (const note of notes) console.log(`note: ${note}`);
if (problems.length) {
  console.error(`\nNot everything here comes from Meshy (${problems.length}):\n`);
  for (const problem of problems) console.error(`  ${problem}`);
  console.error("\nThe rule: CLAUDE.md. The lists: assets/README.md. Credits missing? Ask Korbi, do not make it yourself.\n");
  process.exit(1);
}
console.log(`Assets: ${listed.size} on the lists, all accounted for. Home-made ones still to replace: ${old}`);
