// The auburn scout, built from simple shapes so she runs well on phones.
// A real rigged model (GLB) can replace this later; the game only needs
// an object with `.root` and `.update(dt, speed, turnRate)`.
import * as THREE from "three";

const COLORS = {
  skin: 0xedb898,
  blush: "rgba(214, 110, 92, 0.28)",
  freckle: "rgba(150, 80, 50, 0.55)",
  hair: 0xa0412a,
  hairDark: 0x70281a,
  scarf: 0xa9472f,
  tunic: 0x3c5379,
  linen: 0xcdbb98,
  underlayer: 0x7a4a30,
  leather: 0x744629,
  leatherDark: 0x4b2d1c,
  trousers: 0x5d5538,
  wrap: 0xb9a37f,
  fur: 0x8a7c6a,
  boot: 0x6d4730,
  brass: 0xc09a52,
  iris: 0x6b3a1e,
};

const mat = (color, opts = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...opts });

const M = {
  skin: mat(COLORS.skin, { roughness: 0.7 }),
  hair: mat(COLORS.hair, { roughness: 0.75, flatShading: true }),
  hairDark: mat(COLORS.hairDark),
  scarf: mat(COLORS.scarf, { flatShading: true }),
  tunic: mat(COLORS.tunic, { side: THREE.DoubleSide }),
  linen: mat(COLORS.linen, { side: THREE.DoubleSide }),
  underlayer: mat(COLORS.underlayer, { side: THREE.DoubleSide }),
  leather: mat(COLORS.leather, { roughness: 0.7 }),
  leatherDark: mat(COLORS.leatherDark, { roughness: 0.7 }),
  trousers: mat(COLORS.trousers),
  wrap: mat(COLORS.wrap, { flatShading: true }),
  fur: mat(COLORS.fur, { roughness: 1, flatShading: true }),
  boot: mat(COLORS.boot, { roughness: 0.75 }),
  brass: mat(COLORS.brass, { roughness: 0.4, metalness: 0.7 }),
  eyeWhite: mat(0xf4efe8, { roughness: 0.3 }),
  iris: mat(COLORS.iris, { roughness: 0.3 }),
  pupil: mat(0x1a0e08, { roughness: 0.2 }),
  shine: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  lips: mat(0xa4524a),
};

// ---------- small helpers ----------

function group(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

function mesh(parent, geo, material, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(...pos);
  m.rotation.set(...rot);
  m.scale.set(...scale);
  m.castShadow = true;
  parent.add(m);
  return m;
}

// Cheap position-based noise so shared seam vertices move together.
function noise3(x, y, z, seed) {
  return (
    Math.sin(x * 1.7 + seed) * Math.sin(y * 2.3 + seed * 1.3) * Math.sin(z * 1.9 + seed * 0.7) +
    0.5 * Math.sin(x * 4.1 - seed) * Math.sin(y * 3.7 + seed) * Math.sin(z * 4.3 - seed * 2.1)
  );
}

function roughen(geo, amount, freq = 20, seed = 1) {
  geo.computeVertexNormals();
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const v = new THREE.Vector3();
  const nv = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    nv.fromBufferAttribute(n, i);
    const d = noise3(v.x * freq, v.y * freq, v.z * freq, seed) * amount;
    v.addScaledVector(nv, d);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

// A tube along a curve that tapers from r0 to r1: hair locks, braids, straps.
function strand(points, r0, r1, segments = 16, radial = 6) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, segments, 1, radial, false);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const c = curve.getPointAt(t);
    const r = r0 + (r1 - r0) * t;
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      v.fromBufferAttribute(p, k).sub(c).multiplyScalar(r).add(c);
      p.setXYZ(k, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

// Radially symmetric shape from [radius, y] pairs, with a ragged hem.
function lathe(profile, segments = 28, hemRag = 0) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, segments);
  if (hemRag) {
    const p = geo.attributes.position;
    const minY = Math.min(...profile.map((q) => q[1]));
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getY(i) - minY) < 1e-4) {
        const a = Math.atan2(p.getZ(i), p.getX(i));
        p.setY(i, minY + hemRag * (Math.sin(a * 9) * 0.6 + Math.sin(a * 23) * 0.4));
      }
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function furRing(radius, tube, seed) {
  return roughen(new THREE.TorusGeometry(radius, tube, 6, 18), tube * 0.45, 60, seed);
}

function faceTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#" + COLORS.skin.toString(16).padStart(6, "0");
  g.fillRect(0, 0, 512, 256);
  // The front of a Three.js sphere sits at u = 0.25 (x = 128 here).
  g.filter = "blur(6px)";
  g.fillStyle = COLORS.blush;
  for (const dx of [-30, 30]) {
    g.beginPath();
    g.ellipse(128 + dx, 150, 16, 10, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.filter = "none";
  g.fillStyle = COLORS.freckle;
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 70; i++) {
    const x = 128 + (rnd() - 0.5) * 90;
    const y = 140 + (rnd() - 0.5) * 22 - Math.abs(x - 128) * 0.08;
    g.beginPath();
    g.arc(x, y, 0.8 + rnd() * 1.1, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------- the character ----------

export function createScout() {
  const root = new THREE.Group();
  const j = {}; // joints

  // Hips sit 0.78 m up; she is about 1.45 m tall.
  j.hips = group(root, 0, 0.78, 0);
  mesh(j.hips, new THREE.SphereGeometry(1, 16, 12), M.trousers, [0, -0.02, 0], [0, 0, 0], [0.15, 0.11, 0.11]);

  buildSkirt(j);
  for (const side of [-1, 1]) buildLeg(j, side);

  j.spine = group(j.hips, 0, 0.04, 0);
  buildTorso(j);
  j.chest = group(j.spine, 0, 0.2, 0);
  for (const side of [-1, 1]) buildArm(j, side);
  buildScarf(j);

  j.head = group(j.spine, 0, 0.36, 0);
  buildHead(j);
  buildHair(j);
  buildGear(j);

  root.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });

  const anim = createAnimator(j);
  return { root, joints: j, update: anim };
}

function buildSkirt(j) {
  // Three layers like the sheet: linen, rust underlayer, blue tunic hem.
  j.skirt = group(j.hips, 0, 0.06, 0);
  j.skirt.scale.set(1, 1, 0.9);
  mesh(j.skirt, lathe([[0.15, 0], [0.165, -0.12], [0.19, -0.36]], 28, 0.012), M.linen);
  mesh(j.skirt, lathe([[0.155, 0], [0.17, -0.12], [0.2, -0.32]], 28, 0.016), M.underlayer);
  mesh(j.skirt, lathe([[0.158, 0.02], [0.175, -0.1], [0.205, -0.27]], 32, 0.008), M.tunic);
  // Slit at the back of the tunic, as on the reference.
  mesh(j.skirt, new THREE.BoxGeometry(0.012, 0.12, 0.01), M.leatherDark, [0, -0.21, -0.2]);
}

function buildLeg(j, side) {
  const x = side * 0.085;
  const thigh = group(j.hips, x, -0.04, 0);
  mesh(thigh, new THREE.CapsuleGeometry(0.068, 0.22, 4, 10), M.trousers, [0, -0.17, 0]);

  const shin = group(thigh, 0, -0.36, 0);
  mesh(shin, new THREE.SphereGeometry(0.066, 10, 8), M.trousers, [0, 0, 0]);
  mesh(shin, roughen(new THREE.CylinderGeometry(0.058, 0.052, 0.15, 12, 4), 0.004, 60, side), M.wrap, [0, -0.08, 0]);
  mesh(shin, new THREE.CylinderGeometry(0.058, 0.064, 0.22, 12), M.boot, [0, -0.25, 0]);
  mesh(shin, furRing(0.066, 0.03, 3 + side), M.fur, [0, -0.15, 0], [Math.PI / 2, 0, 0]);
  for (const y of [-0.2, -0.26, -0.32]) {
    mesh(shin, new THREE.TorusGeometry(0.063, 0.006, 4, 16), M.leatherDark, [0, y, 0], [Math.PI / 2 + 0.25, 0, 0]);
  }

  const foot = group(shin, 0, -0.36, 0);
  const shoe = new THREE.CapsuleGeometry(0.05, 0.1, 4, 10);
  shoe.rotateX(Math.PI / 2);
  mesh(foot, shoe, M.boot, [0, -0.005, 0.04], [0, 0, 0], [1.05, 0.75, 1]);
  mesh(foot, new THREE.BoxGeometry(0.1, 0.012, 0.2), M.leatherDark, [0, -0.04, 0.04]);

  j[side < 0 ? "thighR" : "thighL"] = thigh;
  j[side < 0 ? "shinR" : "shinL"] = shin;
  j[side < 0 ? "footR" : "footL"] = foot;
}

function buildTorso(j) {
  const torso = lathe([[0.14, -0.04], [0.135, 0.06], [0.16, 0.2], [0.155, 0.28], [0.1, 0.33], [0.05, 0.34]], 24);
  mesh(j.spine, torso, M.tunic, [0, 0, 0], [0, 0, 0], [1, 1, 0.74]);
  // Linen collar showing under the scarf.
  mesh(j.spine, new THREE.CylinderGeometry(0.06, 0.08, 0.06, 14), M.linen, [0, 0.33, 0]);
  mesh(j.spine, new THREE.CylinderGeometry(0.043, 0.048, 0.1, 12), M.skin, [0, 0.37, 0]);
  // Front placket.
  mesh(j.spine, new THREE.BoxGeometry(0.014, 0.3, 0.01), M.leatherDark, [0.03, 0.13, 0.118], [0.08, 0, 0]);

  // Crossed straps (an X front and back) and two belts.
  for (const side of [-1, 1]) {
    const sash = new THREE.TorusGeometry(0.168, 0.012, 4, 32);
    sash.rotateX(Math.PI / 2);
    sash.scale(1, 1, 0.8);
    mesh(j.spine, sash, M.leather, [0, 0.16, 0], [0, 0, side * 0.7]);
  }
  for (const [y, r, tilt] of [[0.075, 0.168, 0.04], [0.035, 0.178, -0.08]]) {
    mesh(j.hips, new THREE.TorusGeometry(r, 0.02, 5, 28), M.leather, [0, y, 0], [Math.PI / 2, tilt, 0], [1, 0.84, 1]);
  }
  mesh(j.hips, new THREE.BoxGeometry(0.05, 0.042, 0.012), M.brass, [0.03, 0.075, 0.148]);
  mesh(j.hips, new THREE.BoxGeometry(0.032, 0.026, 0.014), M.leatherDark, [0.03, 0.075, 0.151]);
  mesh(j.spine, new THREE.BoxGeometry(0.03, 0.03, 0.01), M.brass, [0, 0.16, 0.126], [0, 0, Math.PI / 4]);
}

function buildArm(j, side) {
  const shoulder = group(j.chest, side * 0.175, 0.07, 0);
  shoulder.rotation.z = side * 0.16;
  // Leather pauldron.
  const pad = new THREE.SphereGeometry(0.075, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  mesh(shoulder, pad, M.leather, [side * 0.01, 0.005, 0], [0, 0, side * -0.35], [1.1, 0.7, 1.05]);
  mesh(shoulder, new THREE.CapsuleGeometry(0.056, 0.12, 4, 10), M.tunic, [0, -0.09, 0]);
  mesh(shoulder, roughen(new THREE.TorusGeometry(0.045, 0.02, 6, 14), 0.004, 60, 4), M.linen, [0, -0.19, 0], [Math.PI / 2, 0, 0]);

  const elbow = group(shoulder, 0, -0.25, 0);
  mesh(elbow, new THREE.CapsuleGeometry(0.038, 0.14, 4, 10), M.skin, [0, -0.08, 0]);
  mesh(elbow, new THREE.CylinderGeometry(0.046, 0.05, 0.12, 12), M.leather, [0, -0.1, 0]);
  mesh(elbow, furRing(0.045, 0.02, 7 + side), M.fur, [0, -0.035, 0], [Math.PI / 2, 0, 0]);
  mesh(elbow, furRing(0.042, 0.016, 9 + side), M.fur, [0, -0.165, 0], [Math.PI / 2, 0, 0]);

  const wrist = group(elbow, 0, -0.22, 0);
  mesh(wrist, new THREE.SphereGeometry(1, 10, 8), M.skin, [0, -0.04, 0.005], [0, 0, 0], [0.034, 0.05, 0.02]);
  mesh(wrist, new THREE.CapsuleGeometry(0.011, 0.03, 3, 6), M.skin, [side * -0.025, -0.03, 0.014], [0.3, 0, side * 0.5]);

  j[side < 0 ? "shoulderR" : "shoulderL"] = shoulder;
  j[side < 0 ? "elbowR" : "elbowL"] = elbow;
}

function buildScarf(j) {
  const wrap = roughen(new THREE.TorusGeometry(0.09, 0.042, 8, 20), 0.008, 40, 5);
  mesh(j.spine, wrap, M.scarf, [0, 0.31, 0.005], [Math.PI / 2 + 0.15, 0, 0], [1, 0.88, 1]);
  // A knot at the front.
  mesh(j.spine, roughen(new THREE.SphereGeometry(0.04, 8, 6), 0.006, 50, 9), M.scarf, [-0.03, 0.27, 0.1]);

  // The loose tail is a strip whose points are re-shaped every frame.
  const N = 10;
  const W = 0.07;
  const geo = new THREE.PlaneGeometry(W, 1, 1, N - 1);
  const tail = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: COLORS.scarf, roughness: 0.9, side: THREE.DoubleSide }));
  tail.castShadow = true;
  tail.frustumCulled = false;
  j.spine.add(tail);
  j.scarfTail = { mesh: tail, N, W, anchor: new THREE.Vector3(-0.06, 0.29, -0.06) };
}

