import * as T from "three";
import { MeshSurfaceSampler } from "three/addons/math/MeshSurfaceSampler.js";

// Fur is generated once in mesh space, so it travels with the model.
export function groom(mesh) {
  const brush = mesh.name === "Brush",
    ear = mesh.name.startsWith("Ear") || mesh.name.startsWith("Concha");
  const density = innerWidth < 600 ? 0.65 : 1;
  const count = Math.floor((ear ? 3400 : brush ? 27000 : 112000) * density);
  const g = new T.BufferGeometry(),
    pos = new Float32Array(count * 9),
    colors = new Uint8Array(count * 9),
    norms = new Int8Array(count * 9);
  const p = new T.Vector3(),
    n = p.clone(),
    v = p.clone(),
    side = p.clone(),
    c = new T.Color();
  let seed = 762;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const sampler = new MeshSurfaceSampler(mesh).setRandomGenerator(rand).build();
  // Interpolate bone weights at the strand root via the sampler's spare UV channel.
  const joints = new Uint8Array(count * 12),
    weights = new Float32Array(count * 12);
  const bones = ["Root", "Breath", "Look", "Sweep"].map((name) =>
    mesh.skeleton.bones.findIndex((b) => b.name === name),
  );
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const uv = new T.Vector2(),
    map = new T.BufferAttribute(new Float32Array(skinIndex.count * 2), 2);
  for (let i = 0; i < skinIndex.count; i++)
    for (let j = 0; j < 4; j++) {
      const id = skinIndex.getComponent(i, j),
        w = skinWeight.getComponent(i, j);
      if (id === bones[1] && w) map.setX(i, w);
      if (id === bones[2] && w) map.setY(i, w);
    }
  sampler.uvAttribute = map;
  for (let i = 0; i < count; i++) {
    sampler.sample(p, n, c, uv);
    const { x, y, z } = p,
      s = Math.sign(x);
    let length = 0.058;
    v.set(x * 0.4, -0.54, -1);
    if (brush) {
      v.set(-0.05, -0.56, -1);
      length = 0.134;
    } else if (ear) {
      v.set(s * 0.28, 1, -0.28);
      length = 0.026;
    } else if (y > 1.14 && z > 0.39) {
      const cheek = y < 1.32 && Math.abs(x) > 0.084 && z < 0.817;
      length = cheek ? 0.047 : z > 0.78 ? 0.012 : 0.034;
      v.set(
        s * (cheek ? 1 : 0.53),
        cheek ? -0.61 : y > 1.33 ? 0.61 : -0.27,
        -1,
      );
    } else if (y < 0.57) {
      v.set(0, -1, 0.2);
      length = y < 0.13 ? 0.008 : 0.022;
    } else if (z > 0.38) {
      v.set(x * 1.6, -1, 0.18);
      length = 0.112;
    }
    if (!brush && z > 0.25 && y > 0.885 && y < 1.17) length = 0.004;
    if (ear) length *= 0.68;
    length *= 0.48 + 0.85 * rand();
    v.addScaledVector(n, -v.dot(n) + 0.25 + rand() * 0.36);
    v.x += 0.34 * (rand() - 0.5);
    v.y += 0.36 * (rand() - 0.5);
    v.z += 0.32 * (rand() - 0.5);
    v.normalize();
    side
      .crossVectors(n, v)
      .normalize()
      .applyAxisAngle(v, rand() * 2.9);
    const width = (0.001 + length * 0.027) / density;
    let shade =
      (0.39 + rand() * 1.04) *
      (1 + 0.11 * Math.sin(50 * y + Math.sin(52 * x + 16 * z) * 3));
    for (let j = 0; j < 3; j++) {
      const start = 12 * i + 4 * j;
      joints.set(bones, start);
      weights[start] = brush ? 0 : Math.max(0, 1 - uv.x - uv.y);
      weights[start + 1] = uv.x;
      weights[start + 2] = uv.y;
      weights[start + 3] = brush ? 1 : 0;
      let a = i * 9 + j * 3,
        k = j === 2 ? length : 0,
        w = j === 2 ? 0 : j ? width : -width;
      pos[a] = x + v.x * k + side.x * w;
      pos[a + 1] = y + v.y * k + side.y * w;
      pos[a + 2] = z + v.z * k + side.z * w;
      const light = shade * (j === 2 ? 1.32 : 0.76);
      colors[a] = Math.min(255, 255 * c.r * light);
      colors[a + 1] = Math.min(255, 255 * c.g * light);
      colors[a + 2] = Math.min(255, 255 * c.b * light);
      norms[a] = n.x * 125;
      norms[a + 1] = n.y * 125;
      norms[a + 2] = n.z * 125;
    }
  }
  g.setAttribute("position", new T.BufferAttribute(pos, 3));
  g.setAttribute("color", new T.BufferAttribute(colors, 3, true));
  g.setAttribute("normal", new T.BufferAttribute(norms, 3, true));
  const material = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec3 rootPos;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nrootPos=position;",
      );
    shader.fragmentShader =
      "varying vec3 rootPos;\n" +
      shader.fragmentShader
        .replace(
          "#include <opaque_fragment>",
          `
    float fresnel=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.6);
    float sun=clamp(normal.y*.66+normal.x*.56+.29,0.,1.);
    float dapple=smoothstep(-.7,.7,sin(15.*rootPos.z+4.*rootPos.x)+sin(19.*rootPos.y+sin(rootPos.z*6.)));
    outgoingLight*=vec3(1.09,1.02,1.01)*(.90+.23*dapple);
    outgoingLight+=fresnel*sun*(vec3(.46,.29,.12)+diffuseColor.rgb*1.6);
    #include <opaque_fragment>`,
        )
        .replace(
          "#include <normal_fragment_begin>",
          "#include <normal_fragment_begin>\nnormal *= faceDirection;",
        );
  };
  g.setAttribute("skinIndex", new T.BufferAttribute(joints, 4));
  g.setAttribute("skinWeight", new T.BufferAttribute(weights, 4));
  const hair = new T.SkinnedMesh(g, material);
  hair.bind(mesh.skeleton, mesh.bindMatrix);
  hair.frustumCulled = false;
  mesh.add(hair);
}
