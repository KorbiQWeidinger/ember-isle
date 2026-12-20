import * as T from "three";
const { sin, cos, PI } = Math;
const Vec = T.Vector3;

// Cloth coordinates stay attached to the weave as the surface deforms.
function textile(tip) {
  const material = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    side: T.DoubleSide,
  });
  material.onBeforeCompile = (s) => {
    s.vertexShader =
      "varying vec2 loom;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nloom=uv;",
      );
    s.fragmentShader =
      "varying vec2 loom;\n" +
      s.fragmentShader.replace(
        "#include <color_fragment>",
        `
 float x=loom.x,y=loom.y;
 float noise=fract(sin(dot(floor(loom*vec2(270.,1300.)),vec2(11.62,74.19)))*4156.);
 float crosshatch=sin(x*420.+sin(y*35.))*sin(y*1900.+sin(x*32.));
 float edge=min(x,1.-x);
 float fade=1.-smoothstep(.006,.013,edge);fade*=step(0.,sin(y*260.));
 float border=sin(x*18.)*.021+.04*sin(x*5.)+.014*noise;
 vec3 tint=mix(vec3(.37,.029,.009),vec3(.75,.49,.25),smoothstep(.835,.85,y+border)*${tip ? "1." : "0."});
 tint=mix(tint,vec3(.62,.27,.078),fade*.72);
 diffuseColor.rgb=tint*(.81+.29*noise+.15*crosshatch+.11*sin(x*29.+sin(y*19.)));
 `,
      );
  };
  material.customProgramCacheKey = () => String(tip);
  return material;
}
function panel(scene, w, h, mat) {
  const g = new T.PlaneGeometry(1, 1, w, h);
  const mesh = new T.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  return (fn) => {
    for (let j = 0; j <= h; j++)
      for (let i = 0; i <= w; i++) {
        const index = j * (w + 1) + i;
        const { x, y, z } = fn(i / w, j / h);
        g.attributes.position.setXYZ(index, x, y, z);
        g.attributes.uv.setXY(index, i / w, j / h);
      }
    g.attributes.position.needsUpdate = true;
    g.computeVertexNormals();
  };
}
function wrap(scene) {
  const update = panel(scene, 42, 128, textile(false));
  const p = new Vec();
  update((u, t) => {
    const a = t * PI * 2;
    const fold =
      sin(u * 21 + 2.6 * sin(a + u * 3) + sin(3 * a)) * 0.01 +
      sin(u * 41 + sin(a * 4)) * 0.006;
    const radius = 0.225 - 0.049 * u + 0.031 * sin(PI * u) + fold;
    return p.set(
      radius * sin(a),
      0.963 +
        0.215 * u -
        0.062 * cos(a) +
        0.033 * sin(a * 2 + u * 3) +
        fold * 0.5,
      0.422 + 0.099 * u + (radius + 0.014) * cos(a),
    );
  });
  const knot = new T.Mesh(
    new T.TorusGeometry(0.047, 0.049, 16, 48),
    textile(false),
  );
  knot.position.set(-0.234, 1.076, 0.392);
  knot.rotation.set(0.82, 0.5, 0.5);
  knot.scale.y = 0.74;
  knot.castShadow = true;
  scene.add(knot);
}
function end(scene, index) {
  const N = 22,
    step = (index ? 0.54 : 0.73) / N;
  const points = Array.from(
    { length: N + 1 },
    (_, i) =>
      new Vec(-0.25 - i * 0.008, 1.075 - i * step * 0.8, 0.397 - i * 0.013),
  );
  const previous = points.map((p) => p.clone());
  const delta = new Vec(),
    temp = new Vec();
  const surface = panel(scene, 16, N, textile(true));
  function simulate(time) {
    const anchor = points[0];
    anchor.set(-0.234, 1.075, 0.395);
    for (let i = 1; i <= N; i++) {
      const p = points[i],
        f = i / N;
      const gust =
        sin(time * 2.35 - f * 2.1) + 0.52 * sin(5.71 * time + index - f * 4);
      temp.copy(p);
      delta.subVectors(p, previous[i]);
      p.addScaledVector(delta, 0.946);
      previous[i].copy(temp);
      // Fixed 120 Hz integration, gravity and drag from the prevailing wind.
      p.x += (-0.85 + 1.23 * gust - 0.58 * index) / 14400;
      p.y += (-9.81 + 1.17 * gust) / 14400;
      p.z +=
        (-6.7 +
          index * 4.9 -
          (2.8 - index * 1.24) * gust -
          0.7 * sin(time * 0.89)) /
        14400;
    }
    for (let pass = 0; pass < 8; pass++) {
      for (let i = 1; i <= N; i++) {
        const p = points[i],
          q = points[i - 1];
        delta.subVectors(p, q);
        delta.multiplyScalar(1 - step / Math.max(0.0001, delta.length()));
        p.addScaledVector(delta, i === 1 ? -1 : -0.5);
        if (i > 1) q.addScaledVector(delta, 0.5);
        if (i < N) p.lerp(temp.lerpVectors(q, points[i + 1], 0.5), 0.13);
        // Outer envelope of the left shoulder and flank.
        p.x = Math.min(
          p.x,
          -0.233 -
            0.043 * index -
            0.041 * Math.exp(-((p.z - 0.33) ** 2) / 0.061),
        );
      }
    }
  }
  const v = new Vec();
  function draw(t) {
    surface((u, f) => {
      const i = Math.round(f * N),
        p = points[i],
        d = delta
          .subVectors(points[Math.min(N, i + 1)], points[Math.max(0, i - 1)])
          .normalize();
      const w = (u - 0.5) * (0.074 + 0.066 * Math.min(1, f * 4));
      const twist = 0.39 * sin(f * 6 + index + t * 1.72) + index * 0.42;
      const fold =
        0.011 * sin(u * 13 + 2 * f + sin(2 * t - f * 3)) +
        0.004 * cos(21 * u - 4 * f);
      return v
        .set(
          p.x + w * sin(twist) + fold,
          p.y + d.z * w * cos(twist),
          p.z - d.y * w * cos(twist),
        )
        .addScaledVector(
          d,
          Math.pow(f, 9) * (0.035 * sin(u * 4) + 0.003 * cos(u * 101)),
        );
    });
  }
  return { simulate, draw };
}
export function scarf(scene, rib) {
  const group = new T.Group();
  scene.add(group);
  wrap(group);
  const ends = [end(group, 0), end(group, 1)];
  let last = 0;
  for (let i = -240; i <= 0; i++) ends.forEach((e) => e.simulate(i / 120));
  return (t) => {
    const tick = Math.floor(t * 120);
    while (last < tick) {
      last++;
      for (const e of ends) e.simulate(last / 120);
    }
    group.rotation.x = rib.rotation.x;
    group.position.y = 0.256 * sin(rib.rotation.x);
    group.position.z = -0.66 * sin(rib.rotation.x);
    for (const e of ends) e.draw(t);
  };
}
