// Brings in what catalogue.js lists. Every kind of entry has a loader here; a new enemy or character only needs one
// more, and its page and card follow from what the loader returns:
//   { root,            what to look at, standing on the ground at the middle, front towards +Z
//     box,             its bounds in metres
//     colliders,       what she cannot walk through, see props.js; [] if it takes care of that itself
//     floors,          places to stand on, see props.js (optional)
//     aside,           rad the camera starts to the side of her (optional), so that she does not hide what matters
//     update(dt, now, arena),  moves it (optional). arena: { player, vulnerable, ready } on its own page, null on a card
//     enemy }          someone to fight (optional): what duel.js asks for, plus reset(), pushOut() and clearView()
import * as THREE from "three";
import { loadElder } from "../elder.js";
import { loadElf } from "../elf.js";
import { loadFox } from "../fox.js";
import { loadGolem } from "../golem.js";
import { loadProp, PROPS } from "../props.js";
import { GATE_POSTS, GOLD, loadPieces, NEEDLES } from "../scenery.js";
import { loadStaff } from "../staff.js";
import { createBlade, HILT, LENGTH } from "../sword.js";
import { CATALOGUE } from "./catalogue.js";

const STEP_OVER = 1.2; // m: what is higher up does not stop her
const REMATCH = 5; // s after he is beaten
const NEAR = 3.6; // m from which the elder turns to her
const GONE = 7; // m at which he lets his staff go again
const TRUNK = { oak: 0.9, pine: 0.55 };

const round = (r, h) => [{ type: "circle", x: 0, z: 0, r, h }];

/** Someone who only stands there. */
async function character(form, radius) {
  const group = new THREE.Group();
  group.add(form.root);
  form.update(0, 0);
  return { root: group, box: new THREE.Box3().setFromObject(group), colliders: round(radius, 0), update: (dt) => form.update(dt, 0) };
}

// Calm until she strikes him first, so that one can walk around him; after a fight he is soon ready for another.
async function golem() {
  const group = new THREE.Group();
  const nobody = new THREE.Vector3(0, 0, 1000);
  let arena = null;
  const him = await loadGolem(group, {
    props: { resolveCollisions() {} },
    home: { x: 0, z: 0, heading: 0 },
    kneels: true,
    rematch: REMATCH,
    onHit: (dx, dz) => arena?.onHit(dx, dz),
    onShake: (power) => arena?.onShake(power),
  });
  him.update(0, nobody, 0, false, false);
  return {
    root: group,
    box: new THREE.Box3().setFromObject(him.root),
    colliders: [],
    enemy: him,
    update(dt, now, here) {
      arena = here;
      if (here) him.update(dt, here.player.pos, here.player.pos.y, here.vulnerable, here.ready && him.engaged);
      else him.update(dt, nobody, 0, false, false);
    },
  };
}

// He greets her when she comes near, calls his staff and goes on talking with it in his hand. On a card he already has it.
async function elder() {
  const him = await loadElder();
  const group = new THREE.Group();
  group.add(him.root, him.embers);
  him.arm(true);
  him.update(0);
  const box = new THREE.Box3().setFromObject(him.root);
  const face = new THREE.Vector3();
  let met = false;
  let since = 0; // s since she came near, or since his last gesture
  let gesture = 0;
  let onPage = false;
  return {
    root: group,
    box,
    aside: -0.42,
    colliders: [{ type: "circle", x: 0, z: 0, r: 0.32, h: 0 }, { type: "circle", x: -0.47, z: 0.3, r: 0.06, h: 0 }],
    update(dt, now, here) {
      if (!here) {
        if (onPage) him.arm(true);
        onPage = false;
        return him.update(dt);
      }
      if (!onPage) {
        him.arm(false);
        met = false;
        since = 0;
      }
      onPage = true;
      const away = Math.hypot(here.player.pos.x, here.player.pos.z);
      const near = away < NEAR || (met && away < GONE);
      since = near ? since + dt : 0;
      if (!near) {
        if (him.armed) him.dismiss();
        met = false;
      } else if (!him.busy) {
        if (!met && since > 2.4) {
          him.talk("talkright");
          met = true;
          gesture = 0;
          since = 0;
        } else if (met && !him.armed && since > 1) {
          him.summon();
          since = 1.5; // so that the first words come soon after
        } else if (him.armed && since > 6) {
          him.talk(gesture++ % 2 ? "talklong" : "talkhands");
          since = 0;
        }
      }
      him.update(dt, 0, { watch: near ? face.copy(here.player.pos).setY(here.player.pos.y + 1.45) : null });
    },
  };
}

