// The temple: forecourt, gate and hall, with the dusk above them. What stands where comes from public/boss/temple/layout.json.
// She walks towards -z. The measures are those of the design: court round (0, 13), gate at 0, hall round (0, -18).
import { Color3, CreateDisc, CreateGround, CreateSphere, Material, PointLight, Texture, Vector3 } from "../core/babylon.js";
import { createBackdrop } from "../core/backdrop.js";
import { FADES } from "../core/fade.js";
import { blend, colour, lerp, rad, smoothstep } from "../core/numbers.js";
import { shade, surface, uniform } from "../core/shade.js";
import { createSnow } from "../core/snow.js";
import { copyOf, eyeAxis, holder, many, matrixOf, meshesOf, show } from "../core/space.js";
import { GROUND, WALL } from "../core/walk.js";

export const COURT = { x: 0, z: 13, r: 10.6 };
export const HALL = { x: 0, z: -18, r: 11.6 };
const DAIS_FRONT = -25.7; // nobody walks on the dais
const PASSAGE = { half: 2.1, from: 3.5, to: -7.5 };
const BOWLS = [45, 135, 225, 315].map((a) => ({ x: HALL.x + 9 * Math.sin(rad(a)), z: HALL.z + 9 * Math.cos(rad(a)) }));
export const GATE = { z: -0.3, half: 2.5, swing: 1.75 }; // its leaves, m, and how far they turn, rad
const BOWL_HIGH = 1.0; // m up to the fire

/** The sky above the painted mountains: Meshy's evening and, with the same clouds in the same places, its morning. */
function createSky(scene, { "sky-evening": evening, "sky-morning": morning }) {
  for (const picture of [evening, morning]) picture.wrapU = picture.wrapV = Texture.MIRROR_ADDRESSMODE;
  const dawn = uniform(0);
  const mesh = CreateSphere("sky", { diameter: 280, segments: 16 }, scene);
  mesh.material = shade(surface("sky", scene, { unlit: true, backFaceCulling: false, disableDepthWrite: true, fogEnabled: false }), "sky", {
    uniforms: { dawn },
    pictures: { evening: { value: evening }, morning: { value: morning } },
    vertex: { pars: "varying vec3 skyward;", end: "skyward = position;" },
    fragment: {
      pars: "varying vec3 skyward; uniform sampler2D evening, morning;",
      albedo: /* glsl */ `{
        // The pictures look straight up and reach 65 degrees down to every side
        vec3 d = normalize(skyward);
        vec2 at = 0.5 + 0.5 * acos(clamp(d.y, -1.0, 1.0)) / 1.1345 * d.xz / max(length(d.xz), 1e-4);
        surfaceAlbedo = mix(texture2D(evening, at).rgb, texture2D(morning, at).rgb, dawn);
      }`,
    },
  });
  mesh.infiniteDistance = true;
  mesh.alwaysSelectAsActiveMesh = true;
  return dawn;
}

/** What people cannot walk through, for each state of the gate. */
function createBounds(solids, posts) {
  solids.walls([{ x: 0, z: 0, hx: 80, hz: 80, high: 1 }], GROUND);
  const THICK = 0.5;
  /** A round wall of straight pieces. at the gate it has a gap of its own. */
  function round({ x, z, r }, atGate, from = -Infinity) {
    const parts = 64;
    const all = Array.from({ length: parts }, (_, i) => {
      const a = ((i + 0.5) / parts) * 2 * Math.PI;
      return { x: x + Math.sin(a) * (r + THICK), z: z + Math.cos(a) * (r + THICK), turn: a, hx: ((r + 2 * THICK) * Math.PI) / parts, hz: THICK };
    }).filter((part) => part.z > from);
    const gap = (part) => atGate(part) && Math.abs(part.x) < PASSAGE.half + 0.3;
    return [solids.walls(all.filter((part) => !gap(part)), WALL), solids.walls(all.filter(gap), WALL)];
  }
  const [court, shut] = round(COURT, (part) => part.z < COURT.z);
  const [hall, behind] = round(HALL, (part) => part.z > HALL.z, DAIS_FRONT - 2);
  const dais = solids.walls([{ x: 0, z: DAIS_FRONT - THICK, hx: HALL.r, hz: THICK }], WALL);
  const [z, hz] = [(PASSAGE.from + PASSAGE.to) / 2, (PASSAGE.from - PASSAGE.to) / 2];
  const passage = solids.walls([-1, 1].map((side) => ({ x: side * (PASSAGE.half + THICK), z, hx: THICK, hz })), WALL);
  for (const { x, z, r } of posts) solids.post(x, z, r, { stops: WALL });
  return (state) => {
    court.there = state !== "inside";
    shut.there = state === "shut";
    hall.there = dais.there = state !== "shut";
    behind.there = state === "inside";
    passage.there = state === "open";
  };
}

