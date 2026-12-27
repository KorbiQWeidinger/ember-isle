// The name of the game, in Korbi's six letters of stone. It hangs before the camera: over the flight on the start screen, and over the
// valley when the opening first shows it.
import { bake } from "../boss/pieces.js";
import { DirectionalLight, HemisphericLight, Material, Vector3 } from "../core/babylon.js";
import { sway } from "../core/dawnwing.js";
import { colour } from "../core/numbers.js";
import { find, holder } from "../core/space.js";

const FAR = 10; // m before the camera
const GAP = 0.44; // between two letters, by their height

/** letters: the model. Returns { shown, update(dt) }; shown: 0 to 1. */
export function createTitle(camera, letters) {
  const scene = camera.getScene();
  const root = holder("title", scene);
  root.parent = camera;
  let wide = -GAP;
  const signs = Array.from({ length: 6 }, (_, i) => {
    const mesh = bake(scene, { meshes: [find(letters, `letter-${i}`)] });
    const { minimum, maximum } = mesh.getBoundingInfo();
    const half = (maximum.x - minimum.x) / 2;
    const place = holder("letter", scene, mesh);
    place.parent = root;
    place.position.x = wide + GAP + half;
    mesh.position.y = -0.5;
    wide = place.position.x + half;
    mesh.renderingGroupId = 1; // before everything else
    mesh.alwaysSelectAsActiveMesh = true;
    return { place, mesh };
  });
  for (const { place } of signs) place.position.x -= wide / 2;
  const { material } = signs[0].mesh;
  Object.assign(material, { fogEnabled: false, forceDepthWrite: true, transparencyMode: Material.MATERIAL_ALPHABLEND });
  // It has a light of its own, wherever the camera looks
  const sun = new DirectionalLight("title sun", new Vector3(-0.5, -0.6, -0.75).normalize(), scene);
  sun.parent = root;
  sun.diffuse = sun.specular = colour(0xffdfb4);
  const air = new HemisphericLight("title air", Vector3.Up(), scene);
  air.diffuse = colour(0xe6dcff);
  air.groundColor = colour(0xffc9a0);
  sun.includedOnlyMeshes = air.includedOnlyMeshes = signs.map(({ mesh }) => mesh);
  [sun.intensity, air.intensity] = [3.2, 0.75];

  let time = 0;
  const title = {
    shown: 0,
    update(dt) {
      time += dt;
      const { shown } = title;
      root.setEnabled(shown > 0.002);
      if (shown <= 0.002) return;
      const aspect = camera.getEngine().getAspectRatio(camera);
      const high = 2 * FAR * Math.tan(camera.fov / 2);
      const slim = aspect < 1;
      const size = (high * aspect * (slim ? 0.86 : Math.min(0.56, 1.15 / aspect))) / wide;
      root.scaling.setAll(size);
      root.position.set(0, high * (slim ? 0.31 : 0.29), -FAR);
      signs.forEach(({ place, mesh }, i) => {
        mesh.visibility = shown;
        place.rotation.set(0.03 * sway(time * 0.5, i), 0.09 * sway(time * 0.4, i + 8), 0.012 * sway(time * 0.6, i + 16));
        place.position.y = 0.03 * sway(time * 0.5, i + 24);
      });
    },
  };
  return title;
}
