// The temple: forecourt, gate and hall, with the dusk above them. What stands where comes from public/boss/temple/layout.json.
// She walks towards -z. The measures are those of the design: court round (0, 13), gate at 0, hall round (0, -18).
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { bake } from "./pieces.js";

export const COURT = { x: 0, z: 13, r: 10.6 };
export const HALL = { x: 0, z: -18, r: 11.6 };
const DAIS_FRONT = -25.7; // nobody walks on the dais
const PASSAGE = { half: 2.1, from: 3.5, to: -7.5 };
const BOWLS = [45, 135, 225, 315].map((a) => ({ x: HALL.x + 9 * Math.sin((a * Math.PI) / 180), z: HALL.z + 9 * Math.cos((a * Math.PI) / 180) }));
export const GATE = { z: -0.3, half: 2.5, swing: 1.75 }; // its leaves, m, and how far they turn, rad
const BOWL_HIGH = 1.0; // m up to the fire
const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** The sky above the painted mountains: Meshy's evening and, with the same clouds in the same places, its morning. */
function createSky({ "sky-evening": evening, "sky-morning": morning }) {
  for (const picture of [evening, morning]) picture.wrapS = picture.wrapT = THREE.MirroredRepeatWrapping;
  const uniforms = { dawn: { value: 0 }, evening: { value: evening }, morning: { value: morning } };
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(140, 32, 20),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: "varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `
        varying vec3 vDir; uniform float dawn; uniform sampler2D evening, morning;
        void main() {
          // The pictures look straight up and reach 65 degrees down to every side
          vec3 d = normalize(vDir);
          vec2 at = 0.5 + 0.5 * acos(clamp(d.y, -1.0, 1.0)) / 1.1345 * d.xz / max(length(d.xz), 1e-4);
          gl_FragColor = vec4(mix(texture2D(evening, at).rgb, texture2D(morning, at).rgb, dawn), 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

const FLAKE = { white: new THREE.Color(1, 1, 1), ember: new THREE.Color(0.9, 0.35, 0.1), shine: new THREE.Color(0x5b7486), glow: new THREE.Color(1.3, 0.42, 0.08) };
/** Falling snow: small lumps of Meshy's snow puff, moved by the graphics card. They turn to embers in the morning. */
export function createSnow(model) {
  const COUNT = 520;
  const uniforms = { snowTime: { value: 0 }, middle: { value: new THREE.Vector3() }, much: { value: 1 } };
  const { geometry, material: own } = bake(model);
  geometry.setAttribute("flake", new THREE.InstancedBufferAttribute(Float32Array.from({ length: COUNT * 3 }, () => Math.random()), 3));
  const material = own.clone();
  material.emissive = new THREE.Color();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float snowTime, much; uniform vec3 middle; attribute vec3 flake;")
      .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
        vec3 box = vec3(22.0, 11.0, 22.0);
        vec3 p = flake * box;
        p.y -= snowTime * (0.7 + flake.x * 0.7);
        p.x += sin(snowTime * 0.6 + flake.z * 30.0) * 0.6 + snowTime * 0.5;
        p.z += cos(snowTime * 0.5 + flake.x * 30.0) * 0.5;
        p = mod(p - middle + box * 0.5, box) - box * 0.5 + middle;
        p.y += 4.5;
        float away = distance(p, cameraPosition);
        float size = (0.026 + 0.04 * flake.y) * smoothstep(1.2, 3.0, away) * smoothstep(16.0, 11.0, away) * step(fract(flake.x * 91.0), much);
        float spin = snowTime * (0.6 + flake.z * 1.6) + flake.y * 40.0;
        vec3 q = transformed;
        q.xz = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * q.xz;
        q.yz = mat2(cos(spin * 0.7), sin(spin * 0.7), -sin(spin * 0.7), cos(spin * 0.7)) * q.yz;
        transformed = p + q * size;`);
  };
  const mesh = new THREE.InstancedMesh(geometry, material, COUNT);
  for (let i = 0; i < COUNT; i++) mesh.setMatrixAt(i, new THREE.Matrix4());
  mesh.frustumCulled = false;
  return { mesh, uniforms, material };
}

/** Files that only one side of the gate shows. */
const SIDES = { court: ["statue", "column-broken", "boulder", "cliff", "stairs", "floor-court", "floor-snow", "drift-a", "drift-b", "drift-c", "drift-d", "drift-e"], hall: ["dais", "throne", "fire-bowl"] };

/** pieces: name -> loaded glTF scene. layout: see the design. textures: name -> THREE.Texture. */
export function createPlace(renderer, scene, { pieces, layout, textures }) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  const { mist = "#94a1e6" } = layout.backdrop ?? {};
  scene.fog = new THREE.Fog(mist, 45, 190);
  const sky = createSky(textures);
  const snow = pieces["frost-puff"] ? createSnow(pieces["frost-puff"]) : null;
  const sides = { court: [], hall: [] };
  const sort = (file, object) => Object.entries(SIDES).forEach(([side, files]) => files.includes(file) && sides[side].push(object));
  scene.add(sky.mesh);
  if (snow) scene.add(snow.mesh);

  // ---- Light: the evening from behind her left shoulder, a violet sky, and warm fire where it burns
  const moon = new THREE.DirectionalLight(0xffffff, 2);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 50 });
  moon.shadow.bias = -0.0004;
  moon.shadow.normalBias = 0.03;
  moon.shadow.radius = 4;
  const rim = new THREE.DirectionalLight(0xffffff, 1);
  const heaven = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  scene.add(moon, moon.target, rim, rim.target, heaven);
  const LIGHT = {
    moon: [new THREE.Color(0xe6defa), new THREE.Color(0xffd2a0)],
    rim: [new THREE.Color(0x7ab4ff), new THREE.Color(0xff9a50)],
    above: [new THREE.Color(0x9a93cc), new THREE.Color(0xffd9b8)],
    below: [new THREE.Color(0x3d3850), new THREE.Color(0x8a6a58)],
    fog: [new THREE.Color(mist), new THREE.Color(0xc98a62)],
  };

  // ---- Floors
  const floor = (geometry, name, scale, y = 0) => {
    const material = new THREE.MeshStandardMaterial({ roughness: 0.92, map: textures[name] ?? null, normalMap: textures[`${name}-normal`] ?? null });
    // Laid out in metres, so that the slabs are equally large everywhere
    const { position, uv } = geometry.attributes;
    for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / scale, position.getZ(i) / scale);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    mesh.receiveShadow = true;
    scene.add(mesh);
    sort(name, mesh);
    return mesh;
  };
  const disc = (r, x, z) => new THREE.CircleGeometry(r, 72).rotateX(-Math.PI / 2).translate(x, 0, z);
  floor(disc(COURT.r + 6, COURT.x, COURT.z), "floor-court", layout.floors?.court?.tile ?? 6, -0.004);
  floor(disc(HALL.r + 4.5, HALL.x, HALL.z), "floor-hall", layout.floors?.hall?.tile ?? 6);
  // As far as the gate: in front of it lies the court's stone, because the hall's pictures are not there yet
  floor(new THREE.PlaneGeometry(6, 6.3).rotateX(-Math.PI / 2).translate(0, 0, -3.15), "floor-hall", layout.floors?.hall?.tile ?? 6, 0.004);
  floor(disc(120, 0, 0), "floor-snow", 14, layout.ground ?? -0.06);

  // ---- Pieces
  const solids = []; // { x, z, r }
  const stones = []; // materials whose ice thaws at the end
  const thaw = { value: 0 };
  // The camera may stand outside the hall or behind the gate: what the wall between it and her is made of is then left out
  const cut = { value: 0 };
  const cutFar = { value: 0 }; // m in front of the camera, up to there
  const cutRoom = { value: new THREE.Vector3() }; // x, z of the room's middle, and how far from there its walls begin
  let mountains = null;
  let emblem = null;
  const seen = new Set();
  function prepare(root) {
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      const { material } = o;
      if (seen.has(material)) return;
      seen.add(material);
      stones.push(material);
      if (material.map) material.map.anisotropy = 8;
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, { thaw, cut, cutFar, cutRoom });
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nuniform float cut, cutFar;\nuniform vec3 cutRoom;\nvarying float gone;")
          .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
            // Always the whole piece, never a slice of it
            vec4 stands = vec4(0.0, 0.0, 0.0, 1.0);
            #ifdef USE_INSTANCING
              stands = instanceMatrix * stands;
            #endif
            stands = modelMatrix * stands;
            float away = -(viewMatrix * stands).z;
            gone = distance(stands.xz, cutRoom.xy) > cutRoom.z ? cut * (1.0 - smoothstep(cutFar - 0.6, cutFar, away)) : 0.0;`);
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", "#include <common>\nuniform float thaw;\nvarying float gone;\nvec3 pieceLight;")
          .replace("#include <map_fragment>", /* glsl */ `
            if (gone > 0.0 && gone > fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
            #include <map_fragment>
            {
              vec3 c = diffuseColor.rgb;
              float top = max(c.r, max(c.g, c.b));
              float crystal = smoothstep(0.4, 0.8, (c.b - c.r) / max(top, 0.02)) * smoothstep(0.08, 0.35, c.g);
              diffuseColor.rgb = mix(c, vec3(c.b, c.g * 0.5, c.r * 0.5), crystal * thaw);
              #ifdef USE_EMISSIVEMAP
                pieceLight = vec3(0.0); // its shining lines are painted, only their colour changes
              #else
                pieceLight = mix(vec3(0.03, 0.34, 0.52), vec3(0.95, 0.30, 0.04), thaw) * crystal * 0.75;
              #endif
            }`)
          .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += pieceLight;");
      };
      material.customProgramCacheKey = () => "piece";
    });
    return root;
  }
  for (const piece of Object.values(pieces)) prepare(piece);
  const put = (name, x, y, z, turn = 0, size = 1) => {
    const copy = pieces[name].clone();
    const group = new THREE.Group().add(copy);
    group.position.set(x, y, z);
    group.rotation.y = turn;
    if (Array.isArray(size)) group.scale.set(...size);
    else group.scale.setScalar(size);
    scene.add(group);
    sort(name, group);
    return group;
  };
  // Many of them repeat: one instanced mesh for each part of a file
  const spots = new Map();
  for (const { file, at, turn = 0, size = 1, solid = 0 } of layout.pieces) {
    if (!pieces[file]) continue;
    const scale = Array.isArray(size) ? new THREE.Vector3(...size) : new THREE.Vector3(size, size, size);
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(turn)), scale);
    spots.set(file, [...(spots.get(file) ?? []), matrix]);
    if (solid) solids.push({ x: at[0], z: at[2], r: solid });
  }
  for (const [file, matrices] of spots) {
    pieces[file].updateMatrixWorld(true);
    pieces[file].traverse((o) => {
      if (!o.isMesh) return;
      const many = new THREE.InstancedMesh(o.geometry, o.material, matrices.length);
      matrices.forEach((matrix, i) => many.setMatrixAt(i, matrix.clone().multiply(o.matrixWorld)));
      many.castShadow = many.receiveShadow = true;
      scene.add(many);
      sort(file, many);
    });
  }

  // The painted sky with the mountains around the island, and the emblem in the floor of court and hall
  if (textures.backdrop) {
    const { radius = 120, height = 192, bottom = -68, turn = 0, around = 2 } = layout.backdrop ?? {};
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, height, 64, 1, true).translate(0, bottom + height / 2, 0).rotateY(THREE.MathUtils.degToRad(turn)),
      new THREE.MeshBasicMaterial({ map: textures.backdrop, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: false }),
    );
    textures.backdrop.repeat.set(around, 1);
    textures.backdrop.wrapT = THREE.ClampToEdgeWrapping;
    ring.renderOrder = -9;
    scene.add(ring);
    mountains = ring.material;
  }
  if (textures.emblem) {
    const shine = textures["emblem-glow"] ?? null;
    emblem = new THREE.MeshStandardMaterial({ map: textures.emblem, transparent: true, roughness: 0.85, emissiveMap: shine, emissive: shine ? 0xffffff : 0, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
    // Its colours are painted, ice blue: they turn to embers in the morning
    emblem.onBeforeCompile = (shader) => {
      shader.uniforms.thaw = thaw;
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float thaw;")
        .replace("#include <map_fragment>", /* glsl */ `#include <map_fragment>
          {
            vec3 c = diffuseColor.rgb;
            float blue = smoothstep(0.3, 0.7, (c.b - c.r) / max(max(c.g, c.b), 0.02)) * smoothstep(0.08, 0.35, c.g);
            diffuseColor.rgb = mix(c, vec3(c.b, c.g * 0.5, c.r * 0.5), blue * thaw);
          }`)
        .replace("#include <emissivemap_fragment>", /* glsl */ `
          #ifdef USE_EMISSIVEMAP
            vec3 lit = texture2D(emissiveMap, vEmissiveMapUv).rgb;
            totalEmissiveRadiance *= max(lit.r, max(lit.g, lit.b));
          #endif`);
    };
    for (const [c, wide] of [[COURT, 8], [HALL, 10]]) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, wide).rotateX(-Math.PI / 2), emblem);
      mesh.position.set(c.x, 0.008, c.z);
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }

  const tall = layout.pieces.filter((p) => p.solid && p.file !== "boulder").map((p) => ({ x: p.at[0], z: p.at[2], r: p.solid })); // what a camera cannot look over

  // The gate: two leaves that swing into the passage
  const leaves = [-1, 1].map((side) => {
    const hinge = new THREE.Group();
    hinge.position.set(side * GATE.half, 0, GATE.z);
    hinge.scale.x = -side;
    const leaf = new THREE.Group().add(pieces["gate-leaf"].clone());
    hinge.add(leaf);
    scene.add(hinge);
    return leaf;
  });
  if (leaves[0]) pieces["gate-leaf"].traverse((o) => o.isMesh && (o.material.side = THREE.DoubleSide)); // one of them is mirrored
  let gate = 0; // 0 shut, 1 open

  // The fire bowls
  const bowls = BOWLS.map(({ x, z }) => {
    put("fire-bowl", x, 0, z);
    solids.push({ x, z, r: 0.55 });
    const light = new THREE.PointLight(0xff9a45, 0, 13, 1.5);
    light.position.set(x, BOWL_HIGH + 0.8, z);
    scene.add(light);
    return { x, z, light, fire: 0, wants: 0, warmth: 1 };
  });

  const shining = [...stones.filter((m) => m.emissiveMap), emblem].filter(Boolean).map((material) => ({ material, power: material === emblem ? 0.3 : 0.95 }));
  const [COLD, WARM] = [new THREE.Color(0.06, 0.62, 0.8), new THREE.Color(1.0, 0.33, 0.05)];

  const spot = new THREE.Vector3();
  let open = false; // may she pass the gate?
  let inside = false; // the gate has shut behind her
  let dawn = 0;
  let time = 0;

  const within = (c, x, z, r) => Math.hypot(x - c.x, z - c.z) <= r;
  function allowed(x, z, room = 0) {
    if (!inside && within(COURT, x, z, COURT.r - room)) return true;
    if ((inside || open) && within(HALL, x, z, HALL.r - room) && z >= DAIS_FRONT + room - 1e-4) return true;
    return open && Math.abs(x) < PASSAGE.half - room && z < PASSAGE.from && z > PASSAGE.to;
  }

  return {
    bowls,
    solids,
    get inside() {
      return inside;
    },
    /** state: "shut" (she is outside), "open" or "inside". */
    set gate(state) {
      open = state === "open";
      inside = state === "inside";
    },
    /** side: "court" or "hall". What nobody can see through the shut gate is not drawn. */
    show(side, on) {
      for (const object of sides[side]) object.visible = on;
    },
    /** How far they are open when someone in the middle has pushed them m metres with both hands. */
    opened: (m) => Math.atan(m / (GATE.half - 0.5)) / GATE.swing,
    /** How far the leaves stand open, 0 to 1. */
    swing(k) {
      gate = k;
      for (const leaf of leaves) leaf.rotation.y = gate * GATE.swing;
    },
    /** 0 dusk and ice, 1 morning. */
    set dawn(k) {
      dawn = k;
    },
    /** Lights the bowls or puts them out. A lit one can thaw her once. */
    set fires(on) {
      for (const bowl of bowls) Object.assign(bowl, { wants: on ? 1 : 0, warmth: on ? 1 : 0 });
    },
    /** Moves someone back to where one can stand. */
    keepInside(pos, room) {
      for (const s of solids) {
        const dx = pos.x - s.x;
        const dz = pos.z - s.z;
        const d = Math.hypot(dx, dz);
        if (d < s.r + room && d > 1e-4) {
          pos.x = s.x + (dx / d) * (s.r + room);
          pos.z = s.z + (dz / d) * (s.r + room);
        }
      }
      if (allowed(pos.x, pos.z, room)) return;
      // The nearest place in any part that is open to her
      let best = null;
      const offer = (x, z) => {
        const d = Math.hypot(x - pos.x, z - pos.z);
        if (!best || d < best.d) best = { x, z, d };
      };
      const round = (c) => {
        const d = Math.hypot(pos.x - c.x, pos.z - c.z) || 1;
        const k = Math.min(1, (c.r - room) / d);
        offer(c.x + (pos.x - c.x) * k, c.z + (pos.z - c.z) * k);
      };
      if (!inside) round(COURT);
      if (inside || open) {
        const front = DAIS_FRONT + room;
        if (pos.z > front) round(HALL);
        const half = Math.sqrt((HALL.r - room) ** 2 - (front - HALL.z) ** 2);
        offer(clamp(pos.x, -half, half), front);
      }
      if (open) offer(clamp(pos.x, room - PASSAGE.half, PASSAGE.half - room), clamp(pos.z, PASSAGE.to, PASSAGE.from));
      pos.x = best.x;
      pos.z = best.z;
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
      sky.uniforms.dawn.value = dawn;
      sky.mesh.position.copy(camera.position);
      if (snow) {
        snow.uniforms.snowTime.value = time;
        snow.uniforms.middle.value.copy(focus);
        snow.uniforms.much.value = (focus.z > -2 ? 1 : 0.45) * (1 - 0.4 * dawn);
        snow.material.color.lerpColors(FLAKE.white, FLAKE.ember, dawn);
        snow.material.emissive.lerpColors(FLAKE.shine, FLAKE.glow, dawn);
      }
      thaw.value = dawn;
      const indoors = inside || dawn > 0;
      const room = indoors ? HALL : COURT;
      cutRoom.value.set(room.x, room.z, room.r - 1.4);
      cut.value = indoors || !open ? smoothstep(Math.hypot(camera.position.x - room.x, camera.position.z - room.z), room.r - 1.2, room.r - 0.2) : 0;
      if (cut.value) cutFar.value = -spot.set(focus.x, focus.y + 0.7, focus.z).applyMatrix4(camera.matrixWorldInverse).z - 0.1;
      for (const { material, power } of shining) material.emissive.lerpColors(COLD, WARM, dawn).multiplyScalar(material === emblem ? power * (1 - 0.65 * smoothstep(dawn, 0, 0.3)) : power); // half way the emblem would be white and blind
      mountains?.color.setRGB(1, lerp(1, 0.74, dawn), lerp(1, 0.52, dawn));
      if (mountains) mountains.opacity = lerp(1, 0.75, dawn);
      const hall = 1 - smoothstep(focus.z, -8, 2);
      moon.color.lerpColors(...LIGHT.moon, dawn);
      moon.intensity = lerp(lerp(2.5, 2.1, hall), 3, dawn);
      moon.position.set(focus.x - 8, 17, focus.z + 11);
      moon.target.position.copy(focus);
      rim.color.lerpColors(...LIGHT.rim, dawn);
      rim.intensity = lerp(1.7, 2.2, dawn);
      rim.position.set(focus.x + 7, 7, focus.z - 10);
      rim.target.position.copy(focus);
      heaven.color.lerpColors(...LIGHT.above, dawn);
      heaven.groundColor.lerpColors(...LIGHT.below, dawn);
      heaven.intensity = lerp(1.15, 1.6, dawn);
      scene.environmentIntensity = lerp(0.22, 0.4, dawn);
      scene.fog.color.lerpColors(...LIGHT.fog, dawn);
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
        bowl.light.intensity = bowl.fire * (15 + 2.5 * Math.sin(time * 11 + bowl.x) + 1.5 * Math.sin(time * 23 + bowl.z));
      }
    },
  };
}