function buildHead(j) {
  const h = j.head;
  const skull = new THREE.SphereGeometry(0.13, 28, 20);
  const faceMat = new THREE.MeshStandardMaterial({ map: faceTexture(), roughness: 0.7 });
  mesh(h, skull, faceMat, [0, 0.12, 0], [0, 0, 0], [1, 1.06, 1]);
  mesh(h, new THREE.SphereGeometry(0.1, 16, 12), M.skin, [0, 0.065, 0.025], [0, 0, 0], [0.95, 0.85, 0.95]);

  for (const side of [-1, 1]) {
    const x = side * 0.05;
    mesh(h, new THREE.SphereGeometry(0.03, 14, 10), M.eyeWhite, [x, 0.125, 0.103], [0, 0, 0], [1, 1.05, 0.6]);
    mesh(h, new THREE.SphereGeometry(0.02, 12, 8), M.iris, [x, 0.123, 0.116], [0, 0, 0], [1, 1.1, 0.45]);
    mesh(h, new THREE.SphereGeometry(0.0105, 8, 6), M.pupil, [x, 0.123, 0.123], [0, 0, 0], [1, 1, 0.4]);
    mesh(h, new THREE.SphereGeometry(0.005, 6, 4), M.shine, [x + 0.007, 0.131, 0.127]);
    // Upper lid line and brow.
    mesh(h, new THREE.TorusGeometry(0.03, 0.004, 4, 12, Math.PI), M.hairDark, [x, 0.127, 0.108], [0.25, 0, 0], [1.05, 1.05, 0.6]);
    mesh(h, new THREE.BoxGeometry(0.048, 0.008, 0.01), M.hairDark, [x * 1.05, 0.172, 0.112], [0.2, 0, -side * 0.12]);

    // Pointed elf ears, sweeping out and back.
    const ear = new THREE.ConeGeometry(0.032, 0.13, 8);
    ear.translate(0, 0.065, 0);
    mesh(h, ear, M.skin, [side * 0.12, 0.125, -0.01], [-0.35, 0, -side * 1.05], [1, 1, 0.42]);
  }
  mesh(h, new THREE.SphereGeometry(0.015, 8, 6), M.skin, [0, 0.093, 0.13], [0, 0, 0], [1, 0.9, 1]);
  mesh(h, new THREE.TorusGeometry(0.017, 0.0045, 4, 10, Math.PI * 0.7), M.lips, [0, 0.062, 0.118], [0.1, 0, Math.PI + Math.PI * 0.15]);
}

