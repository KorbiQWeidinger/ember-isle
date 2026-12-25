// The light that goes with her: sun or moon with its shadow, a rim of light from behind, the sky's glow, and the haze.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

/** half: m around her that have shadows. far: m the sun reaches. soft: against stripes on slopes. */
export function createLight(renderer, scene, { half, far, soft }) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.fog = new THREE.Fog(0xffffff, 40, 170);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = soft;
  sun.shadow.radius = 4;
  const rim = new THREE.DirectionalLight(0xffffff, 1);
  const heaven = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  scene.add(sun, sun.target, rim, rim.target, heaven);
  return {
    sun, rim, heaven,
    /** her: where it goes. from: where the sun stands, seen from her. */
    follow({ x, y, z }, from) {
      sun.position.set(x + from[0], y + from[1], z + from[2]);
      rim.position.set(x + 7, y + 7, z - 10);
      for (const light of [sun, rim]) light.target.position.set(x, y, z);
    },
  };
}