async function staff() {
  const it = await loadStaff();
  const group = new THREE.Group();
  group.add(it.root, it.embers);
  return { root: group, box: new THREE.Box3().setFromObject(it.root), colliders: round(0.08, 0), update: (dt) => it.update(dt) };
}

async function prop({ file }) {
  const entry = PROPS.find((p) => p.url.endsWith(`/${file}.glb`));
  const { model, box, update } = await loadProp(entry);
  const root = new THREE.Group();
  root.add(model);
  const larger = (list) => list?.map((c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, typeof v === "number" ? v * (entry.scale ?? 1) : v])));
  return { root, box, update, colliders: larger(entry.colliders), floors: larger(entry.floors) };
}

function blade() {
  const uniforms = { time: { value: 0 }, lit: { value: 1 } };
  const sword = createBlade(uniforms);
  sword.traverse((o) => (o.castShadow = true));
  // Stuck in the ground.
  sword.rotation.set(0.1, 0, Math.PI - 0.12);
  sword.position.y = HILT + LENGTH - 0.12;
  const root = new THREE.Group();
  root.add(sword);
  const box = new THREE.Box3().setFromObject(root);
  box.min.y = 0;
  return { root, box, colliders: round(0.12, 0), update: (dt) => (uniforms.time.value += dt) };
}

let pieces; // the file with all of them is unpacked once
async function piece({ file }) {
  pieces ??= loadPieces().catch((err) => {
    pieces = null;
    throw err;
  });
  const { geometry, material, base } = (await pieces)(`${file}_0`);
  // One copy, because the leaves take their colour from the copy.
  const mesh = new THREE.InstancedMesh(geometry, material, 1);
  mesh.setMatrixAt(0, base);
  const wood = file.split("_")[0];
  if (wood in TRUNK) mesh.setColorAt(0, new THREE.Color((wood === "oak" ? GOLD : NEEDLES)[0]));
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  const root = new THREE.Group();
  root.add(mesh);

  geometry.computeBoundingBox();
  const box = geometry.boundingBox.clone().applyMatrix4(base);
  let colliders;
  if (file === "gate") colliders = GATE_POSTS;
  else if (wood in TRUNK) colliders = round(TRUNK[wood], 4);
  else {
    const low = new THREE.Box3();
    const p = new THREE.Vector3();
    const at = geometry.attributes.position;
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i).applyMatrix4(base);
      if (p.y < STEP_OVER) low.expandByPoint(p);
    }
    const c = low.getCenter(new THREE.Vector3());
    const s = low.getSize(p);
    colliders = [{ type: "box", x: c.x, z: c.z, hx: s.x * 0.44, hz: s.z * 0.44, h: box.max.y }];
  }
  return { root, box, colliders };
}

const KINDS = {
  hero: { file: () => "./elf.glb", load: async () => character(await loadElf(), 0.3) },
  fox: { file: () => "./fox.glb", load: async () => character(await loadFox(), 0.45) },
  golem: { file: () => "./golem.glb", load: golem },
  prop: { file: (entry) => `./props/${entry.file}.glb`, load: prop },
  blade: { load: blade },
  elder: { file: () => ["./elder.glb", "./props/staff.glb"], load: elder },
  staff: { file: () => "./props/staff.glb", load: staff },
  piece: { file: () => "./world.glb", load: piece },
};

/** The files number nr needs, for the loading animation. */
export function filesOf(nr) {
  const entry = CATALOGUE[nr - 1];
  const file = KINDS[entry.kind].file?.(entry);
  return file ? [file].flat() : [];
}

const loaded = new Map();

/** Number nr of the catalogue. Loaded once; whoever shows it takes `root` into its own scene. */
export function loadAsset(nr) {
  if (!loaded.has(nr)) {
    const entry = CATALOGUE[nr - 1];
    const asset = Promise.resolve(KINDS[entry.kind].load(entry));
    loaded.set(nr, asset);
    asset.catch(() => loaded.delete(nr)); // so that it can be tried again
  }
  return loaded.get(nr);
}

/** Sends shaders and textures to the graphics card, so nothing stutters when it is first drawn. */
export async function warmUp(renderer, root, camera, scene) {
  const textures = new Set();
  root.traverse((o) => {
    for (const mat of [o.material].flat()) for (const v of Object.values(mat ?? {})) if (v?.isTexture) textures.add(v);
  });
  for (const t of textures) {
    renderer.initTexture(t);
    await new Promise((next) => setTimeout(next));
  }
  await renderer.compileAsync(root, camera, scene);
}
