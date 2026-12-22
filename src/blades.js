// A tuft of grass made of real blades, for close up; from further away the cards of public/plants.glb take over.
import * as THREE from "three";

const JOINTS = [0, 0.38, 0.72, 1]; // along a blade; the last one is its point

/** high: m, blades: how many. Dark at the foot, pale and dry towards the points. */
export function tuftGeometry(high, blades = 56) {
  let seed = 77;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const [position, normal, color, index] = [[], [], [], []];
  const [root, tip] = [new THREE.Color(0x9c7424), new THREE.Color(0xf4c66a)];
  const c = new THREE.Color();
  for (let b = 0; b < blades; b++) {
    const a = b * 2.4 + rnd() * 0.6;
    const outer = Math.sqrt((b + 0.5) / blades);
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const long = high * (1.08 - 0.42 * outer) * (0.75 + rnd() * 0.45);
    const lean = (0.16 + 0.55 * outer * rnd() + 0.28 * outer) * (0.7 + rnd() * 0.6);
    const wide = 0.007 + rnd() * 0.0065;
    const twist = a + Math.PI / 2 + (rnd() - 0.5) * 1.2;
    const [wx, wz] = [Math.cos(twist) * wide, Math.sin(twist) * wide];
    const tone = 0.78 + rnd() * 0.4;
    const from = position.length / 3;
    for (const [k, t] of JOINTS.entries()) {
      const out = outer * 0.17 + long * lean * t * t;
      const up = long * (t - 0.5 * lean * t * t);
      const w = k === 3 ? 0 : 1 - 0.55 * t;
      c.copy(root).lerp(tip, Math.min(1, t * 1.15)).multiplyScalar(tone);
      for (const side of k === 3 ? [0] : [-1, 1]) {
        position.push(dx * out + wx * w * side, up, dz * out + wz * w * side);
        // Leaning outwards and a little to both sides, so that a blade looks round.
        const n = new THREE.Vector3(dx * 0.5 + wx * 80 * side, 1.1, dz * 0.5 + wz * 80 * side).normalize();
        normal.push(n.x, n.y, n.z);
        color.push(c.r, c.g, c.b);
      }
    }
    index.push(from, from + 1, from + 2, from + 1, from + 3, from + 2, from + 2, from + 3, from + 4, from + 3, from + 5, from + 4, from + 4, from + 5, from + 6);
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  return g;
}

export const tuftMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });

export function pebbleGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const lump = 1 + 0.16 * Math.sin(x * 3.1 + z * 2.3) + 0.12 * Math.sin(y * 4.3 + x * 1.7);
    p.setXYZ(i, x * lump * 1.15, y * lump * 0.6, z * lump * 0.9);
  }
  // Rounded edges: normals half way between the faces and a ball.
  g.computeVertexNormals();
  const n = g.attributes.normal;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i) * 1.6, p.getZ(i)).normalize().lerp(new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i)), 0.55).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

export function twigGeometry() {
  const g = new THREE.CylinderGeometry(0.4, 1, 1, 4, 3).rotateZ(Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    p.setXYZ(i, x * 0.42, p.getY(i) * 0.011 + 0.012, p.getZ(i) * 0.011 + 0.045 * Math.sin(x * 5.2) + 0.02 * Math.sin(x * 13));
  }
  g.computeVertexNormals();
  return g;
}
