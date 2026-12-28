// The start screen's name: Korbi's letters of stone stand on hills that rise out of the sea of clouds, the sun low behind them. The hills are the
// cliffs, boulders and plants of the town. They stay as far ahead as they are, however far the bird flies. All measures here are by the height of a letter.
import { bake } from "../boss/pieces.js";
import { DirectionalLight, HemisphericLight, Vector3 } from "../core/babylon.js";
import { sway } from "../core/dawnwing.js";
import { colour, lerp, smoothstep } from "../core/numbers.js";
import { find, holder, many, matrixOf } from "../core/space.js";
import { CLOUDS } from "./clouds.js";

const LETTERS = 6; // as they lie in their file: letter-0 to letter-5
const GAP = 0.1; // between two of them
const AWAY = { wide: 240, slim: 330 }; // m, on a screen that lies or stands
const ACROSS = { wide: 0.8, slim: 0.85 }; // how much of the picture's width the name takes at most
const HIGH = 0.25; // and of its height
const FOOT = -0.05; // where the letters stand, from the horizon, by the height of the picture
const FOLLOWS = 0.85; // how much of the camera's turning they go along with, so that the name never leaves the picture
const DEEP = 1.25; // how far the rocks are stretched downwards, so that nobody sees them end above the clouds
const CLEARS = 2.6; // s the clouds before the name take to give way

const [FEET, VEIL] = [26, 24];
export const AROUND = FEET + VEIL; // clouds of their own

// piece: [x, top, z towards the bird, height, turn, how much broader]
const ROCKS = {
  "cliff-long_0": [[-2.42, 0.08, -0.04, 0.62, 0.1, 1.2], [-0.3, 0.07, -0.1, 0.6, -0.08, 1.05], [1.5, 0.08, -0.04, 0.62, 0.08, 1.2], [-2.0, -0.2, 0.55, 0.5, -0.24, 0.95], [2.05, -0.16, 0.5, 0.5, 0.28, 0.95]],
  "cliff-tall_0": [[-3.1, -0.02, 0.1, 0.6, 0.6, 1], [-1.34, 0.07, 0, 0.62, 0.4, 1.1], [0.6, 0.075, 0, 0.62, -0.35, 1.05], [2.66, 0.08, -0.04, 0.62, -0.3, 1.3], [-1.1, -0.1, 0.5, 0.55, 0.35, 0.9], [0.98, -0.14, 0.52, 0.5, -0.45, 0.9]],
  "cliff-low_0": [[-3.62, -0.22, 0.1, 0.5, -0.45, 0.85], [3.4, -0.12, 0.1, 0.5, 0.5, 0.9], [-0.1, -0.26, 0.5, 0.42, 0.2, 0.9], [3.0, -0.28, 0.5, 0.42, -0.3, 0.85]],
  "boulders_0": [[-4.1, -0.3, 0.2, 0.24, 0.4, 1], [3.98, -0.28, 0.15, 0.24, 2, 1], [-0.62, -0.26, 0.75, 0.22, 1, 1], [1.5, -0.28, 0.8, 0.2, 3.4, 1], [-2.72, -0.3, 0.8, 0.2, 5, 1]],
};
// piece: [x, foot, z, height, turn]
const PLANTS = {
  "fern_1": [[-3.12, -0.09, 0.4, 0.17, 0], [-1.86, -0.27, 0.86, 0.17, 1], [-1.22, -0.17, 0.82, 0.15, 2], [0.86, -0.21, 0.84, 0.17, 0.5], [2.14, -0.23, 0.84, 0.17, 2.6], [3.3, -0.19, 0.4, 0.17, 4], [-0.2, -0.33, 0.78, 0.13, 3]],
  "flowers_1": [[-2.4, -0.27, 0.88, 0.14, 0.3], [1.1, -0.21, 0.86, 0.13, 1.4], [3.5, -0.19, 0.25, 0.13, 2]],
  "grass_1": [[-2.72, 0, 0.32, 0.12, 0], [-1.72, 0, 0.32, 0.13, 1], [-1.0, 0, 0.3, 0.12, 2.2], [-0.32, 0, 0.26, 0.12, 0.4], [0.42, 0, 0.3, 0.12, 3], [1.1, 0, 0.32, 0.13, 1.8], [1.88, 0, 0.32, 0.12, 0.2], [2.3, 0, 0.34, 0.12, 5], [-0.9, -0.17, 0.82, 0.13, 4], [1.75, -0.23, 0.84, 0.13, 1]],
  "leaves_1": [[-2.2, -0.27, 0.8, 0.05, 0], [-1.12, 0, 0.34, 0.05, 1], [0.7, 0, 0.34, 0.05, 2], [2.5, 0, 0.36, 0.05, 3]],
};

/** Always the same number for a thing, 0 to 1. */
const chance = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

/** The letters side by side, 1 high, their feet at 0. letters: the model. gap: by their height. Returns { root, wide, signs: [mesh] }. */
function setName(scene, letters, gap) {
  const root = holder("name", scene);
  let wide = -gap;
  const signs = Array.from({ length: LETTERS }, (_, i) => {
    const mesh = bake(scene, { meshes: [find(letters, `letter-${i}`)] });
    const { minimum, maximum } = mesh.getBoundingInfo();
    const half = (maximum.x - minimum.x) / 2;
    mesh.parent = root;
    mesh.position.x = wide + gap + half;
    wide = mesh.position.x + half;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.material.fogEnabled = false;
    return mesh;
  });
  for (const mesh of signs) mesh.position.x -= wide / 2;
  return { root, wide, signs };
}

