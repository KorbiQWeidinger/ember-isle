import * as T from "three";
const cube = new T.BoxGeometry(),
  ball = new T.DodecahedronGeometry(0.5),
  cone = new T.ConeGeometry(0.5, 1, 8),
  disc = new T.CylinderGeometry(0.5, 0.5, 1, 16),
  gem = new T.OctahedronGeometry(0.5),
  mats = {};
function shape(parent, geo, color, x, y, z, w, h = w, d = w) {
  let m = new T.Mesh(
    geo,
    (mats[color] ??= new T.MeshStandardMaterial({ color, flatShading: true })),
  );
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
const stone = 0x758986,
  light = 0xb1bbaa,
  gold = 0xffac20,
  ink = 0x252339,
  cream = 0xffebbe;

export { shape, cube, ball, cone, disc, gem, mats, stone, gold, cream };
export function pine(land, x, z, h) {
  shape(land, disc, 0x805038, x, 0.8, z, 0.45, 1.6, 0.45);
  for (let k = 0; k < 3; k++)
    shape(
      land,
      cone,
      [0x126951, 0x19895a, 0x46aa57][k],
      x,
      h * (0.45 + k * 0.21),
      z,
      h * (0.75 - k * 0.13),
      h * 0.65,
      h * (0.75 - k * 0.13),
    );
}
export function gate(land) {
  for (let x of [-2, 2]) {
    for (let j = 0; j < 5; j++)
      shape(
        land,
        cube,
        j % 2 ? stone : light,
        x,
        0.55 + j * 1.1,
        -18,
        j ? 1.2 : 1.8,
        1.07,
        1.5,
      );
    shape(land, cube, gold, x, 4, -17.2, 0.51, 0.51, 0.12).rotation.z = 0.785;
  }
  shape(land, cube, stone, 0, 5.7, -18, 6, 0.8, 2);
  shape(land, cube, 0x528839, 0, 6.2, -18, 6.2, 0.25, 2.1);
  shape(land, gem, gold, 0, 5.6, -16.9, 1.3, 1.9, 0.6);
}
export function monster(g) {
  shape(g, ball, 0x633884, 0, 0.55, 0, 1.45, 1.3, 1.25);
  for (let s of [-1, 1]) {
    shape(
      g,
      ball,
      0xffdf46,
      s * 0.23,
      0.66,
      0.54,
      0.22,
      0.11,
      0.08,
    ).rotation.z = s * 0.35;
    shape(g, cone, ink, s * 0.39, 1.1, 0, 0.3, 0.5, 0.3);
  }
  return g;
}
export function ember(land, g, x, z) {
  shape(land, disc, stone, x, 0.22, z, 1.65, 0.44, 1.65);
  shape(land, disc, cream, x, 0.49, z, 1.42, 0.12, 1.42);
  shape(g, gem, gold, 0, 0, 0, 0.82, 1.42, 0.82);
  shape(g, new T.TorusGeometry(0.86, 0.035, 6, 36), 0xffec80, 0, 0, 0, 1);
  return g;
}
function joint(parent, x, y, z) {
  const g = new T.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
export function blade(g) {
  shape(g, disc, 0x57352b, 0, 0, 0, 0.1, 0.48, 0.1).rotation.x = Math.PI / 2;
  shape(g, gem, gold, 0, 0, 0.24, 0.18);
  shape(g, gem, gold, 0, 0, -0.21, 0.62, 0.2, 0.17);
  shape(g, gem, 0x22dbde, 0, 0.09, -0.21, 0.15);
  shape(
    g,
    new T.CylinderGeometry(0.065, 0.13, 1, 4),
    0x92e4ff,
    0,
    0,
    -0.75,
    1,
  ).rotation.x = Math.PI / 2;
  shape(
    g,
    new T.ConeGeometry(0.065, 0.26, 4),
    0xe2ffff,
    0,
    0,
    -1.38,
    1,
  ).rotation.x = -Math.PI / 2;
}
export function fox(root) {
  const fur = 0xed601b,
    red = 0xc21d36,
    blue = 0x116584,
    leather = 0x502a28;
  const torso = joint(root, 0, 0.75, 0),
    head = joint(torso, 0, 0.82, -0.03),
    tail = joint(torso, 0, -0.17, 0.23),
    sword = joint(torso, 0.53, -0.01, -0.19);
  blade(sword);
  shape(
    torso,
    new T.CylinderGeometry(0.26, 0.41, 0.69, 9),
    blue,
    0,
    0.02,
    0,
    1,
    1,
    0.82,
  );
  shape(torso, disc, leather, 0, -0.12, 0, 0.8, 0.125, 0.64);
  shape(torso, cube, gold, 0, -0.12, -0.33, 0.18, 0.13, 0.04);
  shape(torso, disc, red, 0, 0.36, 0, 0.89, 0.23, 0.8);
  shape(torso, gem, gold, 0, 0.32, -0.42, 0.23, 0.31, 0.12);
  shape(torso, gem, 0xff6031, 0, 0.32, -0.475, 0.115, 0.17, 0.04);
  shape(torso, ball, leather, 0, 0.11, 0.32, 0.64, 0.65, 0.36);
  shape(torso, cube, 0xad5729, 0, 0.18, 0.47, 0.48, 0.23, 0.08);
  shape(torso, gem, gold, 0, 0.09, 0.52, 0.11);
  const ribbon = joint(torso, -0.28, 0.37, 0.22);
  shape(ribbon, cube, red, -0.23, 0, 0.37, 0.23, 0.06, 0.91).rotation.y = -0.55;
  shape(tail, ball, fur, 0, 0.12, 0.48, 0.64, 0.67, 1.32).rotation.x = -0.35;
  shape(tail, cone, cream, 0, 0.39, 1, 0.58, 0.66, 0.58).rotation.x = 0.94;
  shape(head, new T.IcosahedronGeometry(0.5, 1), fur, 0, 0, 0, 1.19, 1, 0.98);
  const eyes = [],
    feet = [];
  for (const s of [-1, 1]) {
    const ear = joint(head, s * 0.36, 0.36, 0);
    ear.rotation.z = -s * 0.32;
    shape(ear, cone, ink, 0, 0.18, 0, 0.5, 0.75, 0.32);
    shape(ear, cone, fur, 0, 0.105, -0.023, 0.53, 0.58, 0.35);
    shape(ear, cone, 0xffaf7e, 0, 0.1, -0.101, 0.3, 0.38, 0.26);
    shape(
      head,
      ball,
      cream,
      s * 0.235,
      -0.165,
      -0.294,
      0.63,
      0.36,
      0.38,
    ).rotation.z = s * 0.28;
    shape(
      head,
      gem,
      cream,
      s * 0.457,
      -0.135,
      -0.21,
      0.43,
      0.25,
      0.24,
    ).rotation.z = s * 0.32;
    const eye = joint(head, s * 0.233, 0.02, -0.449);
    eyes.push(eye);
    shape(eye, ball, ink, 0, 0, 0, 0.143, 0.215, 0.1);
    shape(eye, ball, 0xffffff, 0.019, 0.045, -0.044, 0.045);
    shape(
      head,
      ball,
      cream,
      s * 0.246,
      0.185,
      -0.395,
      0.16,
      0.069,
      0.076,
    ).rotation.z = -s * 0.21;
    shape(torso, ball, blue, s * 0.397, 0.16, 0, 0.32, 0.42, 0.4);
    shape(torso, ball, leather, s * 0.495, -0.01, -0.12, 0.25, 0.34, 0.31);
    const foot = joint(root, s * 0.195, 0.46, 0);
    feet.push(foot);
    shape(foot, disc, ink, 0, -0.15, 0, 0.24, 0.36, 0.25);
    shape(foot, ball, leather, 0, -0.32, -0.048, 0.34, 0.32, 0.49);
    shape(foot, disc, 0x99512f, 0, -0.2, 0, 0.32, 0.083, 0.32);
  }
  shape(head, ball, cream, 0, -0.157, -0.469, 0.46, 0.31, 0.37);
  shape(head, ball, ink, 0, -0.086, -0.622, 0.19, 0.134, 0.118);
  return (t, run, attack) => {
    const wave = Math.sin(t * 2.7),
      stride = run ? Math.sin(12 * t) : 0;
    torso.position.y = 0.75 + 0.021 * wave + 0.046 * Math.abs(stride);
    head.rotation.set(0.04 * wave, 0.115 * Math.sin(t * 1.6), 0.04 * wave);
    eyes.forEach((e) => (e.scale.y = t % 3.8 < 0.11 ? 0.09 : 1));
    feet.forEach((f, i) => (f.rotation.x = (i ? 1 : -1) * stride * 0.74));
    tail.rotation.set(-0.12 * wave, -0.68 + 0.37 * wave, 0);
    ribbon.rotation.x = 0.25 * Math.sin(t * 5);
    sword.rotation.set(
      attack > 0 ? 0 : 1.04,
      attack > 0 ? attack * 16 - 3 : -0.39,
      0,
    );
  };
}

export function classic(hero) {
  const orange = 0xe85420;
  shape(hero, ball, 0x166088, 0, 0.74, 0, 0.86, 1, 0.64);
  shape(hero, ball, orange, 0, 1.43, 0, 1.15, 0.98, 0.98);
  shape(hero, ball, cream, 0, 1.29, -0.39, 0.7, 0.42, 0.49);
  shape(hero, ball, ink, 0, 1.35, -0.64, 0.18);
  shape(hero, disc, 0xcc2033, 0, 1, 0, 0.94, 0.24, 0.84);
  shape(hero, ball, orange, 0, 0.65, 0.56, 0.52, 0.52, 1.26).rotation.x = -0.35;
  shape(hero, ball, cream, 0, 0.84, 1, 0.38, 0.42, 0.58);
  const boots = [];
  for (let s of [-1, 1]) {
    shape(hero, cone, orange, s * 0.35, 1.93, 0, 0.48, 0.7, 0.42).rotation.z =
      -s * 0.18;
    shape(hero, ball, ink, s * 0.27, 1.5, -0.4, 0.115, 0.2, 0.1);
    boots.push(shape(hero, cube, ink, s * 0.2, 0.21, 0, 0.29, 0.43, 0.41));
  }
  const sword = joint(hero, 0.46, 0, -0.1);
  sword.position.y = 0.73;
  shape(sword, cube, gold, 0, 0, -0.22, 0.55, 0.13, 0.15);
  shape(sword, cube, 0xc0faff, 0, 0, -0.91, 0.175, 0.1, 1.3);
  return (t, speed, attack) => {
    const { sin, PI } = Math;
    sword.rotation.y = attack > 0 ? attack * 16 - 3 : -0.2;
    sword.rotation.x = attack > 0 ? 0 : 0.85;
    boots.forEach(
      (m, i) => (m.rotation.x = speed ? sin(12 * t + i * PI) * 0.65 : 0),
    );
  };
}