/** Files that only one side of the gate shows. */
const SIDES = { court: ["statue", "column-broken", "boulder", "cliff", "stairs", "floor-court", "floor-snow", "drift-a", "drift-b", "drift-c", "drift-d", "drift-e"], hall: ["dais", "throne", "fire-bowl"] };

/** The blue of ice in a picture turns to embers. */
const THAW = /* glsl */ `
vec3 thawed(vec3 c, float crystal) { return mix(c, vec3(c.b, c.g * 0.5, c.r * 0.5), crystal * thaw); }`;

/** pieces: name -> loaded model. layout: see the design. textures: name -> picture. solids: from createSolids(), where somebody walks. */
export function createPlace({ scene, light }, { pieces, layout, textures, solids = null }) {
  const dawnOfSky = createSky(scene, textures);
  const snow = pieces["frost-puff"] ? createSnow(scene, pieces["frost-puff"]) : null;
  const sides = { court: [], hall: [] };
  const sort = (file, object) => Object.entries(SIDES).forEach(([side, files]) => files.includes(file) && sides[side].push(object));

  // ---- Light: the evening from behind her left shoulder, a violet sky, and warm fire where it burns
  const { sun: moon, rim, heaven } = light;
  light.haze(45, 190);
  const LIGHT = {
    moon: [colour(0xe6defa), colour(0xffd2a0)],
    rim: [colour(0x7ab4ff), colour(0xff9a50)],
    above: [colour(0x9a93cc), colour(0xffd9b8)],
    below: [colour(0x3d3850), colour(0x8a6a58)],
    fog: [Color3.FromHexString(layout.backdrop?.mist ?? "#94a1e6"), Color3.FromHexString("#c98a62")],
  };

  // ---- Floors
  const floor = (mesh, name, tile, y = 0) => {
    mesh.material = surface(name, scene, { picture: textures[name] ?? null, normal: textures[`${name}-normal`] ?? null, rough: 0.92, backFaceCulling: false });
    mesh.position.y += y;
    mesh.bakeCurrentTransformIntoVertices();
    // Laid out in metres, so that the slabs are equally large everywhere
    const at = mesh.getVerticesData("position");
    mesh.setVerticesData("uv", Float32Array.from({ length: (at.length / 3) * 2 }, (_, i) => at[Math.floor(i / 2) * 3 + (i % 2) * 2] / tile));
    light.shade([mesh], { throws: false });
    mesh.setVerticesData("normal", at.map((_, i) => Number(i % 3 === 1)));
    sort(name, mesh);
  };
  const disc = (r, x, z) => {
    const mesh = CreateDisc("floor", { radius: r, tessellation: 72 }, scene);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0, z);
    return mesh;
  };
  floor(disc(COURT.r + 6, COURT.x, COURT.z), "floor-court", layout.floors?.court?.tile ?? 6, -0.004);
  floor(disc(HALL.r + 4.5, HALL.x, HALL.z), "floor-hall", layout.floors?.hall?.tile ?? 6);
  // As far as the gate: in front of it lies the court's stone, because the hall's pictures are not there yet
  const threshold = CreateGround("floor", { width: 6, height: 6.3 }, scene);
  threshold.position.z = -3.15;
  floor(threshold, "floor-hall", layout.floors?.hall?.tile ?? 6, 0.004);
  floor(disc(120, 0, 0), "floor-snow", 14, layout.ground ?? -0.06);

  // ---- Pieces
  const thaw = uniform(0);
  // The camera may stand outside the hall or behind the gate: what the wall between it and her is made of is then left out
  const cut = uniform(0);
  const cutFar = uniform(0); // m in front of the camera, up to there
  const cutRoom = uniform(new Vector3()); // x, z of the room's middle, and how far from there its walls begin
  const stones = new Set(Object.values(pieces).flatMap(({ meshes }) => meshes.map((mesh) => mesh.material)));
  for (const material of stones) {
    if (material.albedoTexture) material.albedoTexture.anisotropicFilteringLevel = 8;
    shade(material, "piece", {
      uniforms: { thaw, cut, cutFar, cutRoom },
      vertex: {
        pars: "varying float gone;",
        world: /* glsl */ `{
          // Always the whole piece, never a slice of it
          vec4 stands = finalWorld * vec4(0.0, 0.0, 0.0, 1.0);
          float away = -(view * stands).z;
          gone = distance(stands.xz, cutRoom.xy) > cutRoom.z ? cut * (1.0 - smoothstep(cutFar - 0.6, cutFar, away)) : 0.0;
        }`,
      },
      fragment: {
        pars: `varying float gone;\nvec3 pieceLight;\n${THAW}`,
        begin: `if ${FADES} discard;`,
        albedo: /* glsl */ `{
          vec3 c = surfaceAlbedo;
          float top = max(c.r, max(c.g, c.b));
          float crystal = smoothstep(0.4, 0.8, (c.b - c.r) / max(top, 0.02)) * smoothstep(0.08, 0.35, c.g);
          surfaceAlbedo = thawed(c, crystal);
          #ifdef EMISSIVE
            pieceLight = vec3(0.0); // its shining lines are painted, only their colour changes
          #else
            pieceLight = mix(vec3(0.03, 0.34, 0.52), vec3(0.95, 0.30, 0.04), thaw) * crystal * 0.75;
          #endif
        }`,
        light: "finalEmissive += pieceLight;",
      },
    });
  }
  /** One piece, on its own. */
  const put = (name, x, y, z) => {
    const group = holder(name, scene, copyOf(pieces[name].put()));
    group.position.set(x, y, z);
    show(pieces[name].root, false);
    light.shade(meshesOf(group));
    sort(name, group);
    return group;
  };
  // Many of them repeat: one mesh for each part of a file, drawn in all its places
  const spots = new Map();
  for (const { file, at, turn = 0, size = 1 } of layout.pieces) {
    if (pieces[file]) spots.set(file, [...(spots.get(file) ?? []), matrixOf(...at, rad(turn), size)]);
  }
  for (const [file, places] of spots) {
    pieces[file].put();
    for (const mesh of pieces[file].meshes) {
      const own = mesh.computeWorldMatrix(true).clone();
      mesh.parent = null;
      mesh.position.setAll(0);
      mesh.scaling.setAll(1);
      mesh.rotationQuaternion = null;
      mesh.rotation.setAll(0);
      many(mesh, places.map((place) => own.multiply(place)));
      light.shade([mesh], { stands: true });
      sort(file, mesh);
    }
  }

  // The painted sky with the mountains around the island, and the emblem in the floor of court and hall
  const mountains = textures.backdrop ? createBackdrop(scene, textures.backdrop, { radius: 120, height: 192, bottom: -68, ...layout.backdrop, fades: true }).material : null;
  let emblem = null;
  if (textures.emblem) {
    const shine = textures["emblem-glow"] ?? null;
    textures.emblem.hasAlpha = true;
    for (const picture of [textures.emblem, shine]) if (picture) picture.vScale = -1; // read from the south, where she comes from
    emblem = surface("emblem", scene, { picture: textures.emblem, rough: 0.85, emissiveTexture: shine, useAlphaFromAlbedoTexture: true, transparencyMode: Material.MATERIAL_ALPHABLEND, zOffset: -2, disableDepthWrite: true });
    // Its colours are painted, ice blue: they turn to embers in the morning
    shade(emblem, "emblem", {
      uniforms: { thaw, emblemLight: (emblem.shine = uniform(new Color3())) },
      fragment: {
        pars: THAW,
        albedo: /* glsl */ `{
          vec3 c = surfaceAlbedo;
          surfaceAlbedo = thawed(c, smoothstep(0.3, 0.7, (c.b - c.r) / max(max(c.g, c.b), 0.02)) * smoothstep(0.08, 0.35, c.g));
        }`,
        light: "finalEmissive = emblemLight * max(finalEmissive.r, max(finalEmissive.g, finalEmissive.b));",
      },
    });
    emblem.emissiveColor = shine ? Color3.White() : Color3.Black();
    for (const [c, wide] of [[COURT, 8], [HALL, 10]]) {
      const mesh = CreateGround("emblem", { width: wide, height: wide }, scene);
      mesh.material = emblem;
      mesh.position.set(c.x, 0.008, c.z);
      light.shade([mesh], { throws: false });
    }
  }

  const tall = layout.pieces.filter((p) => p.solid && p.file !== "boulder").map((p) => ({ x: p.at[0], z: p.at[2], r: p.solid })); // what a camera cannot look over

  // The gate: two leaves that swing into the passage
  const leaves = !pieces["gate-leaf"] ? [] : [-1, 1].map((side) => {
    const leaf = put("gate-leaf", 0, 0, 0);
    const hinge = holder("hinge", scene, leaf);
    hinge.position.set(side * GATE.half, 0, GATE.z);
    hinge.scaling.x = -side; // one of them is mirrored
    return leaf;
  });

  // The fire bowls
  const bowls = !pieces["fire-bowl"] ? [] : BOWLS.map(({ x, z }) => {
    put("fire-bowl", x, 0, z);
    const lamp = new PointLight("bowl", new Vector3(x, BOWL_HIGH + 0.8, z), scene);
    lamp.diffuse = lamp.specular = colour(0xff9a45);
    lamp.range = 13;
    return { x, z, lamp, fire: 0, wants: 0, warmth: 1 };
  });
  const posts = [...layout.pieces.filter((p) => p.solid && pieces[p.file]).map((p) => ({ x: p.at[0], z: p.at[2], r: p.solid })), ...bowls.map(({ x, z }) => ({ x, z, r: 0.55 }))];
  const bound = solids ? createBounds(solids, posts) : () => {};

  const shining = [...stones].filter((material) => material.emissiveTexture);
  const [COLD, WARM] = [new Color3(0.06, 0.62, 0.8), new Color3(1.0, 0.33, 0.05)];

  const spot = new Vector3();
  let open = false; // may she pass the gate?
  let inside = false; // the gate has shut behind her
  let dawn = 0;
  let time = 0;

  const within = (c, x, z, r) => Math.hypot(x - c.x, z - c.z) <= r;
  return {
    bowls,
    /** Somebody who walks here, see walk.js. */
    walker: (r, high, careful) => solids.walker(r, high, careful),
    get inside() {
      return inside;
    },
    /** state: "shut" (she is outside), "open" or "inside". */
    set gate(state) {
      open = state === "open";
      inside = state === "inside";
      bound(state);
    },
    /** side: "court" or "hall". What nobody can see through the shut gate is not drawn. */
    show(side, on) {
      for (const object of sides[side]) show(object, on);
      light.still.again();
    },
    /** How far they are open when someone in the middle has pushed them m metres with both hands. */
    opened: (m) => Math.atan(m / (GATE.half - 0.5)) / GATE.swing,
    /** How far the leaves stand open, 0 to 1. */
    swing(k) {
      for (const leaf of leaves) leaf.rotation.y = k * GATE.swing;
    },
    /** 0 dusk and ice, 1 morning. */
    set dawn(k) {
      dawn = k;
    },
    /** Lights the bowls or puts them out. A lit one can thaw her once. */
    set fires(on) {
      for (const bowl of bowls) Object.assign(bowl, { wants: on ? 1 : 0, warmth: on ? 1 : 0 });
    },
    /** How much of the way from `from` to `to` is free before a wall, 0 to 1. through: for the camera, which may leave the hall, see cut. */
    clearView(from, to, through = false) {
      const free = (x, z) => {
        if (inside && through) return within(HALL, x, z, HALL.r + 5.4); // there the floor ends
        if (through && !open) return z > COURT.z || within(COURT, x, z, COURT.r + 5);
        for (const s of tall) if (Math.hypot(x - s.x, z - s.z) < s.r) return false;
        if (inside) return within(HALL, x, z, HALL.r + 0.5);
        if (z > 1.2 || !open) return z > 1.2 && (z > COURT.z || within(COURT, x, z, COURT.r + 1.5)); // open air behind her
        return within(HALL, x, z, HALL.r + 0.5) || (Math.abs(x) < PASSAGE.half + 0.1 && z > PASSAGE.to);
      };
      const steps = 16;
      for (let i = 1; i <= steps; i++) if (!free(lerp(from.x, to.x, i / steps), lerp(from.z, to.z, i / steps))) return Math.max(0.12, (i - 1) / steps);
      return 1;
    },
    update(dt, camera, focus, pieces) {
      time += dt;
      dawnOfSky.value = thaw.value = dawn;
      snow?.fall(time, focus, (focus.z > -2 ? 1 : 0.45) * (1 - 0.4 * dawn), dawn);
      const indoors = inside || dawn > 0;
      const room = indoors ? HALL : COURT;
      cutRoom.value.set(room.x, room.z, room.r - 1.4);
      cut.value = indoors || !open ? smoothstep(Math.hypot(camera.position.x - room.x, camera.position.z - room.z), room.r - 1.2, room.r - 0.2) : 0;
      if (cut.value) {
        eyeAxis(camera, 2, spot);
        cutFar.value = spot.x * (camera.position.x - focus.x) + spot.y * (camera.position.y - focus.y - 0.7) + spot.z * (camera.position.z - focus.z) - 0.1;
      }
      for (const { emissiveColor } of shining) blend(emissiveColor, COLD, WARM, dawn, 0.95);
      if (emblem) blend(emblem.shine.value, COLD, WARM, dawn, 0.3 * (1 - 0.65 * smoothstep(dawn, 0, 0.3))); // half way it would be white and blind
      if (mountains) {
        mountains.albedoColor.set(1, lerp(1, 0.74, dawn), lerp(1, 0.52, dawn));
        mountains.alpha = lerp(1, 0.75, dawn);
      }
      const hall = 1 - smoothstep(focus.z, -8, 2);
      const mix = (into, [evening, morning]) => blend(into, evening, morning, dawn);
      mix(moon.diffuse, LIGHT.moon);
      moon.intensity = lerp(lerp(2.5, 2.1, hall), 3, dawn);
      light.follow(focus, [-8, 17, 11]);
      mix(rim.diffuse, LIGHT.rim);
      rim.intensity = lerp(1.7, 2.2, dawn);
      mix(heaven.diffuse, LIGHT.above);
      mix(heaven.groundColor, LIGHT.below);
      light.sky(lerp(1.15, 1.6, dawn), lerp(0.22, 0.4, dawn));
      mix(scene.fogColor, LIGHT.fog);
      for (const bowl of bowls) {
        const wants = bowl.wants * (bowl.warmth > 0 ? 1 : 0.28);
        bowl.fire += (wants - bowl.fire) * Math.min(1, dt * 2.2);
        if (bowl.fire > 0.03) {
          pieces.put("flame-tall", bowl.x, BOWL_HIGH - 0.25, bowl.z, 1.25 * bowl.fire, { turn: time * 0.6, wide: 0.85 });
          for (let i = 0; i < 6; i++) {
            const a = i * 1.047 + bowl.x;
            pieces.put("flame-small", bowl.x + Math.sin(a) * 0.36, BOWL_HIGH - 0.22, bowl.z + Math.cos(a) * 0.36, bowl.fire * (0.62 + 0.14 * Math.sin(time * 5 + i * 2)), { turn: a, lean: -0.12 });
          }
        }
        bowl.lamp.intensity = bowl.fire * (15 + 2.5 * Math.sin(time * 11 + bowl.x) + 1.5 * Math.sin(time * 23 + bowl.z));
      }
    },
  };
}
