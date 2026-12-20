import * as T from "three";
const { cos, sin, PI, abs, exp } = Math;
function joint(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  parent.add(g);
  g.position.set(x, y, z);
  return g;
}
export async function atlases() {
  return Promise.all(
    ["scout", "brush", "muzzle"].map(async (name) => {
      const map = await new T.TextureLoader().loadAsync("./" + name + ".png");
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 4;
      const m = new T.MeshStandardMaterial({
        map,
        roughness: 0.88,
        side: T.DoubleSide,
      });
      m.onBeforeCompile = (s) => {
        s.vertexShader =
          "attribute vec3 seam; varying vec3 profile;\n" +
          s.vertexShader.replace(
            "#include <begin_vertex>",
            "#include <begin_vertex>\n profile=seam;",
          );
        s.fragmentShader =
          "varying vec3 profile;\n" +
          s.fragmentShader.replace(
            "#include <map_fragment>",
            `#include <map_fragment>
 vec3 c=diffuseColor.rgb;
 vec3 d=texture2D(map,profile.xy).rgb;
 float f=profile.z;
 if(c.g>max(c.r,c.b)*1.04+.004) f=1.;
 if(d.g>max(d.r,d.b)*1.04+.004) {
 d=c;
 if(c.g>max(c.r,c.b)*1.04+.004){
 for(int i=1;i<=16;i++){
 vec2 off=vec2(float(i)*.002,0.);
 d=texture2D(map,vMapUv+off).rgb;
 if(d.g<=max(d.r,d.b)*.96+.001)break;
 d=texture2D(map,vMapUv-off).rgb;
 if(d.g<=max(d.r,d.b)*.96+.001)break;
 }
 }
 }
 diffuseColor.rgb=mix(c,d,f);
 diffuseColor.g=min(diffuseColor.g,max(diffuseColor.r,diffuseColor.b)*1.015);
 `,
          );
      };
      return m;
    }),
  );
}
// Stations describe the centerline and the radii of successive elliptical sections.
// Split front and rear UV islands at the sides of each section.
function surface(parent, m, rows, fn, n = 40) {
  const pos = [],
    uv = [],
    idx = [],
    seam = [];
  for (let side of [1, -1]) {
    for (let j = 0; j < rows.length; j++) {
      for (let i = 0; i <= n; i++) {
        const a = PI * (i / n - 0.5),
          u = sin(a) * side,
          v = cos(a) * side;
        const [x, y, z, s, t, sx = s, sy = t, mix = 0] = fn(
          rows[j],
          u,
          v,
          side,
        );
        const k = pos.length / 3;
        seam.push(sx / m.map.image.width, 1 - sy / m.map.image.height, mix);
        pos.push(x, y, z);
        uv.push(s / m.map.image.width, 1 - t / m.map.image.height);
        if (i && j) idx.push(k - n - 2, k - 1, k, k - n - 2, k, k - n - 1);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("seam", new T.Float32BufferAttribute(seam, 3));
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new T.Mesh(g, m);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
export function woman(root, m) {
  const doll = joint(root);
  doll.scale.setScalar(3.12 / 952);
  const upper = joint(doll),
    head = joint(upper, 0, 802, 0);
  const gauss = (x, w) => exp((-x * x) / (w * w));
  // y, half-width, depth, forward, lateral
  function cut(rows, group = upper, offset = 0, alter = null) {
    return surface(group, m, rows, ([y, w, h, z = 0, x = 0], u, v, side) => {
      let a = x + w * u,
        b = z + h * v;
      if (alter) b += alter(a, y, v);
      let sx = 780 + b * 0.88,
        sy = y,
        fade = 0.62;
      if (group === head) {
        sx = 776 + b * 1.03;
        if (abs(x) > 30) sx = y < 153 ? 763 + v * 14 : 735 + v * 9;
        if (y < 68) {
          sx = 1222 + b * 0.3;
          sy = 78 + y * 0.42;
        }
        if (y > 175 && x === 0) sx = 780 + b * 0.78;
      } else if (group === doll) {
        sx = 755 + b * 0.72;
        if (y > 918) sx = 771 + b * 0.67;
        sy = Math.min(971, y);
      } else if (abs(x) > 75) {
        sx =
          750 +
          v * Math.min(26, h * 0.71) +
          (y > 441 ? Math.min(31, (y - 441) * 0.4) : 0);
        if (y > 477) sx = 789 + v * 13;
        if (x < 0 && y > 408 && y < 482 && abs(x) < 120) sx = 718 + v * 18;
      } else if (y < 201) {
        sx = 775 + b * 0.44;
      } else if (y >= 200 && y < 260 && w < 70) {
        sx = 803 + v * 12;
      } else if (y > 268) {
        sx = y > 449 ? (y > 575 ? 399 : 397) + v * 14 : 320 + v * 42;
        fade = 0.33;
      }
      return [
        a,
        982 - y - offset,
        b,
        side > 0 ? 325 + a * 0.976 : 1222 - a * 0.974,
        y,
        sx,
        sy,
        T.MathUtils.smoothstep(abs(v), 0, fade) * -1 + 1,
      ];
    });
  }
  cut(
    [
      [191, 33, 32],
      [215, 74, 45],
      [230, 94, 49],
      [258, 87, 56],
      [295, 79, 61],
      [332, 74, 54],
      [369, 66, 45],
      [433, 83, 56],
      [493, 100, 66],
      [552, 115, 74],
      [564, 109, 74],
      [575, 103, 71],
      [616, 94, 63],
      [629, 70, 53],
    ],
    upper,
  );
  cut([
    [359, 67, 48],
    [367, 71, 52],
    [389, 71, 53],
    [416, 80, 54],
    [435, 86, 58],
    [440, 82, 56],
  ]);
  cut([
    [151, 30, 28],
    [199, 32, 31],
    [224, 33, 33],
  ]);
  cut([
    [185, 36, 39],
    [199, 54, 49],
    [216, 62, 54],
    [231, 57, 56],
    [248, 31, 54],
    [254, 8, 50],
  ]);
  // sculpted skull with eye sockets, cheek planes, nose bridge and lips
  const skull = [
    [46, 9, 10, -10],
    [51, 34, 36, -10],
    [67, 48, 53, -7],
    [88, 54, 62, -4],
    [109, 55, 61, -4],
    [122, 54, 58, -4],
    [132, 52, 55, -3],
    [143, 49, 54, -2],
    [153, 45, 50, 2],
    [165, 40, 44, 6],
    [177, 32, 34, 14],
    [186, 21, 24, 21],
    [192, 9, 11, 30],
    [193, 1, 1, 32],
  ];
  const rows = [];
  for (let i = 1; i < skull.length; i++)
    for (let j = 0; j < 5; j++)
      rows.push(skull[i - 1].map((x, k) => x + ((skull[i][k] - x) * j) / 5));
  cut(rows, head, 802, (x, y, v) =>
    v > 0
      ? v *
        (14 * gauss(x, 8) * gauss(y - 151, 10) +
          6 * gauss(x, 7) * gauss(y - 139, 19) -
          5 * gauss(abs(x) - 22, 12) * gauss(y - 129, 8) +
          3 * gauss(x, 16) * gauss(y - 169, 4))
      : 0,
  );
  // ponytail, crown and side locks
  function hair(rows) {
    const base = surface(head, m, rows, ([y, w, h, z, x = 0], u, v) => [
      x + w * u,
      180 - y,
      z + h * v,
      1222 - (x + w * u) * 0.86,
      y,
      1220 + v * 29,
      Math.min(230, Math.max(62, y)),
      1 - T.MathUtils.smoothstep(abs(v), 0, 0.62),
    ]);
    fringe(base, 1100, 7, true);
  }
  hair([
    [32, 4, 4, -47],
    [39, 24, 24, -57],
    [65, 42, 38, -66],
    [90, 37, 35, -76],
    [117, 43, 43, -87],
    [152, 56, 39, -92],
    [205, 65, 33, -94],
    [242, 52, 29, -91],
    [275, 28, 21, -88],
    [297, 6, 9, -91],
  ]);
  for (let s of [-1, 1]) {
    hair([
      [54, 6, 8, -66, 21 * s],
      [95, 20, 19, -84, s * 34],
      [151, 22, 18, -99, s * 39],
      [184, 18, 19, -106, s * 43],
      [215, 18, 16, -110, s * 37],
      [251, 9, 10, -107, s * 47],
      [273, 1, 1, -97, s * 41],
    ]);
    cut(
      [
        [115, 1, 2, -2, s * 69],
        [124, 10, 7, 0, s * 59],
        [139, 10, 8, 0, s * 53],
        [151, 3, 3, 0, s * 51],
      ],
      head,
      802,
    );
    cut(
      [
        [85, 5, 8, 28, s * 40],
        [109, 10, 11, 31, s * 48],
        [148, 8, 9, 35, s * 46],
        [192, 9, 10, 47, s * 46],
        [231, 8, 9, 49, s * 48],
        [250, 11, 10, 53, s * 49],
        [267, 2, 2, 55, s * 54],
      ],
      head,
      802,
    );
    const limb = (r, g = upper) =>
      cut(
        r.map(([y, x, w, d, z = 0]) => [y, w, d, z, x * s]),
        g,
      );
    limb([
      [224, 80, 12, 26],
      [233, 88, 21, 40],
      [250, 94, 26, 47],
      [279, 104, 27, 42],
      [307, 112, 29, 39],
      [324, 118, 32, 39],
      [336, 122, 31, 40],
      [347, 126, 30, 39],
      [364, 135, 22, 27],
      [387, 146, 20, 24],
      [398, 150, 26, 29],
      [428, 167, 21, 24],
      [461, 183, 16, 19],
      [473, 187, 19, 21],
      [484, 188, 14, 15],
    ]);
    limb([
      [477, 188, 12, 13],
      [492, 194, 16, 12],
      [509, 200, 12, 12],
      [528, 207, 6, 10],
      [539, 203, 7, 9],
      [550, 196, 2, 5],
    ]);
    limb([
      [488, 186, 6, 6, 6],
      [511, 178, 5, 6, 12],
      [521, 177, 3, 3, 14],
    ]);
    limb(
      [
        [585, 51, 43, 56],
        [641, 54, 39, 47],
        [677, 56, 34, 42],
        [694, 57, 40, 43],
        [722, 60, 30, 33],
        [765, 62, 32, 34],
        [780, 64, 43, 46],
        [801, 64, 44, 47],
        [826, 64, 33, 37],
        [876, 64, 26, 29],
        [912, 64, 29, 38],
        [932, 64, 31, 53, 13],
        [952, 67, 32, 71, 28],
        [968, 67, 31, 73, 28],
        [979, 67, 27, 70, 28],
        [980, 67, 1, 1, 28],
      ],
      doll,
    );
  }
  cut([
    [410, 6, 10, 14, -93],
    [427, 17, 26, 13, -95],
    [465, 20, 30, 14, -105],
    [481, 13, 22, 14, -109],
  ]);
  // sheathed sword, kept on her left hip in both views
  surface(
    upper,
    m,
    [
      [365, 7],
      [375, 10],
      [387, 6],
      [432, 7],
      [438, 21],
      [447, 17],
      [456, 11],
      [620, 8],
      [650, 1],
    ],
    ([y, w], u, v, side) => {
      const x = 81 + (y - 365) * 0.29 + w * u;
      return [
        x,
        982 - y,
        14 + v * w,
        side > 0 ? 326 + x : 1222 - x,
        y,
        408 + (y - 365) * 0.29 + w * u * 0.55,
        y + 1,
        0,
      ];
    },
  );
  const ribbons = [];
  for (let side of [-1, 1]) {
    const strips = surface(
      upper,
      m,
      Array.from({ length: 28 }, (_, i) => i / 27),
      (f, u, v) => {
        const x = side * (39 + 38 * f),
          y = 209 + 143 * f;
        return [
          x + u * 18,
          982 - y,
          -57 - 49 * f + 4 * v + 3 * sin(6 * u),
          side > 0 ? 1162 + u * 9 : 1280 + u * 8,
          252 + 92 * f,
        ];
      },
    );
    ribbons.push([
      strips.geometry,
      strips.geometry.attributes.position.array.slice(),
      side,
    ]);
  }
  return (t) => {
    for (const [geo, rest, s] of ribbons) {
      const p = geo.attributes.position;
      for (let j = 0; j < p.count; j++) {
        const y = rest[3 * j + 1],
          f = (773 - y) / 143,
          drift = sin(t * 2.4 - 3 * f + s);
        p.setXYZ(
          j,
          rest[3 * j] + f * f * (113 + 19 * drift),
          y + f * f * (55 + 17 * drift),
          rest[3 * j + 2] - f * (32 + 14 * sin(t * 3 - f)),
        );
      }
      p.needsUpdate = true;
    }
    head.rotation.y = 0.059 * sin(1.4 * t);
    head.rotation.z = 0.017 * sin(t);
    upper.position.y = 1.5 * sin(t * 2.7);
  };
}
export function fox(root, m, face) {
  const g = joint(root);
  g.scale.setScalar(0.0019);
  const chest = joint(g),
    head = joint(chest, 0, 984 - 233, 751 - 293),
    tail = joint(g, 0, 984 - 432, 751 - 922);
  function trunk(group, rows, x0 = 751, y0 = 984) {
    const base = surface(group, m, rows, ([x, y, h, w], u, v) => [
      v * w,
      y0 - y - h * u,
      x0 - x,
      x < 338 ? 335 + v * w * 0.24 : x,
      x < 338 ? 397 + h * u * 0.58 : y + h * u * 0.89,
      x < 338 ? 331 + v * w * 0.17 : x > 1370 ? 1360 : x,
      x < 338 ? 417 + h * u * 0.55 : y + h * u * 0.71,
      1 - T.MathUtils.smoothstep(abs(v), 0, 0.5),
    ]);
    fringe(base, group === tail ? 10500 : 16800, group === tail ? 32 : 17);
  }
  trunk(chest, [
    [354, 390, 1, 1],
    [356, 385, 68, 60],
    [359, 388, 118, 92],
    [364, 394, 152, 119],
    [390, 421, 203, 159],
    [480, 443, 176, 154],
    [591, 455, 146, 129],
    [687, 427, 139, 113],
    [784, 411, 134, 116],
    [892, 408, 117, 127],
    [956, 414, 92, 102],
    [1012, 427, 50, 45],
    [1020, 423, 2, 2],
  ]);
  trunk(
    tail,
    [
      [906, 408, 53, 63],
      [1000, 462, 99, 91],
      [1102, 550, 121, 111],
      [1204, 629, 112, 114],
      [1304, 650, 95, 101],
      [1394, 626, 61, 73],
      [1460, 602, 7, 9],
    ],
    922,
    432,
  );
  const ruff = surface(
    chest,
    face,
    [
      [264, 58, 50, 451],
      [307, 112, 96, 426],
      [369, 141, 108, 421],
      [419, 145, 116, 405],
      [493, 126, 104, 389],
      [554, 90, 68, 378],
      [597, 15, 13, 332],
    ],
    ([y, w, h, z], u, v) => [
      w * u,
      984 - y,
      z + h * v,
      627 + u * w * 1.76,
      950 + (y - 264) * 0.83,
      624 + v * 282,
      948 + (y - 264) * 0.82,
      1 - T.MathUtils.smoothstep(abs(v), 0, 0.72),
    ],
  );
  fringe(ruff, 16500, 12);
  const legs = [];
  function leg(s, rows) {
    const geo = surface(g, m, rows, ([y, x, w, d], u, v) => [
      s * d + v * w * 0.91,
      984 - y - (984 - rows.at(-1)[0]) * T.MathUtils.smoothstep(y, 620, 900),
      751 - x - w * u,
      x + w * u * 0.71,
      y - 4,
      x + w * u * 0.28,
      y - 7,
      1 - T.MathUtils.smoothstep(abs(v), 0, 0.56),
    ]).geometry;
    legs.push([
      geo,
      geo.attributes.position.array.slice(),
      rows[0][1] < 600,
      s,
    ]);
  }
  leg(-1, [
    [480, 390, 59, 80],
    [620, 388, 47, 83],
    [744, 382, 32, 89],
    [893, 372, 31, 96],
    [926, 349, 47, 96],
    [952, 338, 53, 96],
    [964, 339, 41, 96],
    [965, 337, 1, 96],
  ]);
  leg(1, [
    [430, 479, 60, 78],
    [540, 488, 71, 87],
    [631, 490, 49, 89],
    [766, 485, 36, 89],
    [876, 471, 32, 92],
    [933, 464, 38, 95],
    [965, 437, 50, 95],
    [980, 435, 39, 95],
    [981, 435, 2, 95],
  ]);
  leg(-1, [
    [459, 781, 88, 81],
    [595, 767, 66, 87],
    [662, 811, 56, 89],
    [756, 854, 37, 96],
    [895, 810, 29, 100],
    [922, 793, 47, 100],
    [948, 781, 48, 100],
    [949, 781, 2, 100],
  ]);
  leg(1, [
    [357, 884, 75, 64],
    [456, 904, 111, 85],
    [565, 915, 88, 89],
    [663, 979, 63, 93],
    [758, 1041, 33, 96],
    [916, 1030, 28, 102],
    [942, 1012, 41, 102],
    [969, 1007, 42, 102],
    [970, 1007, 1, 102],
  ]);
  const q = 0.35;
  function skull(rows) {
    const base = surface(
      head,
      face,
      rows,
      ([y, w, h, z, x = 0], u, v, side) => {
        const a = x + w * u;
        const bridge =
          side > 0
            ? Math.exp(-((y - 792) ** 2) / 22000 - (a / 139) ** 2) * 290 * v
            : 0;
        return [
          a * q,
          (590 - y) * q,
          (z + h * v + bridge) * q,
          side > 0 ? 627 + a : 627 - a * 0.39,
          side > 0 ? y : Math.min(462, 300 + (y - 280) * 0.25),
          627 + a * 0.76,
          x === 0 ? Math.min(490, Math.max(330, y)) : y,
          side < 0 && x !== 0 ? 0.55 : 0,
        ];
      },
    );
    fringe(base, 3800, 6);
  }
  skull([
    [249, 35, 32, -62],
    [271, 183, 175, -54],
    [353, 301, 285, -50],
    [472, 344, 332, -39],
    [560, 369, 349, -37],
    [601, 389, 351, -27],
    [664, 421, 349, -25],
    [711, 432, 339, -17],
    [758, 405, 325, -6],
    [790, 378, 313, 0],
    [826, 332, 305, 0],
    [871, 261, 283, 3],
    [912, 145, 214, 11],
    [940, 11, 45, 19],
  ]);
  for (let s of [-1, 1])
    skull([
      [44, 6, 6, -112, s * 322],
      [77, 59, 32, -100, s * 315],
      [175, 112, 57, -67, s * 297],
      [281, 141, 83, -48, s * 263],
      [367, 113, 74, -32, s * 269],
      [450, 45, 25, -36, s * 283],
    ]);
  return (t, leap = 0) => {
    for (const [geo, rest, front, s] of legs) {
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = rest[i * 3 + 1],
          f = Math.max(0, Math.min(1, (405 - y) / 361));
        const bend = leap * f * (front ? 1 : 0.86);
        p.setY(i, y + bend * (120 + s * 21));
        p.setZ(
          i,
          rest[i * 3 + 2] +
            bend * (front ? 106 : -153) +
            leap * sin(f * PI) * (front ? -61 : 42),
        );
      }
      p.needsUpdate = true;
    }
    head.rotation.x = 0.025 + leap * 0.13;
    g.rotation.x = leap * 0.288;
    tail.rotation.x = leap * 0.64;
    head.rotation.y = 0.71 + 0.083 * sin(1.34 * t);
    head.rotation.z = 0.049 * sin(1.63 * t);
    tail.rotation.y = 0.19 * sin(t * 1.6);
    chest.position.y = 3 * sin(t * 2.7);
  };
}

// Tapered guard hairs inherit the underlying mesh's two UV sets.
function fringe(base, count, length, hair = false) {
  const {
    index,
    attributes: { position, normal, uv, seam },
  } = base.geometry;
  const g = new T.BufferGeometry(),
    pts = [],
    ns = [],
    us = [],
    ss = [];
  let seed = 43;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < count; k++) {
    const f = 3 * Math.floor((random() * index.count) / 3),
      a = random(),
      b = (1 - a) * random();
    const read = (attr, c) =>
      a * attr.getComponent(index.getX(f), c) +
      b * attr.getComponent(index.getX(f + 1), c) +
      (1 - a - b) * attr.getComponent(index.getX(f + 2), c);
    const p = new T.Vector3(...[0, 1, 2].map((c) => read(position, c)));
    const n = new T.Vector3(
      ...[0, 1, 2].map((c) => read(normal, c)),
    ).normalize();
    // Surface winding is inward on the vertical lofts.
    if (hair || length === 6 || length === 12) n.negate();
    const d = new T.Vector3(
      random() - 0.5,
      -0.51 - random() * 0.52,
      hair ? 0 : length === 12 ? 0.14 : -1,
    );
    d.addScaledVector(n, 0.62 - d.dot(n))
      .normalize()
      .multiplyScalar(length * (0.4 + random()));
    const side = new T.Vector3()
      .crossVectors(n, d)
      .normalize()
      .applyAxisAngle(d.clone().normalize(), random() * PI)
      .multiplyScalar(length * 0.055);
    for (let j of [-1, 1, 0]) {
      pts.push(
        ...p
          .clone()
          .add(j === 0 ? d : side.clone().multiplyScalar(j))
          .toArray(),
      );
      ns.push(...n.toArray());
      us.push(read(uv, 0), read(uv, 1));
      ss.push(read(seam, 0), read(seam, 1), read(seam, 2));
    }
  }
  for (const [name, data, size] of [
    ["position", pts, 3],
    ["normal", ns, 3],
    ["uv", us, 2],
    ["seam", ss, 3],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(data, size));
  base.add(new T.Mesh(g, base.material));
}
