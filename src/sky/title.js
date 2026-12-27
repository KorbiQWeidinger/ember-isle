// Words in Korbi's letters of stone, hung before the camera: the name of the game over the flight on the start screen and over the valley when
// the opening first shows it, and under it on the start screen Start and Continue.
import { bake } from "../boss/pieces.js";
import { DirectionalLight, HemisphericLight, Material, Vector3 } from "../core/babylon.js";
import { sway } from "../core/dawnwing.js";
import { colour, near } from "../core/numbers.js";
import { find, holder } from "../core/space.js";

const FAR = 10; // m before the camera
const NAME = "AYTHRA"; // as its letters lie in their file: letter-0 to letter-5
const GAP = 0.44; // between two letters of the name, by their height
const CLOSE = 0.13; // and of the other words
const BRIGHT = { sun: 3.2, air: 0.75, sky: 0xe6dcff, ground: 0xffc9a0 }; // the light on the name, which stands before the sky
const DARK = { sun: 1.5, air: 0.42, sky: 0xb7a4e6, ground: 0x8a6fae }; // and on what stands before the bright clouds

/**
 * light: BRIGHT or DARK. models: roots with letters, those of the name first. Returns word(text, gap): { shown, high, x, y, chosen, wide, update(dt) }.
 * shown: 0 to 1. x, y: its middle on the picture, -1 to 1. high: of its letters, by the height of the picture. chosen: 0 to 1. wide: by its height.
 */
function createLetters(camera, light, ...models) {
  const scene = camera.getScene();
  // They have a light of their own, wherever the camera looks
  const sun = new DirectionalLight("title sun", new Vector3(-0.5, -0.6, -0.75).normalize(), scene);
  sun.parent = camera;
  sun.diffuse = sun.specular = colour(0xffdfb4);
  const air = new HemisphericLight("title air", Vector3.Up(), scene);
  air.diffuse = colour(light.sky);
  air.groundColor = colour(light.ground);
  sun.includedOnlyMeshes = [];
  air.includedOnlyMeshes = [];
  [sun.intensity, air.intensity] = [light.sun, light.air];
  const letterOf = (sign) => models.map((root) => find(root, `letter-${sign}`) ?? find(root, `letter-${NAME.indexOf(sign)}`)).find(Boolean);

  return (text, gap) => {
    const root = holder(text, scene);
    root.parent = camera;
    let wide = -gap;
    const signs = [...text].map((sign) => {
      const mesh = bake(scene, { meshes: [letterOf(sign)] });
      const { minimum, maximum } = mesh.getBoundingInfo();
      const half = (maximum.x - minimum.x) / 2;
      const place = holder("letter", scene, mesh);
      place.parent = root;
      place.position.x = wide + gap + half;
      mesh.position.y = -0.5;
      wide = place.position.x + half;
      mesh.renderingGroupId = 1; // before everything else
      mesh.alwaysSelectAsActiveMesh = true;
      Object.assign(mesh.material, { fogEnabled: false, forceDepthWrite: true, transparencyMode: Material.MATERIAL_ALPHABLEND });
      return { place, mesh };
    });
    for (const { place } of signs) place.position.x -= wide / 2;
    for (const one of [sun, air]) one.includedOnlyMeshes = [...one.includedOnlyMeshes, ...signs.map(({ mesh }) => mesh)];
    let time = text.length;
    const word = {
      shown: 0, x: 0, y: 0, high: 0.1, wide,
      update(dt) {
        time += dt;
        const { shown, x, y, high } = word;
        root.setEnabled(shown > 0.002);
        if (shown <= 0.002) return;
        const tall = 2 * FAR * Math.tan(camera.fov / 2);
        root.scaling.setAll(tall * high);
        root.position.set((x * tall * camera.getEngine().getAspectRatio(camera)) / 2, (y * tall) / 2, -FAR);
        signs.forEach(({ place, mesh }, i) => {
          mesh.visibility = shown;
          place.rotation.set(0.03 * sway(time * 0.5, i), 0.09 * sway(time * 0.4, i + 8), 0.012 * sway(time * 0.6, i + 16));
          place.position.y = 0.03 * sway(time * 0.5, i + 24);
        });
      },
    };
    return word;
  };
}

function layTitle(camera, word) {
  const aspect = camera.getEngine().getAspectRatio(camera);
  const slim = aspect < 1;
  word.high = (aspect * (slim ? 0.86 : Math.min(0.56, 1.15 / aspect))) / word.wide;
  word.y = slim ? 0.62 : 0.58;
}

/** The name alone. letters: the model. Returns { shown, update(dt) }; shown: 0 to 1. */
export function createTitle(camera, letters) {
  const word = createLetters(camera, BRIGHT, letters)(NAME, GAP);
  const { update } = word;
  word.update = (dt) => (layTitle(camera, word), update(dt));
  return word;
}

/**
 * The start screen: the name, and the words one can choose. letters, more: the models. Returns the name, with choose([{ text, x, y, high, chosen }]):
 * where the page wants to have them, on the picture from -1 to 1; an empty list takes them away.
 */
export function createStartScreen(camera, letters, more) {
  const title = createLetters(camera, BRIGHT, letters)(NAME, GAP);
  const letter = createLetters(camera, DARK, letters, more);
  const words = {};
  const { update } = title;
  return Object.assign(title, {
    choose(wanted) {
      for (const text in words) words[text].there = false;
      for (const { text, ...how } of wanted) {
        const word = (words[text] ??= Object.assign(letter(text, CLOSE), { size: 0.9 }));
        Object.assign(word, { there: true, at: how });
      }
    },
    update(dt) {
      layTitle(camera, title);
      update(dt);
      for (const word of Object.values(words)) {
        const { x, y, high, chosen } = word.at;
        word.shown = Math.min(1, Math.max(0, word.shown + (word.there ? dt : -dt) / 0.6));
        word.size += ((chosen ? 1 : 0.8) - word.size) * near(12, dt); // the one that is chosen comes closer
        Object.assign(word, { x, y, high: high * word.size });
        word.update(dt);
      }
    },
  });
}
