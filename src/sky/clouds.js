// Korbi's three clouds as something soft: for the flight above them and for the mist in the valley.
import { bake } from "../boss/pieces.js";
import { Color3, Material, PBRMaterial } from "../core/babylon.js";
import { colour } from "../core/numbers.js";
import { shade, uniform } from "../core/shade.js";
import { find } from "../core/space.js";

/** Soft at the edge and lit from where the sun stands. half: its measures from the middle, m. */
function dress(mesh, half, look, { toSun, white, inside, eye, thick, soft }) {
  const scene = mesh.getScene();
  mesh.material = Object.assign(new PBRMaterial(mesh.name, scene), {
    unlit: true, transparencyMode: Material.MATERIAL_ALPHABLEND, disableDepthWrite: true, fogEnabled: false, albedoColor: Color3.White(),
  });
  shade(mesh.material, "cloud", {
    uniforms: {
      cloudBright: uniform(colour(look.cloud.bright)), cloudDark: uniform(colour(look.cloud.dark)), cloudEdge: uniform(colour(look.cloud.edge)),
      cloudFar: uniform(colour(look.mist)), cloudSun: uniform(toSun), cloudEye: eye, cloudWhite: uniform(white), cloudInside: inside, cloudHalf: uniform(half), cloudThick: thick, cloudSoft: uniform(soft),
    },
    vertex: {
      pars: "varying vec3 cloudNormal; varying vec3 cloudRound; varying vec3 cloudAt;",
      end: "cloudNormal = mat3(finalWorld) * normal; cloudRound = mat3(finalWorld) * ((position - vec3(0.0, cloudHalf.y * 0.7, 0.0)) / cloudHalf); cloudAt = (finalWorld * vec4(position, 1.0)).xyz;",
    },
    fragment: {
      pars: "varying vec3 cloudNormal; varying vec3 cloudRound; varying vec3 cloudAt;",
      alpha: /* glsl */ `{
        vec3 n = normalize(cloudNormal);
        vec3 toEye = cloudEye - cloudAt;
        float away = length(toEye);
        toEye /= away;
        // Its lumps are seen in the light, its outline melts away
        float facing = clamp(0.55 * dot(n, toEye) + 0.6 * dot(normalize(cloudRound), toEye), 0.0, 1.0);
        float up = 0.5 + 0.5 * n.y;
        float lit = 0.5 + 0.5 * dot(n, cloudSun);
        vec3 c = mix(cloudDark, cloudBright, smoothstep(0.2, 0.95, up * 0.68 + lit * 0.36));
        float against = pow(max(dot(-toEye, cloudSun), 0.0), 3.0);
        c = mix(c, cloudEdge, (0.2 + 0.6 * against) * pow(lit, 1.6) * (0.45 + 0.55 * pow(1.0 - facing, 1.5)));
        float far = smoothstep(70.0, 460.0, away);
        c = mix(c, mix(cloudFar, cloudEdge * 1.05, 0.7 * pow(max(dot(-toEye, cloudSun), 0.0), 10.0)), far * 0.85);
        surfaceAlbedo = mix(c, cloudWhite, cloudInside);
        float soft = max(cloudSoft, smoothstep(110.0, 12.0, away)); // what is close has no edge at all
        alpha = smoothstep(0.1 + 0.26 * soft, 0.72 + 0.3 * soft, facing) * smoothstep(1.5, 13.0, away) * (1.0 - smoothstep(520.0, 740.0, away)) * cloudThick;
      }`,
    },
  });
}

/**
 * The flat one, the tower and the puff, not to be seen themselves: [{ mesh, half }]. look: a region, see regions.js. toSun: a direction.
 * white: the colour inside a cloud. inside: uniform, 1 when there is nothing but that. eye: uniform, the camera's place. thick: uniform, 0 to 1. soft: 0 has an outline, 1 has none.
 */
export function cloudKinds(scene, model, look, { toSun, white, inside, eye, thick = uniform(1), soft = 0 }) {
  return ["cloud-flat", "cloud-tower", "cloud-puff"].map((name) => {
    const mesh = bake(scene, { meshes: [find(model, name)] });
    mesh.name = name;
    const { minimum, maximum } = mesh.getBoundingInfo();
    const half = maximum.subtract(minimum).scaleInPlace(0.5);
    dress(mesh, half, look, { toSun, white, inside, eye, thick, soft });
    mesh.isVisible = false;
    return { mesh, half };
  });
}
