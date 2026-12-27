// The Dawnwing above an endless sea of clouds at sunrise. It flies while the world loads, and dives when the world is there.
// A small scene that needs nothing of the game: it runs in a worker of its own (worker.js), so that loading cannot make it stutter.
import { DIVES } from "./dives.js";
import "@babylonjs/loaders/glTF/2.0/Extensions/EXT_texture_webp.js";
import { bake } from "../boss/pieces.js";
import { createBackdrop } from "../core/backdrop.js";
import { Color3, DirectionalLight, Engine, HemisphericLight, ImageProcessingConfiguration, Material, Matrix, PBRMaterial, Quaternion, Scene, TargetCamera, Texture, Vector3 } from "../core/babylon.js";
import { createDawnwing, sway } from "../core/dawnwing.js";
import { loadModel } from "../core/models.js";
import { clamp, colour, lerp, near, rad, smoothstep } from "../core/numbers.js";
import { shade, uniform } from "../core/shade.js";
import { crowd, find, sibling } from "../core/space.js";
import { REGIONS } from "./regions.js";
import { createTitle } from "./title.js";

const SUN = rad(-14); // where it stands, to the right of the way ahead
const SUNRISE = Math.PI; // where the sun is in the painted picture
const DECK = -36; // m: how far below the bird the clouds lie
const SPEED = 12; // m/s

