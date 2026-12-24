// The dressing room: a grey round room with a stone floor and a step in its middle. Light as in the pictures the clothes are made
// from: soft and almost white from the front, with a bright edge from behind on both sides. It goes along with her.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const GREY = 0x968e8b;
const RADIUS = 12; // m
const STEP = 0.12; // m high

/** Stone slabs, 4 by 4 m, so that one sees the ground go by. */
function slabs() {
  const size = 1024;
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const pen = canvas.getContext("2d");
  pen.fillStyle = "#7d7569";
  pen.fillRect(0, 0, size, size);
  const wide = size / 4;
  const tall = size / 8;
  for (let row = 0; row < 8; row++) {
    for (let i = 0; i < 4; i++) {
      const shade = 157 + ((row * 37 + i * 61 + row * i * 23) % 19);
      pen.fillStyle = `rgb(${shade + 6} ${shade - 2} ${shade - 13})`;
      const x = (i + (row % 2) / 2) * wide;
      for (const at of [x, x - size]) pen.fillRect(at + 2, row * tall + 2, wide - 4, tall - 4);
    }
  }
  const picture = new THREE.CanvasTexture(canvas);
  picture.colorSpace = THREE.SRGBColorSpace;
  picture.wrapS = picture.wrapT = THREE.RepeatWrapping;
  picture.anisotropy = 8;
  return picture;
}

export function createRoom(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(GREY);
  scene.fog = new THREE.Fog(GREY, 6, 16);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.42;
  pmrem.dispose();

  const key = new THREE.DirectionalLight(0xfff4e8, 2.1);
  key.position.set(-1.3, 2.9, 3);
  key.target.position.set(0, 0.8, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 6;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.015;
  Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, bottom: -1.6, top: 1.6, near: 0.5, far: 9 });
  const right = new THREE.DirectionalLight(0xfff1e6, 1.8);
  right.position.set(3, 2.2, -2.2);
  const left = new THREE.DirectionalLight(0xffeee0, 2);
  left.position.set(-3.2, 2.2, -2);
  const light = new THREE.Group().add(key, key.target, right, left);
  scene.add(light);

  const stone = new THREE.MeshStandardMaterial({ color: 0x7a736d, roughness: 0.95 });
  const step = new THREE.Mesh(
    new THREE.LatheGeometry([[0, 0], [0.86, 0], [0.89, -0.012], [0.9, -0.04], [0.9, -0.12]].map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 96),
    stone,
  );
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(30, 64).rotateX(-Math.PI / 2).translate(0, -STEP, 0),
    new THREE.MeshStandardMaterial({ map: slabs(), color: 0xaaa7a6, roughness: 1 }),
  );
  floor.material.map.repeat.set(15, 15); // the circle is 60 m wide
  const ledge = new THREE.Mesh(
    new THREE.LatheGeometry([[0, -STEP], [0, 0.33], [0.05, 0.38], [0.5, 0.38], [0.5, -STEP]].map(([x, y]) => new THREE.Vector2(RADIUS + 0.4 + x, y)), 128),
    new THREE.MeshStandardMaterial({ color: 0x7a736d, roughness: 0.95, side: THREE.DoubleSide }),
  );
  step.receiveShadow = step.castShadow = floor.receiveShadow = ledge.receiveShadow = true;
  scene.add(step, floor, ledge);

  // Lights up around her feet while a garment is held over her.
  const target = new THREE.Mesh(
    new THREE.RingGeometry(0.78, 0.83, 96).rotateX(-Math.PI / 2).translate(0, 0.004, 0),
    new THREE.MeshBasicMaterial({ color: 0xff8a2e, toneMapped: false }),
  );
  target.visible = false;
  scene.add(target);
  return {
    scene,
    target,
    light,
    ground: (x, z) => (Math.hypot(x, z) < 0.95 ? 0 : -STEP),
    keepInside(pos) {
      const far = Math.hypot(pos.x, pos.z);
      if (far > RADIUS) {
        pos.x *= RADIUS / far;
        pos.z *= RADIUS / far;
      }
    },
  };
}
