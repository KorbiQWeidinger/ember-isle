import * as T from "three";
const skin = 0xa55c40,
  hair = 0x24171d,
  coat = 0x233555,
  pants = 0x242439,
  boot = 0x41232a,
  belt = 0x743c26,
  gold = 0xe79e46,
  ivory = 0xffdfae,
  rust = 0xb42711,
  fur = 0xd94e12,
  black = 0x170f18,
  glow = 0xffcc55;
const colors = new Map(),
  sphere = new T.SphereGeometry(1, 24, 16);
function part(parent, x = 0, y = 0, z = 0, m = new T.Group()) {
  parent.add(m);
  m.position.set(x, y, z);
  return m;
}
function mesh(g, c, geo, x = 0, y = 0, z = 0) {
  if (!colors.has(c))
    colors.set(
      c,
      new T.MeshStandardMaterial({
        color: c,
        roughness: c === gold ? 0.32 : 0.76,
        metalness: c === gold ? 0.48 : 0,
        emissive: c === glow ? 0xff8300 : 0,
        emissiveIntensity: 2,
      }),
    );
  const m = part(g, x, y, z, new T.Mesh(geo, colors.get(c)));
  m.castShadow = true;
  return m;
}
function oval(g, c, x, y, z, a, b = a, d = a) {
  const m = mesh(g, c, sphere, x, y, z);
  m.scale.set(a, b, d);
  return m;
}
// Cross sections: height, width radius, depth radius, forward and lateral offsets.
function loft(g, c, rows) {
  const verts = [],
    indices = [],
    n = 28;
  rows.forEach(([y, w, d, z = 0, x = 0], j) => {
    for (let i = 0; i < n; i++) {
      let a = (i * 2 * Math.PI) / n;
      verts.push(x + w * Math.sin(a), y, z + d * Math.cos(a));
      let k = j * n + i,
        l = j * n + ((i + 1) % n);
      if (j) indices.push(k - n, l - n, k, k, l - n, l);
    }
  });
  for (let i = 1; i < n - 1; i++) {
    let k = (rows.length - 1) * n;
    indices.push(0, i + 1, i, k, k + i, k + i + 1);
  }
  let geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return mesh(g, c, geo);
}
function line(g, c, r, ...pts) {
  return mesh(
    g,
    c,
    new T.TubeGeometry(
      new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p))),
      pts.length * 5,
      r,
      7,
      false,
    ),
  );
}
function scarf(g, y, z, size) {
  const collar = part(g, 0, y, z);
  collar.scale.setScalar(size);
  for (let s of [-1, 1])
    oval(
      collar,
      s === 1 ? rust : 0x8e2016,
      0,
      s * 0.035,
      0,
      0.303,
      0.104,
      0.25,
    ).rotation.z = s * 0.2;
  for (let [c, r, d] of [
    [gold, 0.101, 0.243],
    [glow, 0.064, 0.272],
  ]) {
    let m = mesh(collar, c, new T.OctahedronGeometry(r), 0, -0.055, d);
    m.scale.set(0.84, 1.27, 0.45);
  }
  const ends = part(collar, -0.12, 0.025, -0.13);
  for (let i = 0; i < 2; i++) {
    let end = part(ends);
    end.rotation.z = -0.8 + i * 0.36;
    end.rotation.x = 0.61 + i * 0.25;
    loft(end, rust, [
      [-0.78, 0.084, 0.013, 0.1],
      [-0.5, 0.1, 0.018, 0],
      [-0.23, 0.09, 0.019, 0.04],
      [0, 0.065, 0.028, 0],
    ]);
    loft(end, ivory, [
      [-0.96, 0.002, 0.003, 0.075, -0.068],
      [-0.78, 0.084, 0.013, 0.1],
    ]);
  }
  return ends;
}
function eyes(head, s, x, y, z, animal) {
  const eye = part(head, x * s, y, z);
  eye.rotation.y = s * (animal ? 0.58 : 0.32);
  eye.rotation.z = s * 0.14;
  oval(eye, black, 0, 0, 0, 0.065, 0.034, 0.023);
  if (!animal) oval(eye, 0xffebce, 0, -0.005, 0.004, 0.058, 0.027, 0.022);
  oval(eye, 0x8b4219, 0, -0.003, 0.022, 0.026, 0.027, 0.01);
  oval(eye, black, 0, 0, 0.03, 0.017, 0.021, 0.006);
  oval(eye, 0xffffff, -0.007, 0.009, 0.037, 0.006);
  for (let i = 0; i < 3; i++)
    oval(
      eye,
      glow,
      (i * 0.028 - 0.007) * s,
      -0.06 + 0.008 * i,
      animal ? 0.02 : -0.003 - i * 0.003,
      0.006,
    );
  return eye;
}
export function woman(root) {
  const body = part(root),
    head = part(body, 0, 2.52, 0.012),
    lids = [];
  loft(body, coat, [
    [1.13, 0.345, 0.216, -0.04],
    [1.44, 0.278, 0.187],
    [1.64, 0.226, 0.155],
    [1.92, 0.312, 0.208, 0.02],
    [2.074, 0.34, 0.163],
    [2.14, 0.13, 0.113],
  ]);
  oval(body, skin, 0, 2.19, 0, 0.126, 0.22, 0.115);
  loft(body, ivory, [
    [1.5, 0.086, 0.04, 0.15],
    [1.95, 0.145, 0.059, 0.18],
    [2.105, 0.075, 0.026, 0.144],
  ]);
  loft(body, boot, [
    [1.43, 0.297, 0.21],
    [1.558, 0.277, 0.194],
  ]);
  oval(body, gold, 0, 1.49, 0.21, 0.067, 0.053, 0.014);
  line(
    body,
    belt,
    0.041,
    [-0.28, 2.074, 0.126],
    [-0.107, 1.889, 0.231],
    [0.12, 1.655, 0.181],
    [0.26, 1.46, 0.093],
  );
  oval(body, belt, 0.29, 1.345, 0.103, 0.124, 0.151, 0.093);
  oval(body, gold, 0.3, 1.37, 0.196, 0.02);
  loft(head, skin, [
    [-0.29, 0.046, 0.057, 0.123],
    [-0.23, 0.152, 0.147, 0.066],
    [-0.108, 0.238, 0.21, 0.034],
    [0.018, 0.264, 0.245],
    [0.18, 0.249, 0.233],
    [0.294, 0.169, 0.138],
    [0.31, 0.04, 0.04],
  ]);
  oval(head, skin, 0, -0.074, 0.246, 0.035, 0.034, 0.038);
  oval(head, 0x832f29, 0, -0.154, 0.237, 0.066, 0.018, 0.012);
  oval(head, 0xb95142, 0, -0.169, 0.234, 0.046, 0.012, 0.009);
  oval(head, hair, 0, 0.132, -0.068, 0.3, 0.296, 0.285);
  for (let s of [-1, 1]) {
    const leg = part(root, s * 0.156, 0, s * 0.054);
    loft(leg, pants, [
      [0.46, 0.075, 0.078],
      [0.75, 0.104, 0.112, 0.032],
      [1.18, 0.147, 0.164],
      [1.37, 0.137, 0.16],
    ]);
    loft(leg, boot, [
      [0.069, 0.093, 0.1],
      [0.224, 0.076, 0.084],
      [0.485, 0.11, 0.119],
      [0.62, 0.107, 0.116],
    ]);
    loft(leg, belt, [
      [0.56, 0.116, 0.123],
      [0.632, 0.119, 0.13],
    ]);
    oval(leg, boot, 0, 0.089, 0.061, 0.101, 0.09, 0.183);
    oval(leg, black, 0, 0.035, 0.061, 0.103, 0.035, 0.19);
    const arm = part(body, s * 0.307, 2.015, 0);
    arm.rotation.z = s * 0.154;
    oval(arm, coat, 0, -0.161, 0, 0.116, 0.253, 0.139);
    loft(arm, ivory, [
      [-0.437, 0.092, 0.093],
      [-0.32, 0.113, 0.126],
    ]);
    oval(arm, skin, 0, -0.565, 0.016, 0.075, 0.205, 0.082);
    loft(arm, boot, [
      [-0.774, 0.064, 0.071, 0.04],
      [-0.617, 0.083, 0.086, 0.023],
    ]);
    oval(arm, skin, 0, -0.84, 0.047, 0.061, 0.119, 0.069);
    oval(arm, skin, -s * 0.041, -0.828, 0.103, 0.03, 0.065, 0.034);
    line(
      body,
      gold,
      0.009,
      [s * 0.22, 2.054, 0.151],
      [s * 0.165, 1.901, 0.211],
      [s * 0.12, 1.74, 0.168],
    );
    oval(head, skin, s * 0.252, -0.049, 0, 0.059, 0.083, 0.035);
    oval(head, gold, s * 0.273, -0.139, 0.018, 0.021, 0.05, 0.02);
    lids.push(eyes(head, s, 0.111, 0.006, 0.225, false));
    line(
      head,
      hair,
      0.015,
      [s * 0.051, 0.076, 0.237],
      [s * 0.125, 0.099, 0.206],
      [s * 0.186, 0.082, 0.166],
    );
    for (let i = 0; i < 7; i++) {
      const a = i * 0.26;
      oval(
        head,
        hair,
        s * 0.224 * Math.cos(a),
        0.133 + 0.19 * Math.sin(a),
        0.081,
        0.084,
        0.1,
        0.138,
      );
    }
    line(
      head,
      hair,
      0.02,
      [s * 0.2, 0.211, 0.13],
      [s * 0.247, 0.093, 0.141],
      [s * 0.224, -0.034, 0.155],
      [s * 0.26, -0.161, 0.118],
    );
  }
  const curls = part(head, 0, 0.31, -0.23);
  oval(curls, gold, 0, 0.05, 0, 0.14, 0.121, 0.121);
  for (let i = 0; i < 18; i++)
    oval(
      curls,
      i % 3 ? hair : 0x321f25,
      0.128 * Math.sin(i * 2.4),
      0.183 - 0.025 * i,
      -0.12 - 0.018 * i + 0.063 * Math.cos(i * 2.4),
      0.132,
      0.153,
      0.127,
    );
  const cloth = scarf(body, 2.105, 0.003, 1);
  return (t) => {
    body.position.y = 0.009 * Math.sin(t * 2.5);
    head.rotation.y = 0.176 * Math.sin(t * 1.1);
    head.rotation.z = 0.034 * Math.sin(t * 1.6);
    cloth.rotation.y = 0.18 * Math.sin(t * 3);
    curls.rotation.x = 0.07 * Math.sin(t * 2);
    for (let l of lids) l.scale.y = t % 4 > 3.9 ? 0.12 : 1;
  };
}
export function fox(root) {
  const chest = part(root),
    head = part(chest, 0, 1.08, 0.54),
    tail = part(root, 0, 0.733, -0.565);
  oval(chest, fur, 0, 0.695, -0.042, 0.239, 0.267, 0.694);
  oval(chest, ivory, 0, 0.726, 0.371, 0.211, 0.361, 0.219);
  oval(chest, fur, 0, 0.865, 0.36, 0.225, 0.346, 0.228);
  oval(head, fur, 0, 0, 0, 0.268, 0.238, 0.254);
  oval(head, ivory, 0, -0.106, 0.151, 0.183, 0.111, 0.2);
  oval(head, fur, 0, -0.061, 0.205, 0.112, 0.093, 0.162);
  oval(head, black, 0, -0.065, 0.36, 0.067, 0.043, 0.041);
  for (let s of [-1, 1]) {
    oval(
      head,
      ivory,
      s * 0.148,
      -0.084,
      0.086,
      0.144,
      0.077,
      0.143,
    ).rotation.z = s * 0.28;
    const ear = part(head, s * 0.155, 0.11, -0.009);
    ear.rotation.z = -s * 0.32;
    loft(ear, black, [
      [0, 0.121, 0.082],
      [0.12, 0.109, 0.069],
      [0.305, 0.003, 0.005],
    ]);
    loft(ear, fur, [
      [0, 0.125, 0.089, 0.01],
      [0.142, 0.092, 0.056, 0.02],
      [0.257, 0.018, 0.017, 0.016],
    ]);
    loft(ear, 0x743633, [
      [0.041, 0.083, 0.022, 0.083],
      [0.218, 0.008, 0.01, 0.044],
    ]);
    eyes(head, s, 0.133, 0.022, 0.223, true);
    for (let rear of [false, true]) {
      const leg = part(root, s * 0.142, 0, (rear ? -0.421 : 0.36) + s * 0.047);
      oval(leg, fur, 0, 0.608, 0, 0.12, 0.274, 0.157);
      loft(leg, fur, [
        [0.303, 0.052, 0.056, rear ? -0.09 : 0],
        [0.462, 0.083, 0.082, 0.027],
        [0.65, 0.094, 0.1],
      ]);
      loft(leg, black, [
        [0.046, 0.043, 0.05, rear ? -0.06 : 0],
        [0.309, 0.053, 0.057, rear ? -0.09 : 0],
      ]);
      oval(leg, black, 0, 0.053, rear ? -0.025 : 0.037, 0.063, 0.055, 0.098);
    }
  }
  tail.rotation.x = 1.09;
  loft(tail, fur, [
    [-0.885, 0.144, 0.144, 0.047],
    [-0.573, 0.209, 0.191, 0.035],
    [-0.247, 0.151, 0.154],
    [0, 0.076, 0.076],
  ]);
  loft(tail, ivory, [
    [-1.27, 0.004, 0.005, 0.292],
    [-1.068, 0.106, 0.102, 0.136],
    [-0.885, 0.144, 0.144, 0.047],
  ]);
  const cloth = scarf(chest, 0.885, 0.414, 0.856);
  return (t) => {
    chest.position.y = 0.009 * Math.sin(3 * t);
    head.rotation.y = 0.63 + 0.15 * Math.sin(t * 1.44);
    head.rotation.z = 0.09 * Math.sin(t * 2);
    tail.rotation.y = 0.83 + 0.15 * Math.sin(t * 2);
    cloth.rotation.y = 0.27 * Math.sin(t * 3);
  };
}