function buildHair(j) {
  const h = j.head;
  // Skull cap, tipped back so the hairline sits above the brows.
  const cap = roughen(new THREE.SphereGeometry(0.142, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), 0.012, 25, 2);
  mesh(h, cap, M.hair, [0, 0.135, -0.012], [-0.55, 0, 0], [1.06, 1.02, 1.07]);

  // Solid mass behind the locks so the back reads as one head of hair.
  const mass = roughen(new THREE.SphereGeometry(1, 20, 16), 0.06, 4, 3);
  mesh(h, mass, M.hair, [0, 0.02, -0.07], [0.12, 0, 0], [0.16, 0.24, 0.1]);
  mesh(h, roughen(new THREE.SphereGeometry(1, 16, 12), 0.08, 4, 6), M.hair, [0, -0.15, -0.11], [0.2, 0, 0], [0.17, 0.14, 0.07]);

  // Long wavy locks down the back.
  const locks = 11;
  for (let i = 0; i < locks; i++) {
    const t = i / (locks - 1);
    const a = Math.PI * (0.5 + 0.85 * (t - 0.5) * 2) ; // spread around the back
    const ox = Math.cos(a) * 0.14 * -1;
    const oz = -Math.abs(Math.sin(a)) * 0.12 - 0.02;
    const len = 0.36 + 0.08 * Math.sin(i * 2.3);
    const pts = [];
    for (let k = 0; k <= 6; k++) {
      const s = k / 6;
      const flare = 1 + s * 0.35;
      pts.push([
        ox * flare + Math.sin(s * 7 + i) * 0.018,
        0.2 - s * len,
        oz * flare - s * 0.05 + Math.cos(s * 6 + i * 1.7) * 0.015,
      ]);
    }
    mesh(h, strand(pts, 0.055, 0.014, 18, 6), M.hair);
  }

  // Side locks framing the face, braids with brass beads.
  for (const side of [-1, 1]) {
    const lock = [
      [side * 0.1, 0.22, 0.07],
      [side * 0.135, 0.12, 0.06],
      [side * 0.14, 0.02, 0.05],
      [side * 0.13, -0.08, 0.06],
    ];
    mesh(h, strand(lock, 0.03, 0.01, 14, 6), M.hair);

    const braid = [];
    for (let k = 0; k < 9; k++) {
      const y = 0.08 - k * 0.032;
      const z = 0.06 + Math.min(k, 4) * 0.012;
      const x = side * (0.105 + k * 0.003) + (k % 2 ? 0.006 : -0.006);
      braid.push([x, y, z]);
      mesh(h, roughen(new THREE.SphereGeometry(0.018, 8, 6), 0.003, 80, k), M.hair, [x, y, z], [0, 0, 0], [1, 1.2, 1]);
    }
    const end = braid[braid.length - 1];
    mesh(h, new THREE.CylinderGeometry(0.011, 0.011, 0.02, 8), M.brass, [end[0], end[1] - 0.025, end[2]]);
    mesh(h, strand([[end[0], end[1] - 0.03, end[2]], [end[0], end[1] - 0.06, end[2] + 0.005]], 0.012, 0.004, 4, 5), M.hair);
  }

  // Bangs swept to the sides.
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.035;
    const dir = x >= 0 ? 1 : -1;
    const pts = [
      [x * 0.5, 0.26, 0.06],
      [x, 0.235, 0.115],
      [x + dir * 0.03, 0.2, 0.128],
      [x + dir * 0.06, 0.18, 0.115],
    ];
    mesh(h, strand(pts, 0.026, 0.006, 10, 5), M.hair);
  }

  // High ponytail that arcs back and down; it sways while she walks.
  j.ponytail = group(h, 0, 0.255, -0.07);
  mesh(j.ponytail, new THREE.TorusGeometry(0.03, 0.009, 6, 12), M.brass, [0, 0.01, 0], [Math.PI / 2 - 0.5, 0, 0]);
  for (let i = 0; i < 6; i++) {
    const o = (i - 2.5) * 0.012;
    const pts = [
      [o, 0.0, 0],
      [o * 2, 0.07, -0.04],
      [o * 3, 0.06, -0.13],
      [o * 3 + 0.01, -0.03, -0.18],
      [o * 2, -0.15, -0.16 + Math.sin(i) * 0.02],
    ];
    mesh(j.ponytail, strand(pts, 0.04, 0.012, 18, 6), M.hair);
  }
}

