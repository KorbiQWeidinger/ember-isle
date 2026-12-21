// Generate the scout with Meshy's API from the reference views, rig her,
// and download the model plus walk/run animations into tools/out/.
//
//   NODE_USE_ENV_PROXY=1 node tools/meshy.mjs            # full run
//   NODE_USE_ENV_PROXY=1 node tools/meshy.mjs <taskId>   # resume rigging from a finished model task
//
// The API key is a network secret on the environment: the proxy adds it
// to requests for api.meshy.ai, so the bearer value below is only a dummy.
// Every API response is saved in tools/out/ so field names can be checked.
import { readFile, writeFile, mkdir } from "node:fs/promises";

const API = "https://api.meshy.ai/openapi/v1";
const OUT = new URL("./out/", import.meta.url);
const HEADERS = { Authorization: "Bearer proxy-supplied", "Content-Type": "application/json" };

async function call(method, path, body) {
  const res = await fetch(API + path, { method, headers: HEADERS, body: body && JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text}`);
  return JSON.parse(text);
}

async function poll(path, label) {
  for (;;) {
    const t = await call("GET", path);
    process.stdout.write(`\r${label}: ${t.status} ${t.progress ?? ""}%   `);
    if (t.status === "SUCCEEDED") {
      console.log();
      await writeFile(new URL(label + ".json", OUT), JSON.stringify(t, null, 2));
      return t;
    }
    if (t.status === "FAILED" || t.status === "CANCELED") throw new Error(`${label} ${t.status}: ${JSON.stringify(t.task_error ?? t)}`);
    await new Promise((r) => setTimeout(r, 8000));
  }
}

async function download(url, name) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${name} -> ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(new URL(name, OUT), buf);
  console.log(`saved tools/out/${name} (${(buf.length / 1e6).toFixed(1)} MB)`);
}

async function dataUri(file) {
  const b = await readFile(new URL("./reference/" + file, import.meta.url));
  return "data:image/png;base64," + b.toString("base64");
}

await mkdir(OUT, { recursive: true });
let modelTaskId = process.argv[2];

if (!modelTaskId) {
  const images = await Promise.all(["scout-front.png", "scout-side.png", "scout-back.png"].map(dataUri));
  const created = await call("POST", "/multi-image-to-3d", {
    image_urls: images,
    should_remesh: true,
    topology: "triangle",
    target_polycount: 30000,
    should_texture: true,
    enable_pbr: false,
  });
  modelTaskId = created.result;
  console.log("model task", modelTaskId);
}
const model = await poll(`/multi-image-to-3d/${modelTaskId}`, "model");
if (model.model_urls?.glb) await download(model.model_urls.glb, "scout-unrigged.glb");

const rig = await call("POST", "/rigging", { input_task_id: modelTaskId, height_meters: 1.45 });
console.log("rigging task", rig.result);
const rigged = await poll(`/rigging/${rig.result}`, "rigging");
const r = rigged.result ?? {};
if (r.rigged_character_glb_url) await download(r.rigged_character_glb_url, "scout-rigged.glb");
for (const [key, url] of Object.entries(r.basic_animations ?? {})) {
  if (typeof url === "string" && key.endsWith("glb_url")) await download(url, `scout-${key.replace("_glb_url", "")}.glb`);
}
console.log("Done. Check tools/out/*.json for anything this script did not download.");
