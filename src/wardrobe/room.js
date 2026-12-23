// The dressing room: a pale room, a round stone step, warm light from the left and cool light from the right.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const PALE = 0xb4aca1;

export function createRoom(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALE);
  scene.fog = new THREE.Fog(PALE, 6, 16);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  pmrem.dispose();

  const key = new THREE.DirectionalLight(0xffe2bd, 2.6);
  key.position.set(-2.2, 3.6, 3);
  key.target.position.set(0, 0.8, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.015;
  Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, bottom: -1.6, top: 1.6, near: 0.5, far: 9 });
  const rim = new THREE.DirectionalLight(0xbfdcff, 1.7);
  rim.position.set(2.6, 2.4, -2.6);
  scene.add(key, key.target, rim);

  const stone = new THREE.MeshStandardMaterial({ color: 0x8d8478, roughness: 0.95 });
  const step = new THREE.Mesh(
    new THREE.LatheGeometry([[0, 0], [0.86, 0], [0.89, -0.012], [0.9, -0.04], [0.9, -0.12]].map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 96),
    stone,
  );
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(30, 64).rotateX(-Math.PI / 2).translate(0, -0.12, 0),
    new THREE.MeshStandardMaterial({ color: 0xa39a8e, roughness: 1 }),
  );
  step.receiveShadow = step.castShadow = floor.receiveShadow = true;
  scene.add(step, floor);

  // Lights up around his feet while a garment is held over him.
  const target = new THREE.Mesh(
    new THREE.RingGeometry(0.78, 0.83, 96).rotateX(-Math.PI / 2).translate(0, 0.004, 0),
    new THREE.MeshBasicMaterial({ color: 0xff8a2e, toneMapped: false }),
  );
  target.visible = false;
  scene.add(target);
  return { scene, target };
}