function buildGear(j) {
  // Pouches on both hips and a small drawstring sack.
  for (const side of [-1, 1]) {
    const pouch = group(j.hips, side * 0.165, 0.0, 0.03);
    pouch.rotation.y = side * 0.5;
    mesh(pouch, new THREE.BoxGeometry(0.06, 0.07, 0.04), M.leather, [0, -0.04, 0]);
    mesh(pouch, new THREE.BoxGeometry(0.064, 0.03, 0.044), M.leatherDark, [0, -0.012, 0.002]);
  }
  mesh(j.hips, new THREE.SphereGeometry(0.03, 10, 8), M.leather, [-0.12, -0.07, -0.1], [0, 0, 0], [1, 1.3, 1]);

  // Short sword in its scabbard on her left hip, hilt forward, tip back.
  const sword = group(j.hips, 0.19, 0.0, 0.0);
  sword.rotation.set(0.45, 0, -0.1);
  mesh(sword, new THREE.CylinderGeometry(0.019, 0.014, 0.5, 8), M.leatherDark, [0, -0.25, 0], [0, 0, 0], [1, 1, 0.6]);
  mesh(sword, new THREE.ConeGeometry(0.015, 0.05, 8), M.brass, [0, -0.52, 0], [Math.PI, 0, 0], [1, 1, 0.6]);
  mesh(sword, new THREE.BoxGeometry(0.09, 0.015, 0.02), M.brass, [0, 0.01, 0]);
  mesh(sword, new THREE.CylinderGeometry(0.012, 0.012, 0.09, 8), M.leatherDark, [0, 0.06, 0]);
  mesh(sword, new THREE.SphereGeometry(0.016, 8, 6), M.brass, [0, 0.11, 0]);
}

