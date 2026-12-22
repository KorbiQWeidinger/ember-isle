// How the player moves: walking and running where the stick points, turning, jumping and falling.
// The game and the gallery share it, so she feels the same in both.
import * as THREE from "three";

// m, by form; the fox is longer than wide, so keep the nose out of walls
export const RADIUS = { hero: 0.28, fox: 0.4, golem: 0.85, elder: 0.3, innkeeper: 0.32 };
// The jump: about 0.95 m high and 0.7 s long; she falls faster than she rises.
const JUMP_SPEED = 5.3;
const GRAVITY = 14.8;
const FALL = 1.25;
const JUMP_MEMORY = 0.13; // s a press just before landing still counts

/** shifter: from createShapeshifter(). start: { x, z, heading }. */
export function createPlayer(shifter, start) {
  const pos = new THREE.Vector3(start.x, 0, start.z);
  let rise = 0; // m/s upwards
  let wantsJump = 0;

  return {
    pos,
    heading: start.heading,
    speed: 0,
    turnRate: 0,
    airborne: false,
    get radius() {
      return RADIUS[shifter.form];
    },

    /** at: { x, z, heading }. */
    place(at) {
      pos.set(at.x, 0, at.z);
      this.heading = at.heading;
      this.speed = 0;
    },

    /** Ends whatever she was doing, in the air or on the ground. */
    stop() {
      if (this.airborne) shifter.current.land();
      this.airborne = false;
      wantsJump = 0;
      this.speed = 0;
    },

    /** input: from controls.read(), relative to where the camera looks. lunge: speed of a blow, or null. */
    walk(dt, input, cameraYaw, { lunge = null, minSpeed = shifter.minSpeed } = {}) {
      const { walkSpeed, runSpeed } = shifter.current;
      const mag = lunge === null ? Math.min(1, Math.hypot(input.x, input.y)) : 0;
      let targetSpeed = 0;
      if (mag > 0.08) {
        const fwdX = -Math.sin(cameraYaw);
        const fwdZ = -Math.cos(cameraYaw);
        const wx = fwdX * -input.y + -fwdZ * input.x;
        const wz = fwdZ * -input.y + fwdX * input.x;
        const want = Math.atan2(wx, wz);
        let diff = want - this.heading;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        const step = diff * Math.min(1, dt * 10);
        this.heading += step;
        this.turnRate = step / dt;
        targetSpeed = mag > 0.85 || input.run ? runSpeed * mag : walkSpeed * Math.min(1, mag / 0.85);
      } else {
        this.turnRate *= 0.8;
      }
      if (lunge !== null) targetSpeed = lunge;
      this.speed += (targetSpeed - this.speed) * Math.min(1, dt * (lunge === null ? 7 : 22));
      this.speed = Math.max(this.speed, minSpeed);
      pos.x += Math.sin(this.heading) * this.speed * dt;
      pos.z += Math.cos(this.heading) * this.speed * dt;
    },

    /** ground: height below her. Only a form that has a jump() can jump; the change of form is a leap of its own. */
    jumpOrFall(dt, pressed, free, ground) {
      const jumper = shifter.current;
      wantsJump = pressed ? JUMP_MEMORY : wantsJump - dt;
      if (wantsJump > 0 && !this.airborne && free && jumper.jump) {
        wantsJump = 0;
        this.airborne = true;
        rise = JUMP_SPEED;
        jumper.jump();
      }
      if (this.airborne) {
        const g = GRAVITY * (rise < 0 ? FALL : 1);
        pos.y += rise * dt - 0.5 * g * dt * dt;
        rise -= g * dt;
        if (rise < 0 && pos.y <= ground) {
          this.airborne = false;
          pos.y = ground;
          jumper.land();
        }
      } else {
        pos.y += (ground - pos.y) * Math.min(1, dt * 12);
      }
    },
  };
}
