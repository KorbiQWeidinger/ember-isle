// The gray pane: an endless pale floor under soft studio light, for looking at one thing at a time.
import * as THREE from "three";
import "./shadowEdge.js";

const GRAY = 0xbab2a7;

// Faint specks, so you can see her moving even though nothing else is there.
function floorTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#c3bbb0";
  g.fillRect(0, 0, 256, 256);
  let s = 3;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) {
    const v = rnd() < 0.5 ? 150 : 215;
    g.fillStyle = `rgba(${v},${v - 8},${v - 18},${0.18 + rnd() * 0.25})`;
    g.beginPath();
    g.arc(rnd() * 256, rnd() * 256, 0.8 + rnd() * 2.4, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(60, 60);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function createStudio({ shadowSize = 2048 } = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(GRAY);
  scene.fog = new THREE.Fog(GRAY, 14, 42);

  // Warm key light, cool fill from the sky.
  scene.add(new THREE.HemisphereLight(0xf3ebe0, 0x7d7368, 1.6));
  const key = new THREE.DirectionalLight(0xfff1dc, 2.4);
  key.castShadow = true;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  const rim = new THREE.DirectionalLight(0xd8e2ff, 0.8);
  scene.add(key, key.target, rim, rim.target);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 1 }),
  );
  floor.receiveShadow = true;
  scene.add(floor);

  return {
    scene,
    /** Points the light at (x, z). reach: metres around it, and above it, in which things throw a shadow. */
    light(x, z, reach) {
      key.target.position.set(x, 0, z);
      key.position.set(x + reach, reach * 2, z + reach * 1.2);
      rim.target.position.set(x, 0, z);
      rim.position.set(x - reach, reach, z - reach * 1.4);
      const view = key.shadow.camera;
      if (view.right === reach) return;
      view.left = view.bottom = -reach;
      view.right = view.top = reach;
      view.near = 0.1;
      view.far = reach * 5;
      view.updateProjectionMatrix();
    },
  };
}