/** One of the three clouds, soft at the edge and lit from where the sun stands. half: its measures from the middle, m. */
function dress(mesh, half, look, { toSun, white, inside, eye }) {
  const scene = mesh.getScene();
  mesh.material = Object.assign(new PBRMaterial(mesh.name, scene), {
    unlit: true, transparencyMode: Material.MATERIAL_ALPHABLEND, disableDepthWrite: true, fogEnabled: false, albedoColor: Color3.White(),
  });
  shade(mesh.material, "cloud", {
    uniforms: {
      cloudBright: uniform(colour(look.cloud.bright)), cloudDark: uniform(colour(look.cloud.dark)), cloudEdge: uniform(colour(look.cloud.edge)),
      cloudFar: uniform(colour(look.mist)), cloudSun: uniform(toSun), cloudEye: eye, cloudWhite: uniform(white), cloudInside: inside, cloudHalf: uniform(half),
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
        alpha = smoothstep(0.1, 0.72, facing) * smoothstep(1.5, 13.0, away) * (1.0 - smoothstep(520.0, 740.0, away));
      }`,
    },
  });
}

/** canvas: may be an OffscreenCanvas. files: { bird, clouds, peaks, sunrise }, addresses, and letters where the name of the game is to be seen. region: see regions.js. */
export async function createFlight(canvas, { files, region = "dawn", seed = 0 }) {
  const look = REGIONS[region] ?? REGIONS.dawn;
  const engine = new Engine(canvas, true, { powerPreference: "high-performance", stencil: false, doNotHandleContextLost: true, audioEngine: false });
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  scene.skipPointerMovePicking = true;
  Object.assign(scene.imageProcessingConfiguration, { toneMappingEnabled: true, toneMappingType: ImageProcessingConfiguration.TONEMAPPING_KHR_PBR_NEUTRAL, exposure: 1.05 });
  const camera = new TargetCamera("eye", new Vector3(0, 1, -4), scene);
  Object.assign(camera, { minZ: 0.1, maxZ: 1200, updateUpVectorFromRotation: true });

  const toSun = new Vector3(Math.sin(SUN), 0.16, Math.cos(SUN)).normalize();
  // The light on the bird stands more to the side than the sun in the picture, or one would only see its shadow
  const sun = new DirectionalLight("sun", new Vector3(0.75, -0.62, -0.55).normalize(), scene);
  sun.diffuse = sun.specular = colour(look.sun);
  sun.intensity = look.power;
  const air = new HemisphericLight("air", Vector3.Up(), scene);
  Object.assign(air, { diffuse: colour(look.above), groundColor: colour(look.below), specular: Color3.Black(), intensity: look.sky / Math.PI });

  // Inside the cloud everything turns to one bright white
  const white = Color3.FromHexString(look.white).toLinearSpace();
  const inside = uniform(0);
  const deep = Color3.Lerp(colour(look.cloud.dark), colour(look.cloud.bright), 0.18);

  const picture = new Promise((resolve, reject) => {
    const texture = new Texture(files.sunrise, scene, { useSRGBBuffer: true, onLoad: () => resolve(texture), onError: (message) => reject(new Error(message)) });
    texture.gammaSpace = false;
  });
  const [model, clouded, rocks, letters, sunrise] = await Promise.all([...["bird", "clouds", "peaks", "letters"].map((name) => files[name] && loadModel(files[name], scene)), picture]);

  const ring = createBackdrop(scene, sunrise, { radius: 900, height: 942, bottom: -400 });
  ring.rotation.y = SUN + SUNRISE;
  shade(ring.material, "dawn", {
    uniforms: { ringSun: uniform(toSun), ringGlow: uniform(colour(look.glow, look.gleam)), ringMist: uniform(colour(look.mist)), ringTint: uniform(colour(look.tint)), ringDeep: uniform(deep), ringHaze: uniform(look.haze), ringWhite: uniform(white), ringInside: inside },
    vertex: { pars: "varying vec3 ringAt;", end: "ringAt = mat3(finalWorld) * position;" },
    fragment: {
      pars: "varying vec3 ringAt;",
      albedo: /* glsl */ `{
        vec3 d = normalize(ringAt + vec3(0.0, 20.0, 0.0));
        float low = 1.0 - smoothstep(-0.06, 0.2, d.y);
        float to = max(dot(d, ringSun), 0.0);
        surfaceAlbedo *= ringTint;
        surfaceAlbedo = mix(surfaceAlbedo, ringMist, ringHaze * low);
        surfaceAlbedo = mix(surfaceAlbedo, ringDeep, smoothstep(-0.16, -0.34, d.y)); // below there are only clouds
        surfaceAlbedo += ringGlow * (0.12 * pow(to, 6.0) + 0.3 * pow(to, 60.0));
        surfaceAlbedo = mix(surfaceAlbedo, ringWhite, ringInside);
      }`,
    },
  });

  model.addAllToScene();
  const bird = createDawnwing(model.rootNodes[0]);

  // The three clouds, each in layers from far to near: only what lies in one layer is sorted by itself
  const eye = uniform(new Vector3());
  const kinds = ["cloud-flat", "cloud-tower", "cloud-puff"].map((name) => {
    const mesh = bake(scene, { meshes: [find(clouded.rootNodes[0], name)] });
    mesh.name = name;
    const { minimum, maximum } = mesh.getBoundingInfo();
    const half = maximum.subtract(minimum).scaleInPlace(0.5);
    dress(mesh, half, look, { toSun, white, inside, eye });
    mesh.isVisible = false;
    return { mesh, half };
  });

  // ---- Where the clouds are: a near field and a far one, that come round again far behind what one can see
  const chance = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7 + seed) * 43758.5453; return x - Math.floor(x); };
  const clouds = [];
  /** wide, high: its measures, m. kind: 0 flat, 1 tower, 2 puff. */
  const add = (kind, wide, high, place) => {
    const n = clouds.length;
    const { x, y, z } = kinds[kind].half;
    clouds.push({ kind, sx: wide / (2 * x), sy: high / (2 * y), sz: (wide / (2 * z)) * [0.62, 0.9, 0.85][kind], turn: chance(n, 7) * 6.28, drift: chance(n, 8) - 0.5, ...place });
  };
  const field = (wide, long, cell, from, high, y = 0, big = 1) => {
    const [across, along] = [Math.round(wide / cell), Math.round(long / cell)];
    for (let i = 0; i < across * along; i++) {
      const n = clouds.length;
      const size = big * cell * lerp(1.15, 2.1, chance(n, 1) ** 1.6);
      const kind = chance(n, 9) < 0.45 ? 0 : chance(n, 9) < 0.62 ? 1 : 2;
      const tall = size * [0.4, 0.62, 0.55][kind] * lerp(0.8, 1.2, chance(n, 6));
      add(kind, size, tall, { x: ((i % across) + 0.5 + 0.8 * (chance(n, 2) - 0.5)) * cell - wide / 2, z: (Math.floor(i / across) + chance(n, 3)) * cell, long, from, y: DECK - 8 + y + high * (chance(n, 4) - 0.6) - 0.6 * tall });
    }
  };
  field(300, 260, 21, -40, 9);
  field(200, 200, 26, -30, 8, -13, 1.6); // a second layer, for whoever looks down
  field(1200, 500, 54, 200, 16);
  // Single towers beside the way
  for (let i = 0; i < 12; i++) {
    const n = clouds.length;
    const size = lerp(34, 74, chance(n, 1));
    add(1, size * 1.2, size, { x: (i % 2 ? 1 : -1) * lerp(62, 190, chance(n, 2)), z: (i + chance(n, 3)) * 56, long: 672, from: -20, y: DECK - 0.35 * size });
  }
  const LAYERS = [420, 250, 150, 85, 40, 0]; // m from the eye
  const layers = LAYERS.map((from, i) => ({
    from: from * from,
    drawn: kinds.map(({ mesh }) => {
      const one = crowd(sibling(mesh), clouds.length);
      one.mesh.alphaIndex = i;
      return one;
    }),
  }));

  rocks.addAllToScene();
  rocks.rootNodes[0].setEnabled(false);
  // Summits that reach through the clouds, and pass by
  scene.fogMode = Scene.FOGMODE_LINEAR;
  scene.fogColor = colour(look.mist).toGammaSpace();
  [scene.fogStart, scene.fogEnd] = [60, 1000];
  const PEAKS = [["peak-c", -330, 0, 180, 0.4], ["peak-a", 250, 170, 170, 2.8], ["peak-b", -190, 380, 160, 1.2], ["peak-d", 420, 520, 150, 4], ["peak-c", 210, 690, 150, 3.4], ["peak-a", -400, 820, 190, 5.4], ["peak-b", 330, 930, 170, 0.2]];
  const LONG = 1080; // m until they come round again
  const summits = PEAKS.map(([name, x, z, high, turn]) => {
    const mesh = bake(scene, { meshes: [find(rocks.rootNodes[0], name)] });
    mesh.scaling.setAll(high);
    mesh.rotation.y = turn;
    mesh.position.set(x, DECK - high * 0.55, 0);
    mesh.alwaysSelectAsActiveMesh = true;
    return { mesh, z };
  });

  const order = clouds.map((cloud) => ({ cloud, z: 0, d: 0 }));
  const [matrix, size, at, turned] = [new Matrix(), new Vector3(), new Vector3(), new Quaternion()];

  let time = 40 + (seed % 100); // s it has flown
  let way = seed % 500; // m it has flown
  let pace = SPEED;
  let dive = null; // { time, look, fold, white, deep, from }
  let depth = 0; // m it has gone down
  let sink = 0; // m/s
  const here = new Vector3();
  const [goal, aim, seen] = [new Vector3(), new Vector3(), new Vector3()];
  const tone = new Color3();
  let first = true;

  function fly(dt) {
    time += dt;
    const k = dive ? dive.time : 0;
    if (dive) dive.time += dt;
    const folded = dive ? smoothstep(k, dive.fold, dive.fold + 0.7) : 0;
    const free = dive ? 1 - smoothstep(k, 0, dive.fold) : 1;
    // Long glides, now and then a few strong strokes that carry it higher, and a small swoop
    const mood = sway(time * 0.42, 2 + seed);
    const climbing = smoothstep(mood, 0.12, 0.55);
    bird.effort = climbing * lerp(0.75, 1, 0.5 + 0.5 * sway(time * 0.9, 9)) * free;
    bird.fold = Math.max(folded, 0.28 * smoothstep(-mood, 0.5, 0.85) * free);
    const looking = dive ? smoothstep(k, dive.look, dive.look + 0.5) * (1 - folded) : 0;
    bird.gaze.pitch = 0.75 * looking;
    bird.gaze.yaw = 0.35 * looking;
    if (dive) {
      const fall = dive.white - dive.fold;
      const s = Math.max(0, k - dive.fold - 0.15);
      sink = (3 * dive.deep * s * s) / fall ** 3; // so that it has gone `deep` m when all is white
      depth += sink * dt;
    }
    pace += (SPEED + 1.5 * climbing + 7 * folded - pace) * near(1.5, dt);
    way += pace * dt;
    here.set(5.5 * sway(time * 0.27, 4 + seed), 2.4 * sway(time * 0.42 - 0.9, 2 + seed) + 0.5 * sway(time * 0.8, 6) - depth, way);
    bird.go(here, dt);
    bird.update(dt);
  }

  const [behind, calm] = [{ x: 0 }, { x: 0, y: 0 }];
  function film(dt) {
    // It swings slowly round behind the bird: from high above its back to beside a wing, close and far
    const k = dive ? smoothstep(dive.time, 0, dive.fold + 0.4) : 0;
    const tall = engine.getAspectRatio(camera) < 1;
    camera.fov = rad(tall ? 56 : 42) + 0.16 * (dive ? smoothstep(dive.time, dive.fold, dive.white) : 0);
    const round = lerp(0.42 * sway(time * 0.19, 12), 0.06, k);
    const dist = lerp(2.9 + 0.75 * sway(time * 0.23, 15), 2.7, k) * (tall ? 1.05 : 1);
    const down = dive ? smoothstep(dive.time, dive.fold, dive.fold + 1.3) : 0;
    const high = lerp(0.95 + 0.38 * sway(time * 0.17, 18), lerp(1.5, 2.3, down), k);
    behind.x = Math.sin(round) * dist;
    // It lags behind as something with weight does; in the dive it falls with the bird
    const lag = first ? 1 : near(4, dt);
    calm.x += (here.x - calm.x) * lag;
    calm.y += (here.y + depth - calm.y) * (first ? 1 : near(6, dt));
    camera.position.set(calm.x * 0.94 + behind.x, calm.y - depth + high + Math.min(sink * 0.022, 0.9), way - Math.cos(round) * lerp(dist, 1.5, down) - 0.04 * (pace - SPEED));
    aim.set(here.x - behind.x * lerp(0.8, 0.5, k), here.y + lerp(0.12, -0.3, k), way + lerp(4.2, 0.5, down));
    seen.x += (aim.x - seen.x) * (first ? 1 : near(5, dt));
    seen.y += (aim.y + depth - seen.y) * (first ? 1 : near(7, dt));
    camera.setTarget(goal.set(seen.x, seen.y - depth, aim.z));
    first = false;
  }

  function sky() {
    inside.value = dive ? smoothstep(dive.time, dive.white - 0.8, dive.white) : 0;
    Color3.LerpToRef(deep, white, inside.value, tone);
    scene.clearColor.copyFrom(tone.toGammaSpace().toColor4(1));
    const { x, y, z } = camera.position;
    eye.value.copyFrom(camera.position);
    ring.position.set(x, clamp(y * 0.9, -20, 5), z);
    const round = (at, from, long) => way + from + ((((at - way - from) % long) + long) % long);
    for (const { mesh, z: at } of summits) mesh.position.z = round(at, -140, LONG);
    for (const one of order) {
      const { cloud } = one;
      one.z = round(cloud.z, cloud.from, cloud.long);
      one.d = (cloud.x - x) ** 2 + (cloud.y - y) ** 2 + (one.z - z) ** 2;
    }
    order.sort((a, b) => b.d - a.d);
    let layer = 0;
    for (const { cloud, z: far, d } of order) {
      while (d < layers[layer].from) layer++;
      const breath = 1 + 0.05 * Math.sin(time * 0.3 + cloud.turn * 5);
      Quaternion.RotationYawPitchRollToRef(cloud.turn + time * 0.02 * cloud.drift, 0, 0, turned);
      Matrix.ComposeToRef(size.set(cloud.sx * breath, cloud.sy, cloud.sz * breath), turned, at.set(cloud.x + time * 0.4 * cloud.drift, cloud.y, far), matrix);
      layers[layer].drawn[cloud.kind].put(matrix);
    }
    for (const { drawn } of layers) for (const one of drawn) one.flush();
  }

  const title = letters && createTitle(camera, letters.rootNodes[0]);
  if (title) title.shown = 1;
  let named = true;

  const flight = {
    engine, scene, bird, camera, white: look.white,
    resize(width, height) {
      engine.setSize(width, height);
    },
    /** The name goes: somebody has chosen. */
    unname: () => (named = false),
    /** It has seen where it wants to go. */
    dive(kind) {
      dive ??= { ...DIVES[kind], time: 0 };
    },
    step(dt) {
      fly(dt);
      film(dt);
      sky();
      if (title) {
        title.shown = clamp(title.shown + (named ? dt : -dt) / 0.8, 0, 1);
        title.update(dt);
      }
    },
    draw: () => scene.render(),
    dispose: () => engine.dispose(),
  };
  flight.step(0);
  for (let i = 0; i < 30; i++) flight.step(1 / 30); // so that nothing swings into place in the first picture
  await scene.whenReadyAsync();
  return flight;
}