// ---------- animation ----------

function createAnimator(j) {
  let phase = 0;
  let time = 0;
  let amp = 0;
  let lean = 0;
  const tail = j.scarfTail;
  const tailPos = tail.mesh.geometry.attributes.position;
  const p = new THREE.Vector3();
  const across = new THREE.Vector3();

  return function update(dt, speed = 0, turnRate = 0) {
    time += dt;
    // A stride of roughly 1.1 m per full cycle, longer when running.
    const run = THREE.MathUtils.clamp((speed - 1.6) / 1.6, 0, 1);
    phase += (speed * dt * Math.PI * 2) / (1.1 + run * 0.6);
    const target = THREE.MathUtils.clamp(speed / 1.4, 0, 1);
    amp += (target - amp) * Math.min(1, dt * 8);
    lean += (THREE.MathUtils.clamp(-turnRate * speed * 0.04, -0.15, 0.15) - lean) * Math.min(1, dt * 6);

    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const legAmp = 0.55 + run * 0.2;
    const breathe = Math.sin(time * 2.2) * (1 - amp);

    j.thighL.rotation.x = s * legAmp * amp;
    j.thighR.rotation.x = -s * legAmp * amp;
    const kneeL = (0.08 + Math.max(0, -c) * (0.9 + run * 0.6)) * amp;
    const kneeR = (0.08 + Math.max(0, c) * (0.9 + run * 0.6)) * amp;
    j.shinL.rotation.x = kneeL;
    j.shinR.rotation.x = kneeR;
    j.footL.rotation.x = -(j.thighL.rotation.x + kneeL) * 0.7;
    j.footR.rotation.x = -(j.thighR.rotation.x + kneeR) * 0.7;

    j.hips.position.y = 0.78 - (0.03 + run * 0.03) * amp + Math.abs(c) * (0.035 + run * 0.03) * amp + breathe * 0.002;
    j.hips.rotation.y = -s * 0.12 * amp;
    j.hips.rotation.z = lean;
    j.spine.rotation.y = s * 0.2 * amp;
    j.spine.rotation.x = (0.05 + run * 0.12) * amp;
    j.spine.scale.setScalar(1 + breathe * 0.006);
    j.head.rotation.y = -s * 0.1 * amp + Math.sin(time * 0.5) * 0.15 * (1 - amp);
    j.head.rotation.x = -(0.04 + run * 0.08) * amp + Math.sin(time * 0.7) * 0.03 * (1 - amp);

    const armAmp = 0.5 + run * 0.5;
    j.shoulderL.rotation.x = -s * armAmp * amp;
    j.shoulderR.rotation.x = s * armAmp * amp;
    j.shoulderL.rotation.z = 0.16 + breathe * 0.02;
    j.shoulderR.rotation.z = -0.16 - breathe * 0.02;
    j.elbowL.rotation.x = -(0.15 + (0.25 + run * 0.9) * amp + Math.max(0, -s) * 0.3 * amp);
    j.elbowR.rotation.x = -(0.15 + (0.25 + run * 0.9) * amp + Math.max(0, s) * 0.3 * amp);

    j.skirt.rotation.x = -0.08 * amp - run * 0.12;
    j.skirt.rotation.z = Math.sin(phase * 2) * 0.015 * amp;

    j.ponytail.rotation.x = Math.sin(phase * 2 + 0.8) * 0.12 * amp - run * 0.25 + Math.sin(time * 1.3) * 0.03;
    j.ponytail.rotation.z = Math.sin(phase + 0.5) * 0.15 * amp;

    // Scarf tail: hangs down when still, streams back as she moves.
    const flow = Math.min(1, speed / 3);
    for (let k = 0; k < tail.N; k++) {
      const t = k / (tail.N - 1);
      const len = t * 0.42;
      const flap = Math.sin(time * (4 + flow * 8) - t * 5) * (0.02 + flow * 0.06) * t;
      p.copy(tail.anchor);
      p.y -= len * (1 - flow * 0.75);
      p.z -= len * (0.15 + flow * 0.85) + 0.02;
      p.x += flap * 0.6 - t * 0.03;
      p.y += flap;
      across.set(tail.W / 2, 0, 0);
      tailPos.setXYZ(k * 2, p.x - across.x, p.y, p.z);
      tailPos.setXYZ(k * 2 + 1, p.x + across.x, p.y, p.z);
    }
    tailPos.needsUpdate = true;
    tail.mesh.geometry.computeVertexNormals();
  };
}
