// The third-person camera that trails behind her and can be swung around. From the old game.
import * as THREE from "three";

const HEIGHT = 0.72; // m above her feet it looks at
const WALK = 1.5; // m/s from which it drifts behind her at full speed

/** pos: where she stands. */
export function createFollowCamera(pos, yaw) {
  const target = new THREE.Vector3(pos.x, pos.y + HEIGHT, pos.z);
  return {
    yaw,
    pitch: 0.14,
    dist: 3.8,
    target,

    /** input: from controls.read(). */
    turn(input) {
      this.yaw -= input.look;
      this.pitch = THREE.MathUtils.clamp(this.pitch + input.tilt, -0.05, 0.9); // never below the floor
    },
    zoom(by) {
      this.dist = THREE.MathUtils.clamp(this.dist * by, 1.6, 8);
    },

    /** drift: swings slowly behind her while she walks. */
    follow(dt, player, drift) {
      if (drift && player.speed > 0.3) {
        const behind = player.heading + Math.PI - this.yaw;
        this.yaw += Math.atan2(Math.sin(behind), Math.cos(behind)) * Math.min(1, dt * 0.6) * Math.min(1, player.speed / WALK);
      }
      const near = Math.min(1, dt * 12);
      target.x += (player.pos.x - target.x) * near;
      target.y += (player.pos.y + HEIGHT - target.y) * near;
      target.z += (player.pos.z - target.z) * near;
    },
  };
}
