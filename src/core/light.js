// The light that goes with her: sun or moon with its shadow, a rim of light from behind, the sky's glow, and the haze.
import { Color3, CubeTexture, DirectionalLight, HemisphericLight, Scene, ShadowGenerator, Vector3 } from "./babylon.js";
import { createStillShadows } from "./still.js";

/** half: m around her in which people have shadows. far: m the sun reaches. soft: against stripes on slopes. place: { middle, half } of all that stands still. */
export function createLight(scene, { half, far, soft, place }) {
  const still = createStillShadows(scene, place);
  scene.environmentTexture = CubeTexture.CreateFromPrefilteredData(`${import.meta.env.BASE_URL}light/room.env`, scene);
  scene.fogMode = Scene.FOGMODE_LINEAR;
  const sun = new DirectionalLight("sun", Vector3.Down(), scene);
  const rim = new DirectionalLight("rim", Vector3.Down(), scene);
  const heaven = new HemisphericLight("heaven", Vector3.Up(), scene);
  sun.specular = sun.diffuse; // one colour for both
  rim.specular = rim.diffuse;
  heaven.specular = Color3.Black();
  Object.assign(sun, { autoUpdateExtends: false, autoCalcShadowZBounds: false, orthoLeft: -half, orthoRight: half, orthoTop: half, orthoBottom: -half, shadowMinZ: 1, shadowMaxZ: far });
  const shadow = new ShadowGenerator(2048, sun);
  shadow.usePercentageCloserFiltering = true;
  shadow.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
  shadow.bias = 0.0008;
  shadow.normalBias = soft;
  shadow.enableSoftTransparentShadow = false;
  // What is far from her throws no shadow she could see
  const [near, middle, aside] = [[], new Vector3(), new Vector3()];
  shadow.getShadowMap().getCustomRenderList = (_, list) => {
    near.length = 0;
    for (const mesh of list) {
      const { centerWorld, radiusWorld } = mesh.getBoundingInfo().boundingSphere;
      if (!mesh.alwaysSelectAsActiveMesh) {
        centerWorld.subtractToRef(middle, aside);
        const ahead = Vector3.Dot(aside, sun.direction);
        if (aside.lengthSquared() - ahead * ahead > (radiusWorld + half * Math.SQRT2) ** 2) continue;
      }
      near.push(mesh);
    }
    return near;
  };
  return {
    sun, rim, heaven, shadow, still,
    /** From now on these meshes throw and catch shadows. stands: they never move, so that their shadows are drawn only once. */
    shade(meshes, { throws = true, catches = true, stands = false } = {}) {
      for (const mesh of meshes) {
        if (throws) (stands ? still.add(mesh) : shadow.addShadowCaster(mesh, false));
        mesh.receiveShadows = catches;
      }
    },
    /** How strong the sky's light is: from above and below, and as it shines back from things. */
    sky(strong, shine) {
      heaven.intensity = strong / Math.PI; // Babylon does not share this one out over all directions
      scene.environmentIntensity = shine;
    },
    /** From where to where the haze thickens, m. Babylon takes it to the power of 2.2, so it is spread over a longer way. */
    haze(near, far) {
      [scene.fogStart, scene.fogEnd] = [near, near + (far - near) * 2.1];
    },
    /** her: where it goes. from: where the sun stands, seen from her. */
    follow({ x, y, z }, from) {
      middle.set(x, y, z);
      sun.position.set(x + from[0], y + from[1], z + from[2]);
      still.turn(from);
      sun.direction.set(-from[0], -from[1], -from[2]).normalize();
      rim.direction.set(-7, -7, 10).normalize();
    },
  };
}
