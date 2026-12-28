// The Dawnwing above an endless sea of clouds at sunrise. It flies while the world loads, and dives when the world is there.
// One after the other, as it comes from the server: the clouds, the bird flies in, the clouds part before the sky and the mountains.
// On the start screen hills with the name of the game (hills.js) stand where elsewhere the mountains are, and its clouds go last.
// A small scene that needs nothing of the game: it runs in a worker of its own (worker.js), so that loading cannot make it stutter.
import { DIVES, FALL, TALL } from "./dives.js";
import { bake } from "../boss/pieces.js";
import { createStock } from "../boss/stock.js";
import { createBackdrop } from "../core/backdrop.js";
import { Color3, DirectionalLight, Engine, HemisphericLight, ImageProcessingConfiguration, Scene, TargetCamera, Vector3 } from "../core/babylon.js";
import { createDawnwing, sway } from "../core/dawnwing.js";
import { loadModel } from "../core/models.js";
import { clamp, colour, lerp, near, rad, smoothstep } from "../core/numbers.js";
import { shade, uniform } from "../core/shade.js";
import { find } from "../core/space.js";
import { REGIONS } from "./regions.js";
import { CLOUDS, createClouds } from "./clouds.js";
import { AROUND, createHills } from "./hills.js";

const ASIDE = rad(-14); // where the sun stands, to the right of the way ahead; behind the name it stands straight ahead
const SUNRISE = Math.PI; // where the sun is in the painted picture
const DECK = -36; // m: how far below the bird the clouds lie
const RAISED = 24; // m, so that the sun in the painted picture stands between the letters
const SPEED = 12; // m/s
const EXPOSURE = 1.05;
const GUSTS = 150; // m
/** s that pass between the clouds and the bird, from there until they part, and from there until the name comes out of its own, if all of it is loaded by then. */
const AFTER = { bird: 0.3, land: 2.2, name: 2.4 };
const READ = 1.6; // s from there until one can read it
const PARTING = 4.5; // s the clouds take to give way to the mountains
const SLOW = 0.08; // how fast the mountains come closer, by how fast the clouds do: they are large and far away
const COMING = 3; // s the bird takes
const FROM = new Vector3(-8, 0.6, -10); // m from its place: behind the camera, to its left

/** What the picture makes of a colour: the background is not drawn, so it has to be told. Khronos' neutral tone mapping. */
function toned({ r, g, b }) {
  const low = Math.min(r, g, b);
  const less = low < 0.08 ? low - 6.25 * low * low : 0.04;
  const c = [r - less, g - less, b - less];
  const peak = Math.max(...c);
  if (peak < 0.76) return new Color3(...c);
  const now = 1 - 0.0576 / (peak - 0.52);
  const pale = 1 - 1 / (0.15 * (peak - now) + 1);
  return new Color3(...c.map((v) => lerp((v * now) / peak, now, pale)));
}

/**
 * canvas: may be an OffscreenCanvas. files: { bird, clouds, sunrise } and peaks, or for the start screen letters, rocks and plants: addresses. region: see regions.js. phone: see phone.js.
 * tell(what): "full" when all of it is loaded, "flown" when the bird is where it belongs and the name can be read. The promise is kept as soon as there are clouds.
 */
