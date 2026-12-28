// The name of the game in Korbi's letters of stone: hung before the camera when the opening first shows the valley. On the start screen the same
// letters stand on hills, see hills.js.
import { bake } from "../boss/pieces.js";
import { DirectionalLight, HemisphericLight, Material, Vector3 } from "../core/babylon.js";
import { sway } from "../core/dawnwing.js";
import { colour } from "../core/numbers.js";
import { find, holder } from "../core/space.js";

const FAR = 10; // m before the camera
const LETTERS = 6; // as they lie in their file: letter-0 to letter-5
const GAP = 0.44; // between two letters, by their height

/** The letters side by side, 1 high, their feet at 0. letters: the model. gap: by their height. Returns { root, wide, signs: [{ place, mesh }] }. */
export function setName(scene, letters, gap) {
  const root = holder("name", scene);
  let wide = -gap;
  const signs = Array.from({ length: LETTERS }, (_, i) => {
    const mesh = bake(scene, { meshes: [find(letters, `letter-${i}`)] });
    const { minimum, maximum } = mesh.getBoundingInfo();
    const half = (maximum.x - minimum.x) / 2;
    const place = holder("letter", scene, mesh);
    place.parent = root;
    place.position.x = wide + gap + half;
    wide = place.position.x + half;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.material.fogEnabled = false;
    return { place, mesh };
  });
  for (const { place } of signs) place.position.x -= wide / 2;
  return { root, wide, signs };
}

/** The name before the camera. letters: the model. Returns { shown, update(dt) }; shown: 0 to 1. */
export function createTitle(camera, letters) {
  const scene = camera.getScene();
  const { root, wide, signs } = setName(scene, letters, GAP);
  root.parent = camera;
  for (const { mesh } of signs) {
    mesh.position.y = -0.5;
    mesh.renderingGroupId = 1; // before everything else
    Object.assign(mesh.material, { forceDepthWrite: true, transparencyMode: Material.MATERIAL_ALPHABLEND });
  }
  // They have a light of their own, wherever the camera looks
  const sun = new DirectionalLight("title sun", new Vector3(-0.5, -0.6, -0.75).normalize(), scene);
  sun.parent = camera;
  sun.diffuse = sun.specular = colour(0xffdfb4);
  sun.intensity = 3.2;
  const air = new HemisphericLight("title air", Vector3.Up(), scene);
  Object.assign(air, { diffuse: colour(0xe6dcff), groundColor: colour(0xffc9a0), intensity: 0.75 });
  for (const one of [sun, air]) one.includedOnlyMeshes = signs.map(({ mesh }) => mesh);
  let time = LETTERS;
  const title = {
    shown: 0,
    update(dt) {
      time += dt;
      root.setEnabled(title.shown > 0.002);
      if (title.shown <= 0.002) return;
      const aspect = camera.getEngine().getAspectRatio(camera);
      const slim = aspect < 1;
      const tall = 2 * FAR * Math.tan(camera.fov / 2);
      root.scaling.setAll((tall * aspect * (slim ? 0.86 : Math.min(0.56, 1.15 / aspect))) / wide);
      root.position.set(0, ((slim ? 0.62 : 0.58) * tall) / 2, -FAR);
      signs.forEach(({ place, mesh }, i) => {
        mesh.visibility = title.shown;
        place.rotation.set(0.03 * sway(time * 0.5, i), 0.09 * sway(time * 0.4, i + 8), 0.012 * sway(time * 0.6, i + 16));
        place.position.y = 0.03 * sway(time * 0.5, i + 24);
      });
    },
  };
  return title;
}
