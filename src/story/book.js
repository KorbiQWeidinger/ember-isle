// The guide itself: a thick book whose leaves really bend. It is built and animated in code.
//
// The book lies in its own space: x to the right, z towards the reader, y up out of the pages, the gutter at x = 0.
// A page is a strip that never stretches: for every distance s from the gutter there is an angle, and adding up
// small steps in that direction gives its shape. A leaf in the air blends between the shape of the pages lying on
// the right and the shape of those on the left, with its outer edge a little ahead on the way up and behind on the way down.
//
// Leaf i carries page 2i + 1 on its front and page 2i + 2 on its back, so spread n shows pages 2n and 2n + 1.
// Page 0 is the inside of the cover.
import * as THREE from "three";

export const PAGE = { w: 0.42, h: 0.56 };
const THICK = 0.072; // of all pages together
export const BOARD = { over: 0.012, thick: 0.007, relief: 0.011 }; // the covers, below y = 0; relief: how far their ornaments stand out
const SEAL = 0.0092; // height of the seal over the middle of the board
const SPREAD_OUT = 0.05; // rad, extra lean of the outer edges of the lower pages
const NU = 40; // steps from the gutter to the outer edge
const NV = 8;
const BEND = 0.05; // m from the gutter in which pages turn from upright to flat
const IN_AIR = 5; // leaves that can be in the air at once
const GAP = 0.19; // of a turn between two leaves
const TURN = 1.15; // s for one leaf

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const S = Float32Array.from({ length: NU + 1 }, (_, i) => PAGE.w * (0.4 * (i / NU) + 0.6 * (i / NU) ** 2)); // finer near the gutter

/** Angles of a page that starts at height `from` and lies at height `to`. */
function restingAngles(from, to, out) {
  const droop = 0.07 * clamp(to / THICK, 0, 1); // a thin pile lies flat on the cover
  const angle = (s, first) => first * Math.exp(-s / BEND) - droop * smoothstep(s, 0.12, PAGE.w);
  let low = -1.4;
  let high = 1.45;
  for (let n = 0; n < 18; n++) {
    const mid = (low + high) / 2;
    let y = from;
    for (let i = 1; i <= NU && S[i] < 0.16; i++) y += Math.sin(angle((S[i] + S[i - 1]) / 2, mid)) * (S[i] - S[i - 1]);
    if (y < to) low = mid;
    else high = mid;
  }
  for (let i = 0; i <= NU; i++) out[i] = angle(S[i], low);
}

// --- materials ---------------------------------------------------------------------

const lights = {
  uDay: { value: 0 }, // 0 as dim as the evening around it, 1 bright enough to read
  uTime: { value: 0 },
};