export async function createFlight(canvas, { files, region = "dawn", seed = 0, phone, tell = () => {} }) {
  const look = REGIONS[region] ?? REGIONS.dawn;
  const titled = Boolean(files.letters);
  const SUN = titled ? 0 : ASIDE;
  const engine = new Engine(canvas, true, { powerPreference: "high-performance", stencil: false, doNotHandleContextLost: true, loseContextOnDispose: true, audioEngine: false });
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  scene.skipPointerMovePicking = true;
  Object.assign(scene.imageProcessingConfiguration, { toneMappingEnabled: true, toneMappingType: ImageProcessingConfiguration.TONEMAPPING_KHR_PBR_NEUTRAL, exposure: EXPOSURE });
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

  // These two are what one waits for first: as small files, on a phone too
  const stock = createStock(scene, { phone });
  const [sunrise, puffs] = await Promise.all(["sunrise", "clouds"].map((name) => stock.picture(files[name], { turned: true, plain: true })));
  await stock.want([]);

  // Behind the name one sees more of the picture, up to where it is violet
  const around = titled ? 3 : 2;
  const size = 1884 / around;
  const ring = createBackdrop(scene, sunrise, { radius: 900, height: size, bottom: -0.425 * size, around });
  ring.rotation.y = SUN + (titled ? SUNRISE + Math.PI / 6 : SUNRISE);
  shade(ring.material, "dawn", {
    uniforms: { ringSun: uniform(toSun), ringGlow: uniform(colour(look.glow, look.gleam)), ringMist: uniform(colour(look.mist)), ringTint: uniform(colour(look.tint)), ringDeep: uniform(deep), ringHaze: uniform(look.haze), ringLow: uniform(-0.52 / around), ringWhite: uniform(white), ringInside: inside },
    vertex: { pars: "varying vec3 ringAt;", end: "ringAt = mat3(finalWorld) * position;" },
    fragment: {
      pars: "varying vec3 ringAt;",
      albedo: /* glsl */ `{
        vec3 d = normalize(ringAt + vec3(0.0, 20.0, 0.0));
        float low = 1.0 - smoothstep(-0.06, 0.2, d.y);
        float to = max(dot(d, ringSun), 0.0);
        surfaceAlbedo *= ringTint;
        surfaceAlbedo = mix(surfaceAlbedo, ringMist, ringHaze * low);
        surfaceAlbedo = mix(surfaceAlbedo, ringDeep, smoothstep(ringLow, ringLow * 1.6, d.y)); // below there are only clouds
        surfaceAlbedo += ringGlow * (0.12 * pow(to, 6.0) + 0.3 * pow(to, 60.0));
        surfaceAlbedo = mix(surfaceAlbedo, ringWhite, ringInside);
      }`,
    },
  });

  let bird = null;

  // ---- Where the clouds are: a near field and a far one, that come round again far behind what one can see
  const chance = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7 + seed) * 43758.5453; return x - Math.floor(x); };
  const clouds = [];
  /** across, long: m, how far the field reaches. cell: m between two. wide: m, the smallest and the largest. */
  const field = (across, long, cell, wide) => {
    const [columns, rows] = [Math.round(across / cell), Math.round(long / cell)];
    for (let i = 0; i < columns * rows; i++) {
      const n = clouds.length;
      const size = lerp(...wide, chance(n, 1) ** 1.6);
      clouds.push({
        kind: Math.floor(chance(n, 5) * CLOUDS), turned: chance(n, 6) < 0.5 ? -1 : 1, wide: size, drift: chance(n, 8) - 0.5, long,
        x: ((i % columns) + 0.5 + 0.9 * (chance(n, 2) - 0.5)) * cell - across / 2, y: DECK - 0.26 * size + 7 * (chance(n, 4) - 0.5), way: (Math.floor(i / columns) + chance(n, 3)) * cell, z: 0,
      });
    }
  };
  field(520, 330, 34, [44, 104]);
  field(1100, 640, 62, [90, 210]);
  // And what flies past while it falls through the white
  const gusts = Array.from({ length: 30 }, (_, i) => {
    const [a, r] = [chance(i, 41) * 6.28, lerp(14, 60, chance(i, 42))];
    return { kind: i % CLOUDS, turned: i % 2 ? 1 : -1, wide: lerp(36, 80, chance(i, 43)), side: Math.sin(a) * r, ahead: 6 + Math.cos(a) * r, from: chance(i, 44) * GUSTS, x: 0, y: 0, z: 0, thick: 0 };
  });
  // And the bank one is in at first. The mountains stand behind it before it opens
  const spread = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); }; // always the same, and without a gap
  const bank = Array.from({ length: 46 }, (_, i) => {
    const row = i % 3;
    return { kind: Math.floor(spread(i, 51) * CLOUDS), turned: i % 2 ? 1 : -1, wide: lerp(70, 120, spread(i, 52)) * (1 + 0.3 * row), side: ((((i * 7) % 46) + spread(i, 53)) / 46 - 0.5) * 2, up: lerp(-0.3, 0.62, spread(i, 54)), far: 78 + 34 * row + 18 * spread(i, 55), x: 0, y: 0, z: 0, thick: 1 };
  });
  const murk = uniform(0);
  const sea = createClouds(scene, puffs, look, clouds.length + gusts.length + bank.length + (titled ? AROUND : 0), { white, inside: murk });

  scene.fogMode = Scene.FOGMODE_LINEAR;
  scene.fogColor = Color3.Lerp(colour(look.mist), deep, 0.4).toGammaSpace();
  [scene.fogStart, scene.fogEnd] = [260, 2500];
  // Summits that reach through the clouds, and pass by
  let summits = [];
  const PEAKS = [["peak-b", -330, 400, 215, 0.4], ["peak-c", 420, 470, 225, 1.2], ["peak-a", 330, 700, 220, 5.94], ["peak-d", -420, 640, 240, 4], ["peak-a", -300, 900, 190, 3.74], ["peak-c", -640, 860, 260, 5.4], ["peak-d", 560, 880, 260, 0.2]];
  const LONG = 1080; // m until they come round again
  function raise(rocks) {
    rocks.addAllToScene();
    rocks.rootNodes[0].setEnabled(false);
    summits = PEAKS.map(([name, x, z, tall, turn]) => {
      const high = tall * 1.25; // the lower half of it is never seen
      const mesh = bake(scene, { meshes: [find(rocks.rootNodes[0], name)] });
      mesh.scaling.setAll(high);
      mesh.rotation.y = turn;
      mesh.position.x = x;
      mesh.alwaysSelectAsActiveMesh = true;
      return { mesh, high, z };
    });
    // Light from the side, or one would not see their rock: only for them
    const flank = new DirectionalLight("flank", new Vector3(-0.8, -0.42, 0.42).normalize(), scene);
    flank.diffuse = colour(look.sun);
    flank.specular = Color3.Black();
    flank.intensity = look.power * 0.95;
    const cool = new HemisphericLight("cool", Vector3.Up(), scene); // and shade, in which the rock keeps its own colour
    Object.assign(cool, { diffuse: air.diffuse, groundColor: colour(look.cloud.dark), specular: Color3.Black(), intensity: air.intensity * 0.72 });
    flank.includedOnlyMeshes = cool.includedOnlyMeshes = sun.excludedMeshes = air.excludedMeshes = summits.map(({ mesh }) => mesh);
  }

  let time = 40 + (seed % 100); // s it has flown
  let way = seed % 500; // m it has flown
  let pace = SPEED;
  let dive = null; // { time, fold, white, deep }
  let depth = 0; // m it has gone down
  let sink = 0; // m/s
  let steady = 1; // how much it swings from side to side
  const here = new Vector3(); // where the bird belongs
  const there = new Vector3(); // and where it is, while it comes
  const [goal, aim, seen] = [new Vector3(), new Vector3(), new Vector3()];
  const tone = new Color3();
  let first = true;

  // ---- Who has come already
  const loaded = { land: false, bird: false, name: false };
  const since = { clouds: 0, land: null, bird: null, name: null }; // s each has been there
  let hills = null;
  let told = false;
  function appear(dt) {
    for (const [one, before] of [["name", "land"], ["land", "bird"], ["bird", "clouds"], ["clouds"]]) {
      if (since[one] !== null) since[one] += dt;
      else if (loaded[one] && since[before] >= AFTER[one]) since[one] = 0;
    }
    if (told || !(titled ? since.name >= READ : since.bird >= COMING)) return;
    told = true;
    tell("flown");
  }

  function fly(dt) {
    time += dt;
    const k = dive ? dive.time : 0;
    if (dive) dive.time += dt;
    const folded = dive ? smoothstep(k, dive.fold, dive.fold + 0.7) : 0;
    const fallen = dive ? smoothstep(k, dive.fold, dive.fold + 1.4) : 0;
    const free = dive ? 1 - smoothstep(k, 0, dive.fold) : 1;
    // Long glides, now and then a few strong strokes that carry it higher, and a small swoop
    const mood = sway(time * 0.42, 2 + seed);
    const climbing = smoothstep(mood, 0.12, 0.55);
    const effort = climbing * lerp(0.75, 1, 0.5 + 0.5 * sway(time * 0.9, 9)) * free;
    const fold = Math.max(folded, 0.28 * smoothstep(-mood, 0.5, 0.85) * free);
    if (dive) {
      const fall = dive.white - dive.fold;
      const s = clamp(k - dive.fold, 0, fall);
      sink = (2 * dive.deep * s) / fall ** 2; // so that it has gone `deep` m when all is white
      depth += sink * dt;
    }
    pace += (SPEED + 1.5 * climbing + 7 * folded - pace) * near(1.5, dt);
    way += pace * dt;
    if (dive) steady = 1 - smoothstep(k, 0, dive.white * 0.8);
    here.set(5.5 * sway(time * 0.27, 4 + seed) * steady, (2.4 * sway(time * 0.42 - 0.9, 2 + seed) + 0.5 * sway(time * 0.8, 6)) * steady - depth, way);
    if (since.bird === null) return;
    const far = 1 - smoothstep(since.bird, 0, COMING);
    Object.assign(bird, { fall: fallen, fold, effort: Math.max(effort, 0.8 * smoothstep(far, 0, 0.3)) });
    bird.go(there.copyFrom(FROM).scaleInPlace(far).addInPlace(here), dt);
    bird.update(dt);
  }

  let lens = 0; // how high it sees when nobody dives, rad
  // Before the name it is nearer to the bird and swings less
  const swing = titled ? { round: 0.16, dist: [1.9, 0.15], high: [0.62, 0.1] } : { round: 0.42, dist: [2.9, 0.75], high: [0.95, 0.38] };
  const [behind, calm] = [{ x: 0 }, { x: 0, y: 0 }];
  function film(dt) {
    // It swings slowly round behind the bird: from high above its back to beside a wing, close and far
    const k = dive ? smoothstep(dive.time, 0, dive.fold + 0.4) : 0;
    const tall = engine.getAspectRatio(camera) < 1;
    lens = rad(tall ? 56 : 42);
    camera.fov = lens + 0.16 * (dive ? smoothstep(dive.time, dive.fold, dive.white) : 0);
    const round = lerp(swing.round * sway(time * 0.19, 12), 0.06, k);
    const dist = lerp(swing.dist[0] + swing.dist[1] * sway(time * 0.23, 15), 2.7, k) * (tall ? (titled ? 1.35 : 1.05) : 1);
    const down = dive ? smoothstep(dive.time, dive.fold, dive.fold + 1.3) : 0;
    const high = lerp(swing.high[0] + (titled && tall ? 0.35 : 0) + swing.high[1] * sway(time * 0.17, 18), lerp(1.5, 2.3, down), k);
    behind.x = Math.sin(round) * dist;
    // It lags behind as something with weight does; in the dive it falls with the bird
    const tight = tall || titled ? 3 : 1; // on a slim screen the bird would soon be out of the picture, and on the start screen before the words
    const lag = first ? 1 : near(4 * tight, dt);
    calm.x += (here.x - calm.x) * lag;
    calm.y += (here.y + depth - calm.y) * (first ? 1 : near(titled ? 12 : 6, dt));
    camera.position.set(calm.x * (tall || titled ? 0.99 : 0.94) + behind.x, calm.y - depth + high + Math.min(sink * 0.022, 0.9), way - Math.cos(round) * lerp(dist, 1.5, down) - 0.04 * (pace - SPEED));
    aim.set(here.x - behind.x * lerp(tall ? 1.5 : 0.8, 0.5, k), here.y + lerp(titled ? (tall ? -0.5 : -0.3) : 0.12, -0.3, k), way + lerp(4.2, 0.5, down));
    seen.x += (aim.x - seen.x) * (first ? 1 : near(5 * tight, dt));
    seen.y += (aim.y + depth - seen.y) * (first ? 1 : near(titled ? 12 : 7, dt));
    camera.setTarget(goal.set(seen.x, seen.y - depth, aim.z));
    // At last it is seen as the world will see it
    const close = dive ? smoothstep(dive.time, dive.fold, dive.white - 0.4) : 0;
    if (close) {
      camera.fov = lerp(camera.fov, rad(FALL.fov * (tall ? TALL : 1)), close);
      Vector3.LerpToRef(camera.position, goal.set(...FALL.from).addInPlace(here), close, camera.position);
      Vector3.LerpToRef(aim.set(seen.x, seen.y - depth, aim.z), goal.set(...FALL.at).addInPlace(here), close, goal);
      camera.setTarget(goal);
    }
    first = false;
  }

  function sky() {
    inside.value = dive ? smoothstep(dive.time, dive.white - 1.1, dive.white) : 0;
    murk.value = 0.72 * inside.value;
    if (dive) [scene.fogStart, scene.fogEnd] = [lerp(160, 5, 1 - steady), lerp(1900, 60, 1 - steady)]; // the cloud closes in
    Color3.LerpToRef(deep, white, inside.value, tone);
    scene.clearColor.copyFrom(toned(tone.scale(EXPOSURE)).toGammaSpace().toColor4(1));
    const { x, y, z } = camera.position;
    ring.position.set(x, clamp(y * 0.9, -20, 5) + (titled ? RAISED : 0), z);
    const round = (at, from, long) => way + from + ((((at - way - from) % long) + long) % long);
    for (const { mesh, high, z: at } of summits) {
      const ahead = ((((at - way * SLOW + 140) % LONG) + LONG) % LONG) - 140;
      mesh.position.z = way + ahead;
      // Those that come round again stand deep in the clouds, far ahead
      mesh.position.y = DECK - high * lerp(0.54, 1.05, smoothstep(ahead, 620, LONG - 150));
    }
    const open = since.land ?? 0;
    if (open < PARTING) for (const puff of bank) {
      const k = smoothstep(open, 0, PARTING);
      const wide = puff.side * puff.far * (1.05 + 3.6 * k * k);
      Object.assign(puff, { x: x + wide + 26 * k * Math.sign(puff.side), y: y + puff.up * puff.far - 60 * k * k, z: z + puff.far - 30 * k, thick: 1 - smoothstep(k, 0.72, 1) });
      sea.put(puff);
    }
    hills?.clouds(sea.put);
    for (const cloud of clouds) {
      cloud.z = round(cloud.way, 0, cloud.long);
      if (hills) cloud.thick = smoothstep(Math.abs(cloud.z - way - hills.ahead), 20, 70); // none of them flies through the hills
      sea.put(cloud);
      cloud.x += 0.0004 * cloud.drift * cloud.wide;
    }
    if (inside.value) for (const gust of gusts) {
      const up = (gust.from + depth * 1.3) % GUSTS;
      Object.assign(gust, { x: here.x + gust.side, y: here.y - GUSTS + 30 + up, z: here.z + gust.ahead, thick: 0.8 * inside.value * smoothstep(up, 0, 30) });
      sea.put(gust);
    }
    sea.draw(camera);
  }

  const flight = {
    engine, scene, camera, white: look.white,
    resize(width, height) {
      engine.setSize(width, height);
    },
    /** It has seen where it wants to go. */
    dive(kind) {
      dive ??= { ...DIVES[kind], time: 0 };
    },
    step(dt) {
      appear(dt);
      fly(dt);
      film(dt);
      hills?.update(dt, { camera, lens }, way, since.name);
      sky();
    },
    draw: () => scene.render(),
    dispose: () => engine.dispose(),
  };
  /** Everything but the clouds. What is new in the world waits until the graphics card knows it. */
  async function more() {
    const [model, ...land] = ["bird", ...(titled ? ["letters", "rocks", "plants"] : ["peaks"])].map(async (name) => {
      const container = await loadModel(stock.file(files[name]), scene);
      stock.sort(container);
      return container;
    });
    (await model).addAllToScene();
    const flying = createDawnwing((await model).rootNodes[0]);
    flying.root.position.copyFrom(here).addInPlace(FROM);
    await stock.want([]);
    await scene.whenReadyAsync();
    bird = flying;
    loaded.bird = true;
    const models = await Promise.all(land);
    if (titled) {
      const [letters, rocks, plants] = models.map(({ rootNodes }) => rootNodes[0]);
      hills = createHills(scene, look, { letters, rocks, plants });
      sun.excludedMeshes = air.excludedMeshes = hills.meshes;
    } else raise(...models);
    await stock.want([]);
    await scene.whenReadyAsync();
    loaded.land = loaded.name = true;
    tell("full");
  }
  flight.step(0);
  for (let i = 0; i < 30; i++) flight.step(1 / 30); // so that nothing swings into place in the first picture
  since.clouds = 0;
  await scene.whenReadyAsync();
  flight.full = more();
  return flight;
}
