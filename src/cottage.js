// The cottage's living parts: chimney smoke, and lamp and window light that
// flickers a little. The model itself is built by tools/cottage/.
import * as THREE from "three";

const CHIMNEY = new THREE.Vector3(-2.73, 7.15, 0.3);
const LAMP = new THREE.Vector3(-1.36, 2.3, 3.98);
const PUFFS = 9;
const LIFE = 7; // seconds from chimney to gone

function puffTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,0.55)");
  r.addColorStop(0.5, "rgba(255,255,255,0.22)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function setupCottage(model) {
  let windows;
  model.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    // The plank and thatch textures are mostly seen at a slant.
    for (const t of [m.map, m.normalMap]) if (t) t.anisotropy = 4;
    if (m.alphaTest > 0) m.alphaToCoverage = true; // soft straw and leaf edges
    if (m.emissiveMap) {
      windows = m;
      o.castShadow = false;
    }
  });
  const glow = windows?.emissiveIntensity ?? 1;

  const lamp = new THREE.PointLight(0xffa04a, 5, 5, 1.8);
  lamp.position.copy(LAMP);
  model.add(lamp);

  const map = puffTexture();
  const puffs = Array.from({ length: PUFFS }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0xe9e6e1, transparent: true, depthWrite: false }));
    s.material.rotation = i * 2.4;
    model.add(s);
    return s;
  });

  return (dt, time) => {
    const flicker = 1 + 0.07 * Math.sin(time * 9.1) * Math.sin(time * 5.3) + 0.04 * Math.sin(time * 2.1);
    lamp.intensity = 5 * flicker;
    if (windows) windows.emissiveIntensity = glow * (0.96 + 0.04 * flicker);
    puffs.forEach((s, i) => {
      const age = (time / LIFE + i / PUFFS) % 1;
      s.position.set(
        CHIMNEY.x + age * age * 1.5 + Math.sin(i * 1.7 + age * 5) * 0.16 * age,
        CHIMNEY.y + age * 2.6,
        CHIMNEY.z + Math.cos(i * 2.3 + age * 4) * 0.16 * age,
      );
      s.scale.setScalar(0.4 + age * 1.5);
      s.material.opacity = Math.min(1, age * 8) * (1 - age) ** 1.4 * 0.75;
    });
  };
}
