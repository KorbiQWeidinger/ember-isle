// The third-person camera that trails behind her and can be swung around.
import * as THREE from "three";

// For each form: m above the feet it looks at, how far away it is, and what is added to both for a big enemy
const FRAMES = {
  hero: [0.85, 1, 0.3, 0.4],
  fox: [0.55, 0.8, 0.45, 0.6],
  golem: [1.75, 1.75, 0, 0.1],
  elder: [0.95, 1, 0.3, 0.4],
  innkeeper: [0.95, 1, 0.3, 0.4],
};
const WALK = 1.5; // m/s from which it drifts behind her at full speed

/** camera: the three.js camera it moves. start: { x, z, heading } of the player. */
export function createFollowCamera(camera, start) {
  return {
    yaw: start.heading + Math.PI, // behind her, looking up the path
    pitch: 0.16, // low enough to see roofs; drag up or down to change
    dist: 4,
    zoom: 1,
    target: new THREE.Vector3(start.x, 0.85, start.z),
    height: 0.85, // of the point it looks at, above her feet
    clear: 1, // drops below 1 while a wall is in the way

    /** Right behind someone who stands at { x, z, heading }. */
    place(at) {
      this.yaw = at.heading + Math.PI;
      this.target.set(at.x, this.height, at.z);
    },

    /** input: from controls.read(). */
    turn(input) {
      this.yaw -= input.look;
      if (input.tilt) this.pitch = THREE.MathUtils.clamp(this.pitch + input.tilt, -0.12, 0.9);
    },

    /** Height and distance for the form she has. wide: 0 to 1, steps back for something big. */
    frame(dt, form, wide = 0) {
      const [height, zoom, higher, wider] = FRAMES[form];
      this.height += (height + wide * higher - this.height) * Math.min(1, dt * 2);
      this.zoom += (zoom + wide * wider - this.zoom) * Math.min(1, dt * 2);
    },

    /**
     * drift: swings slowly behind her while she walks. far: 0 to 1, how far it is from its usual place.
     * clearView(from, to): how much of the way is free of walls, 1 = all.
     */
    follow(dt, player, { ground, drift, far = 0, clearView }) {
      const { pos } = player;
      const { target } = this;
      if (drift && player.speed > 0.3) {
        let behind = player.heading + Math.PI - this.yaw;
        behind = Math.atan2(Math.sin(behind), Math.cos(behind));
        this.yaw += behind * Math.min(1, dt * 0.6) * Math.min(1, player.speed / WALK);
      }
      const pitch = this.pitch + 0.2 * far;
      const dist = this.dist * this.zoom * (1 + 1.3 * far);
      target.x += (pos.x - target.x) * Math.min(1, dt * 6);
      target.z += (pos.z - target.z) * Math.min(1, dt * 6);
      // It follows a jump only part of the way, so you can see how high she is.
      const floor = player.airborne ? ground + (pos.y - ground) * 0.4 : pos.y;
      target.y += (floor + this.height - target.y) * Math.min(1, dt * 6);
      camera.position.set(
        target.x + Math.sin(this.yaw) * Math.cos(pitch) * dist,
        target.y + Math.sin(pitch) * dist,
        target.z + Math.cos(this.yaw) * Math.cos(pitch) * dist,
      );
      // Come closer at once when a wall gets between, ease back out afterwards.
      const clear = Math.max(clearView(target, camera.position), 0.25);
      this.clear = clear < this.clear ? clear : this.clear + (clear - this.clear) * Math.min(1, dt * 3);
      if (this.clear < 0.999) camera.position.lerpVectors(target, camera.position, this.clear);
      camera.lookAt(target);
    },
  };
}
