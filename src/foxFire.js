import * as THREE from "three";

// Small, curved tongues of fire. Bake their falloff once, then draw the
// whole plume and its escaping cinders as a single camera-facing batch.
function flameMap() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 128;
  const g = canvas.getContext("2d");
  for (let y = 0; y < 128; y++) {
    const t = y / 128;
    const x = 32 + 11 * Math.sin(7 * t) * (1 - t);
    const w = 28 * Math.sin(Math.PI * t) * Math.sqrt(t);
    const ramp = g.createLinearGradient(x - w, 0, x + w, 0);
    ramp.addColorStop(0, "#ff490000");
    ramp.addColorStop(0.35, "#ff7400aa");
    ramp.addColorStop(0.5, "#ffe391");
    ramp.addColorStop(0.65, "#ff7400aa");
    ramp.addColorStop(1, "#ff490000");
    g.globalAlpha = Math.sin(Math.PI * t);
    g.fillStyle = ramp;
    g.fillRect(0, y, 64, 1);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export function createFoxFire(scene, root) {
  const tip = root.getObjectByName("TailTip");
  const body = root.getObjectByName("Body");
  const particles = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(),
    new THREE.MeshBasicMaterial({
      map: flameMap(), transparent: true, opacity: 0.72, depthWrite: false,
      toneMapped: false,
    }),
    36,
  );
  particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  particles.frustumCulled = false;
  scene.add(particles);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sprite = new THREE.Object3D();
  const back = new THREE.Vector3();
  const tail = new THREE.Vector3();
  const left = new THREE.Vector3();
  const right = new THREE.Vector3();
  let time = 0;

  return (dt, speed, camera) => {
    time += dt * (reduced ? 0.3 : 1);
    back.set(0, 0, -1).applyQuaternion(root.quaternion);
    tip.localToWorld(tail.set(0, -0.10, -0.17));
    body.localToWorld(left.set(0.17, 0.32, 0.36));
    body.localToWorld(right.set(-0.17, 0.32, 0.36));
    const lean = Math.atan2(back.x * camera.matrixWorld.elements[0] +
      back.z * camera.matrixWorld.elements[2], 1);
    for (let i = 0; i < particles.count; i++) {
      const plume = i < 16;
      const spark = i >= 24;
      const seed = i * 4.13;
      const age = (time * (spark ? 1.5 : 2.3 + 0.55 * Math.cos(seed)) + i * 0.618) % 1;
      const life = Math.sin(Math.PI * age);
      const size = life * (spark ? 0.026 : plume ? 0.155 : 0.094);
      sprite.position.copy(plume || (spark && i % 3 === 0) ? tail : i % 2 ? left : right);
      sprite.position.x += 0.055 * Math.sin(seed + age * 3);
      sprite.position.y += age * (spark ? 0.52 : plume ? 0.24 : 0.16);
      sprite.position.addScaledVector(back, age * (0.19 + speed * 0.3) + 0.08 * Math.cos(seed));
      sprite.quaternion.copy(camera.quaternion);
      sprite.rotateZ(-lean * (1 + speed) + 0.38 * Math.sin(seed + age * 5));
      sprite.scale.set(size, size * (spark ? 1.6 : 2.7), 1);
      sprite.updateMatrix();
      particles.setMatrixAt(i, sprite.matrix);
    }
    particles.instanceMatrix.needsUpdate = true;
  };
}