function pageMaterial(side) {
  return new THREE.ShaderMaterial({
    side,
    uniforms: {
      ...lights,
      map: { value: null },
      uFlip: { value: 0 }, // 1 when the gutter is at the right edge of the picture
      uShade: { value: new THREE.Vector4(0, 0, 1, 0) }, // from x, to x, softness, strength of the shadow of a leaf in the air
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vN;
      varying float vX;
      void main() {
        vUv = uv;
        vN = normal;
        vX = position.x;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform float uFlip, uDay, uTime;
      uniform vec4 uShade;
      varying vec2 vUv;
      varying vec3 vN;
      varying float vX;
      void main() {
        vec3 paper = texture2D(map, vec2(mix(vUv.x, 1.0 - vUv.x, uFlip), vUv.y)).rgb;
        vec3 n = normalize(gl_FrontFacing ? vN : -vN);
        float key = max(dot(n, normalize(vec3(-0.42, 0.86, 0.10))), 0.0);
        float fire = max(dot(n, normalize(vec3(0.10, 0.62, -0.78))), 0.0) * (0.93 + 0.07 * sin(uTime * 5.3) * sin(uTime * 3.1 + 1.0));
        vec3 light = vec3(0.40, 0.42, 0.45) + key * vec3(0.52, 0.52, 0.53) + fire * vec3(0.20, 0.135, 0.07);
        float gutter = vUv.x * ${PAGE.w.toFixed(3)};
        light *= 1.0 - 0.55 * exp(-gutter / 0.012) - 0.16 * exp(-gutter / 0.05);
        float under = smoothstep(uShade.x - uShade.z, uShade.x + uShade.z, vX) * (1.0 - smoothstep(uShade.y - uShade.z, uShade.y + uShade.z, vX));
        light *= 1.0 - uShade.w * under;
        light *= mix(vec3(0.46, 0.52, 0.64), vec3(1.0), uDay);
        gl_FragColor = vec4(paper * light, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** The cut edges of many thin pages. */
function edgeTexture() {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 256;
  const g = c.getContext("2d");
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < 256; y++) {
    const l = 0.6 + 0.4 * rnd() * (rnd() < 0.14 ? 0.35 : 1);
    g.fillStyle = `rgb(${226 * l},${214 * l},${190 * l})`;
    g.fillRect(0, y, 4, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// --- shapes ------------------------------------------------------------------------

function sheetGeometry() {
  const g = new THREE.BufferGeometry();
  const count = (NU + 1) * (NV + 1);
  const uv = new Float32Array(count * 2);
  const index = [];
  for (let j = 0; j <= NV; j++)
    for (let i = 0; i <= NU; i++) {
      const k = j * (NU + 1) + i;
      uv[k * 2] = S[i] / PAGE.w;
      uv[k * 2 + 1] = 1 - j / NV;
      if (i < NU && j < NV) index.push(k, k + NU + 1, k + 1, k + 1, k + NU + 1, k + NU + 2);
    }
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** Writes a sheet whose angle at step i in row j is angleAt(i, j). Returns how far it reaches: { low, high, top }. */
function shapeSheet(geometry, start, angleAt, lift = 0) {
  const p = geometry.attributes.position;
  const n = geometry.attributes.normal;
  const reach = { low: 0, high: 0, top: start };
  for (let j = 0; j <= NV; j++) {
    const z = PAGE.h * (j / NV - 0.5);
    let x = 0;
    let y = start;
    let before = angleAt(0, j);
    for (let i = 0; i <= NU; i++) {
      const a = angleAt(i, j);
      if (i) {
        const mid = (a + before) / 2;
        x += Math.cos(mid) * (S[i] - S[i - 1]);
        y += Math.sin(mid) * (S[i] - S[i - 1]);
      }
      before = a;
      const k = j * (NU + 1) + i;
      p.setXYZ(k, x, y + lift, z);
      n.setXYZ(k, -Math.sin(a), Math.cos(a), 0);
      reach.low = Math.min(reach.low, x);
      reach.high = Math.max(reach.high, x);
      reach.top = Math.max(reach.top, y);
    }
  }
  p.needsUpdate = n.needsUpdate = true;
  geometry.computeBoundingSphere();
  return reach;
}

/** The body of pages under the one on top: its outer edge and both ends. */
function blockGeometry() {
  const g = new THREE.BufferGeometry();
  const count = 2 + 2 + (NU + 1) * 4;
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage));
  const index = [0, 1, 2, 2, 1, 3];
  for (const base of [4, 4 + (NU + 1) * 2])
    for (let i = 0; i < NU; i++) {
      const k = base + i * 2;
      index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
  g.setIndex(index);
  return g;
}

function shapeBlock(geometry, sheet, side, foot) {
  const p = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const top = sheet.attributes.position;
  const last = Math.abs(top.getX(NU));
  const put = (k, x, y, z, u) => {
    p.setXYZ(k, x, y, z);
    uv.setXY(k, u, y / THICK);
  };
  const half = PAGE.h / 2;
  const edge = top.getY(NU);
  put(0, side * last, edge, -half, 0);
  put(1, side * last, edge, half, 1);
  put(2, side * foot, 0, -half, 0);
  put(3, side * foot, 0, half, 1);
  for (const [base, z] of [[4, -half], [4 + (NU + 1) * 2, half]])
    for (let i = 0; i <= NU; i++) {
      const x = Math.abs(top.getX(i));
      put(base + i * 2, side * x, top.getY(i), z, x);
      put(base + i * 2 + 1, (side * x * foot) / last, 0, z, x);
    }
  p.needsUpdate = uv.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}

// --- the book ----------------------------------------------------------------------

/**
 * pages.texture(n) gives the picture of page n, pages.want([...]) says which will be needed soon.
 * art: { cover, spine, seal, lining } from cover.js. onLift(speed) is called whenever a leaf leaves its side.
 */
export function createBook({ pages, count, art, onLift }) {
  const root = new THREE.Group();
  const leaves = count / 2; // sheets of paper that carry pages
  const way = new Float32Array(leaves); // 0 lies right, 1 lies left
  let target = 0; // the spread it is turning to
  let held = null; // { leaf, at }: a leaf between the reader's fingers
  let open = 0; // 0 closed, 1 open
  let hurry = 1;

  const angles = { right: new Float32Array(NU + 1), left: new Float32Array(NU + 1) };
  const edges = new THREE.MeshStandardMaterial({ map: edgeTexture(), roughness: 0.9, color: 0xfff0d8, emissive: 0x3a2f22, side: THREE.DoubleSide });
  const sides = {};
  for (const [name, side] of [["right", 1], ["left", -1]]) {
    const sheet = new THREE.Mesh(sheetGeometry(), pageMaterial(THREE.DoubleSide));
    const block = new THREE.Mesh(blockGeometry(), edges);
    sheet.material.uniforms.uFlip.value = name === "left" ? 1 : 0;
    block.castShadow = block.receiveShadow = true;
    sheet.frustumCulled = block.frustumCulled = false;
    root.add(sheet, block);
    sides[name] = { sheet, block, side };
  }
  const flying = Array.from({ length: IN_AIR }, () => {
    const geometry = sheetGeometry();
    const front = new THREE.Mesh(geometry, pageMaterial(THREE.FrontSide));
    const back = new THREE.Mesh(geometry, pageMaterial(THREE.BackSide));
    back.material.uniforms.uFlip.value = 1;
    front.frustumCulled = back.frustumCulled = false;
    front.visible = back.visible = false;
    root.add(front, back);
    return { geometry, front, back };
  });

  // Covers: two boards and the spine, each turning around its left edge.
  const lining = new THREE.MeshStandardMaterial({ map: art.lining, roughness: 0.85 });
  const inner = new THREE.MeshStandardMaterial({ color: 0x2c1a14, roughness: 0.7 });
  const width = PAGE.w + BOARD.over;
  const hide = ({ material }) => {
    const m = material.clone();
    m.roughness = 0.5;
    m.metalness = 0.15;
    return m;
  };
  // Each part hangs on its hinge with its ornaments to the outside (y), and has a sheet of paper on its inner side.
  const part = (from, material, w, paper, upsideDown = false) => {
    const hinge = new THREE.Group();
    const outside = new THREE.Mesh(from.geometry, material);
    outside.applyMatrix4(from.matrixWorld);
    outside.castShadow = outside.receiveShadow = true;
    const inside = new THREE.Mesh(new THREE.PlaneGeometry(w, PAGE.h + 2 * BOARD.over - 0.004).rotateX(Math.PI / 2).translate(w / 2, -BOARD.thick / 2, 0), paper);
    inside.receiveShadow = true;
    const turned = new THREE.Group();
    turned.scale.y = upsideDown ? -1 : 1;
    turned.add(outside, inside);
    hinge.add(turned);
    root.add(hinge);
    return hinge;
  };
  const leather = hide(art.cover);
  const front = part(art.cover, leather, width - 0.003, lining);
  const back = part(art.cover, leather, width - 0.003, lining, true);
  const spine = part(art.spine, hide(art.spine), THICK, inner);
  const seal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.196, 0.196).rotateX(-Math.PI / 2).translate(0.2006, SEAL, -0.003),
    new THREE.MeshStandardMaterial({ map: art.seal, bumpMap: art.seal, bumpScale: 1.2, roughness: 0.5, metalness: 0.15, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  front.children[0].add(seal);

  function shape() {
    const turned = way.reduce((a, b) => a + b, 0);
    const wide = smoothstep(open, 0.1, 0.95);
    const heightLeft = THICK * (0.1 * Math.min(1, turned) + (0.45 * turned) / leaves);
    const heightRight = THICK - heightLeft;
    const gutter = lerp(heightRight, 0.27 * THICK, wide);
    restingAngles(gutter, heightRight, angles.right);
    if (wide < 1) for (let i = 0; i <= NU; i++) angles.right[i] *= wide;
    restingAngles(gutter, heightLeft, angles.left);

    shapeSheet(sides.right.sheet.geometry, gutter, (i) => angles.right[i]);
    shapeSheet(sides.left.sheet.geometry, gutter, (i) => Math.PI - angles.left[i]);
    for (const { sheet, block, side } of Object.values(sides)) {
      const height = side > 0 ? heightRight : heightLeft;
      const last = Math.abs(sheet.geometry.attributes.position.getX(NU));
      shapeBlock(block.geometry, sheet.geometry, side, last + height * SPREAD_OUT + wide * height * 0.42);
    }

    const hinge = (THICK / 2) * wide;
    const swing = Math.PI * open;
    const lean = Math.PI / 2 + swing / 2;
    const t = BOARD.thick / 2;
    back.position.set(hinge, -t, 0);
    spine.position.set(hinge, -t, 0);
    spine.rotation.z = lean;
    front.position.set(hinge + Math.cos(lean) * THICK, -t + Math.sin(lean) * (THICK + BOARD.thick), 0);
    front.rotation.z = swing;
  }

  function dress() {
    let first = 0;
    while (first < leaves && way[first] >= 1) first++;
    let last = leaves;
    while (last > 0 && way[last - 1] <= 0) last--;
    last = Math.max(first, last);
    const { right, left } = sides;
    left.sheet.visible = left.block.visible = first > 0;
    if (first > 0) left.sheet.material.uniforms.map.value = pages.texture(first * 2);
    right.sheet.material.uniforms.map.value = pages.texture(Math.min(last * 2 + 1, count - 1));

    const shades = { right: null, left: null };
    for (let n = 0; n < IN_AIR; n++) {
      const { geometry, front, back } = flying[n];
      const i = first + n;
      const shown = i < last;
      front.visible = back.visible = shown;
      if (!shown) continue;
      const w = way[i];
      const eased = w * w * (3 - 2 * w);
      const lead = 0.62 * Math.sin(2 * Math.PI * w); // the outer edge goes ahead, then trails
      const corner = 0.1 * Math.sin(Math.PI * w);
      const ripple = 0.05 * Math.sin(Math.PI * w);
      const reach = shapeSheet(
        geometry,
        0.27 * THICK,
        (k, j) => {
          const u = S[k] / PAGE.w;
          const e = clamp(eased + lead * 0.42 * (u - 0.35) + corner * (j / NV - 0.5) * u, 0, 1);
          return lerp(angles.right[k], Math.PI - angles.left[k], e) + ripple * Math.sin(u * 5 + w * 9) * u;
        },
        0.0012 * Math.sin(Math.PI * w) + 0.0006,
      );
      front.material.uniforms.map.value = pages.texture(i * 2 + 1);
      back.material.uniforms.map.value = pages.texture(i * 2 + 2);
      const high = reach.top - THICK * 0.5;
      const strength = 0.42 * smoothstep(Math.sin(Math.PI * w), 0, 0.5);
      if (n === 0) shades.left = [reach.low, 0.1, 0.012 + high * 0.16, strength];
      shades.right = [-0.1, reach.high, 0.012 + high * 0.16, strength];
    }
    for (const name of ["left", "right"]) {
      const v = sides[name].sheet.material.uniforms.uShade.value;
      if (shades[name]) v.fromArray(shades[name]);
      else v.w = 0;
    }
  }

  function moveLeaves(dt) {
    const distance = way.reduce((a, w, i) => a + Math.abs((i < target ? 1 : 0) - w), 0);
    hurry = Math.max(distance > 1.2 ? 1.5 : 1, hurry * Math.exp(-dt * 2));
    const step = (dt / TURN) * hurry;
    const move = (i) => {
      if (held?.leaf === i) return void (way[i] += (held.at - way[i]) * (1 - Math.exp(-dt * 16)));
      const to = i < target ? 1 : 0;
      if (way[i] === to) return;
      const before = way[i];
      // Leaves keep their distance, so they never cut through one another.
      if (to) way[i] = Math.min(1, before + step, i === 0 || way[i - 1] >= 1 ? 1 : Math.max(before, way[i - 1] - GAP));
      else way[i] = Math.max(0, before - step, i === leaves - 1 || way[i + 1] <= 0 ? 0 : Math.min(before, way[i + 1] + GAP));
      if ((before === 0 || before === 1) && way[i] !== before) onLift?.(hurry);
    };
    for (let i = 0; i < leaves; i++) if (i < target) move(i);
    for (let i = leaves - 1; i >= 0; i--) if (i >= target) move(i);
  }

  const book = {
    root,
    spreads: leaves,
    get spread() {
      return target;
    },
    get still() {
      return !held && way.every((w, i) => w === (i < target ? 1 : 0));
    },
    /** 0 closed, 1 open. */
    get open() {
      return open;
    },
    set open(v) {
      open = clamp(v, 0, 1);
    },
    /** How far the middle of what lies there is from the gutter: a closed book is all on one side. */
    get middle() {
      return (PAGE.w / 2) * (1 - smoothstep(open, 0, 1));
    },
    /** 0 dim, 1 bright enough to read. */
    set light(v) {
      lights.uDay.value = v;
    },
    turnTo(n) {
      target = clamp(n, 0, leaves - 1);
      const near = [0, 1, -1].flatMap((d) => [(target + d) * 2, (target + d) * 2 + 1]);
      pages.want(near.filter((p) => p > 0 && p < count));
    },
    /** Takes the next (1) or previous (-1) leaf between the fingers; drag it with hold(0 to 1), let it go with drop(). */
    grab(direction) {
      if (!book.still) return false;
      const leaf = direction > 0 ? target : target - 1;
      if (leaf < 0 || leaf >= leaves - 1) return false;
      held = { leaf, at: way[leaf], from: way[leaf] };
      onLift?.(1);
      return true;
    },
    hold(at) {
      if (held) held.at = clamp(at, 0.02, 0.98);
    },
    /** flick: -1 or 1 throws it to that side, 0 lets it fall to the nearer one. */
    drop(flick = 0) {
      if (!held) return;
      const { leaf, at } = held;
      held = null;
      const over = flick ? flick < 0 : at > 0.5;
      book.turnTo(over ? leaf + 1 : leaf);
    },
    update(dt, time) {
      lights.uTime.value = time % 1000;
      moveLeaves(dt);
      shape();
      dress();
    },
    /** What the reader points at: { page, x, y } with x, y from 0 to 1 from the page's top left corner, or null. */
    pick(raycaster) {
      for (const [name, { sheet }] of Object.entries(sides)) {
        if (!sheet.visible) continue;
        const [hit] = raycaster.intersectObject(sheet);
        if (hit) return { page: name === "left" ? target * 2 : target * 2 + 1, x: name === "left" ? 1 - hit.uv.x : hit.uv.x, y: 1 - hit.uv.y };
      }
      return null;
    },
  };
  return book;
}