/**
 * letters, rocks, plants: roots of the models. look: a region, see regions.js.
 * Returns { ahead: m, meshes, update(dt, view, way, open), clouds(put) }. view: { camera, lens }, lens: how high it sees when nobody dives, rad.
 * way: how far the bird has flown, m. open: s since the name may be seen, or null.
 */
export function createHills(scene, look, { letters, rocks, plants }) {
  const { root, wide, signs } = setName(scene, letters, GAP);
  root.rotation.y = Math.PI; // they look at whoever comes
  const meshes = [...signs];
  function lay(model, places, spot) {
    for (const [name, all] of Object.entries(places)) {
      const mesh = bake(scene, { meshes: [find(model, name)] }); // 1 high
      const { minimum, maximum } = mesh.getBoundingInfo();
      many(mesh, all.map((one) => spot(one, minimum, maximum)));
      mesh.parent = root;
      mesh.alwaysSelectAsActiveMesh = true;
      mesh.material.fogEnabled = false;
      meshes.push(mesh);
    }
  }
  lay(rocks, ROCKS, ([x, top, z, high, turn, broad], _, { y }) => matrixOf(x, top - y * high * DEEP, z, turn, [high * broad, high * DEEP, high * broad]));
  lay(plants, PLANTS, ([x, foot, z, high, turn], { y }) => matrixOf(x, foot - y * high, z, turn, high));

  // They stand against the light: a golden edge from behind, and enough of the bright clouds before them to see the stone
  const light = (one, colours, intensity) => Object.assign(one, colours, { intensity, includedOnlyMeshes: meshes });
  const gold = colour(look.sun);
  light(new DirectionalLight("rim", new Vector3(0.1, -0.5, -1).normalize(), scene), { diffuse: gold, specular: gold }, 6);
  light(new DirectionalLight("front", new Vector3(-0.55, -0.5, 0.7).normalize(), scene), { diffuse: colour(0xffe2cc), specular: colour(0x000000) }, 1.9);
  light(new HemisphericLight("hills air", Vector3.Up(), scene), { diffuse: colour(0xcfc0ff), groundColor: colour(0xd9a0b4), specular: colour(0x000000) }, 0.75);

  // Clouds around their feet, and before the name until it may be seen
  const feet = Array.from({ length: FEET }, (_, i) => {
    const front = i < 17;
    const n = front ? i / 16 : (i - 17) / 8;
    return { kind: Math.floor(chance(i, 1) * CLOUDS), turned: i % 2 ? 1 : -1, size: lerp(1.3, 2.1, chance(i, 2)), side: (n - 0.5) * 9.6 + 0.5 * (chance(i, 3) - 0.5), up: lerp(-0.76, -0.5, chance(i, 4)), out: front ? 1.0 + 0.5 * chance(i, 5) : -1.2 };
  });
  const veil = Array.from({ length: VEIL }, (_, i) => ({ kind: Math.floor(chance(i, 11) * CLOUDS), turned: i % 2 ? 1 : -1, size: lerp(2, 3, chance(i, 12)), side: ((i % 12) / 11 - 0.5) * 8, up: (i < 12 ? 0.5 : 0) + 0.2 * chance(i, 14), out: 1.7 + 0.4 * chance(i, 15) }));

  let time = 0;
  let gone = 0; // 0 to 1, the clouds before the name
  let size = 1; // m, a letter
  const hills = {
    ahead: AWAY.wide, meshes,
    update(dt, { camera, lens }, way, open) {
      time += dt;
      gone = open === null ? 0 : smoothstep(open, 0, CLEARS);
      const aspect = camera.getEngine().getAspectRatio(camera);
      const how = aspect < 1 ? "slim" : "wide";
      const away = (hills.ahead = AWAY[how]);
      const tall = 2 * away * Math.tan(lens / 2); // m the picture shows there
      size = Math.min((ACROSS[how] * tall * aspect) / wide, HIGH * tall);
      const { x, z } = camera.getForwardRay().direction;
      root.scaling.setAll(size);
      root.position.set(camera.position.x + (x / z) * away * FOLLOWS, FOOT * tall, way + away);
    },
    /** put(cloud): see clouds.js. */
    clouds(put) {
      const { x, y, z } = root.position;
      const lay = (cloud, side, up, thick) => {
        Object.assign(cloud, { wide: cloud.size * size, x: x + side * size, y: y + up * size, z: z - cloud.out * size, thick });
        if (thick > 0) put(cloud);
      };
      feet.forEach((cloud, i) => lay(cloud, cloud.side + 0.12 * sway(time * 0.12, i), cloud.up + 0.03 * sway(time * 0.2, i + 40), 1));
      for (const cloud of veil) lay(cloud, cloud.side * (1 + 0.9 * gone) + 0.8 * gone * Math.sign(cloud.side), cloud.up - 0.5 * gone, 1 - smoothstep(gone, 0.35, 1));
    },
  };
  return hills;
}
