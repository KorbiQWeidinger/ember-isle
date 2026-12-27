// Clouds out of Korbi's painted sunrise: single ones cut out of the picture, on plain surfaces that turn to whoever looks.
// They come up out of the haze far away and melt before one is in them, so none of them ever appears or vanishes.
import { Color3, CreatePlane, Material, Matrix, PBRMaterial, Vector3 } from "../core/babylon.js";
import { colour } from "../core/numbers.js";
import { shade, uniform } from "../core/shade.js";
import { crowd } from "../core/space.js";

const [ACROSS, DOWN] = [4, 2]; // clouds in the picture
export const CLOUDS = ACROSS * DOWN;
const HIGH = 0.68; // of one, by its width

/**
 * picture: clouds.webp. look: a region, see regions.js. most: how many. inside, thick: uniforms, 1 when there is nothing but white; how thick they are.
 * near: from where to where one melts before the eye, m. far: from where to where it comes out of the haze, m.
 * Returns { mesh, put({ x, y, z, wide, kind, turned, thick }), draw(camera) }: draw sorts whatever was put, from far to near.
 */
export function createClouds(scene, picture, look, most, { white, inside = uniform(0), thick = uniform(1), near = [14, 70], far = [380, 620] }) {
  const sheet = CreatePlane("clouds", { size: 1 }, scene);
  sheet.material = Object.assign(new PBRMaterial("clouds", scene), {
    unlit: true, transparencyMode: Material.MATERIAL_ALPHABLEND, disableDepthWrite: true, fogEnabled: false, backFaceCulling: false, albedoColor: Color3.White(),
  });
  const { tint = 0xffffff, grey = 0 } = look.cloud;
  shade(sheet.material, "clouds", {
    uniforms: {
      cloudTint: uniform(colour(tint)), cloudGrey: uniform(grey), cloudMist: uniform(colour(look.mist)), cloudWhite: uniform(white), cloudInside: inside, cloudThick: thick,
      cloudNear: uniform({ x: near[0], y: near[1] }, "vec2"), cloudFar: uniform({ x: far[0], y: far[1] }, "vec2"),
    },
    pictures: { cloudPicture: { value: picture } },
    vertex: {
      pars: "varying vec4 cloudAt;",
      // What stands where the depth of a flat thing would be: which cloud, turned over or not, how thick
      end: /* glsl */ `{
        vec3 which = finalWorld[2].xyz;
        vec2 at = vec2(position.x * which.y + 0.5, position.y + 0.5);
        cloudAt = vec4((vec2(mod(which.x, ${ACROSS}.0), ${DOWN - 1}.0 - floor(which.x / ${ACROSS}.0)) + at) / vec2(${ACROSS}.0, ${DOWN}.0), which.z, gl_Position.w);
      }`,
    },
    fragment: {
      pars: "varying vec4 cloudAt; uniform sampler2D cloudPicture;",
      alpha: /* glsl */ `{
        vec4 painted = texture2D(cloudPicture, cloudAt.xy);
        float away = cloudAt.w;
        vec3 c = mix(painted.rgb, vec3(dot(painted.rgb, vec3(0.3, 0.55, 0.15))), cloudGrey) * cloudTint;
        c = mix(c, cloudMist, 0.6 * smoothstep(cloudFar.x * 0.2, cloudFar.y, away));
        surfaceAlbedo = mix(c, cloudWhite, cloudInside);
        alpha = painted.a * cloudAt.z * cloudThick * smoothstep(cloudNear.x, cloudNear.y, away) * (1.0 - smoothstep(cloudFar.x, cloudFar.y, away));
      }`,
    },
  });
  const drawn = crowd(sheet, most);
  const all = Array.from({ length: most }, () => ({ at: new Vector3(), d: 0 }));
  let n = 0;
  const [ahead, right, up] = [new Vector3(), new Vector3(), new Vector3()];
  const matrix = new Matrix();
  return {
    mesh: sheet,
    put(cloud) {
      if (n === most) return;
      const one = all[n++];
      one.at.set(cloud.x, cloud.y, cloud.z);
      one.cloud = cloud;
    },
    draw(camera) {
      camera.getForwardRay().direction.normalizeToRef(ahead);
      // Upright however the camera leans, and lying before whoever looks straight down
      right.set(-ahead.z, 0, ahead.x).normalize();
      Vector3.CrossToRef(right, ahead, up);
      for (let i = 0; i < most; i++) all[i].d = i < n ? Vector3.Dot(all[i].at.subtract(camera.position), ahead) : -Infinity;
      all.sort((a, b) => b.d - a.d);
      for (const { at, cloud, d } of all) {
        if (d < near[0]) break;
        if (d > far[1]) continue;
        const { wide, kind, turned = 1, thick: much = 1 } = cloud;
        const high = wide * HIGH;
        matrix.setRowFromFloats(0, right.x * wide, right.y * wide, right.z * wide, 0);
        matrix.setRowFromFloats(1, up.x * high, up.y * high, up.z * high, 0);
        matrix.setRowFromFloats(2, kind, turned, much, 0);
        matrix.setRowFromFloats(3, at.x, at.y, at.z, 1);
        drawn.put(matrix);
      }
      drawn.flush();
      n = 0;
    },
  };
}
