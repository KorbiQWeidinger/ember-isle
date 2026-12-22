// The player against an enemy: her blows, being thrown to the ground, starting again, and what the camera and the
// controller feel of it. The game and the gallery share it. Attacks and wounds themselves are in fight.js.
import { Vector3 } from "three";
import { createFight } from "./fight.js";

const THROW = 5.2; // m/s at first
const GRACE = 1.3; // s on her feet again before anything can hit her

/**
 * cam: from createFollowCamera(). restartAt(): { x, z, heading } where she comes to after losing.
 * A form with flinch(dx, dz) is not thrown to the ground, except by the last blow.
 * onKnocked(last): she is thrown to the ground; last = it was the last blow she could take.
 */
export function createDuel({ player, shifter, cam, controls, restartAt, onKnocked }) {
  let down = 0; // s until she is up
  let safe = 0; // s until she can be hit again
  let slowMo = 0; // s of near standstill at the moment of a hit
  let trauma = 0; // camera shake, 0 to 1
  const thrown = new Vector3();
  const calmView = matchMedia("(prefers-reduced-motion: reduce)");

  const fight = createFight({
    player,
    shifter,
    onLand(where, full) {
      shifter.burst(where, full ? 22 : 7, full ? 2.2 : 1.2);
      slowMo = Math.max(slowMo, full ? 0.07 : 0.03);
      trauma = Math.min(1, trauma + (full ? 0.35 : 0.15));
      controls.rumble(full ? 0.6 : 0.25, full ? 140 : 70);
    },
    onRestart() {
      down = 0;
      safe = GRACE;
      shifter.current.standUp();
      place(restartAt());
    },
  });

  function place(at) {
    player.place(at);
    cam.place(at);
  }

  return {
    fight,
    place,
    /** Whom she fights: { pos, alive, engaged, open, inReach(), hurt(), leave() }, see golem.js. */
    enemy: null,
    get down() {
      return down > 0;
    },
    /** Nothing can touch her in the burning leap between her forms, or just after she got up. */
    get vulnerable() {
      return safe <= 0 && !shifter.busy;
    },
    /** An enemy has hit her, throwing her in this direction. */
    knockDown(dx, dz) {
      const { current } = shifter;
      if (current.flinch && fight.health > 1) {
        // Too heavy to fall
        fight.hurt();
        current.flinch(dx, dz);
        slowMo = 0.05;
        trauma = Math.min(1, trauma + 0.3);
        controls.rumble(0.7, 160);
        safe = 0.35;
        return;
      }
      player.stop();
      player.heading = Math.atan2(-dx, -dz); // she falls backwards, facing him
      thrown.set(dx, 0, dz).multiplyScalar(THROW);
      const last = fight.hurt();
      down = shifter.current.knockDown(last);
      if (last) {
        down = Infinity;
        this.enemy?.leave();
      }
      onKnocked?.(last);
      safe = down + GRACE;
      slowMo = 0.09;
      controls.rumble(1, 350);
    },
    shake(power) {
      trauma = Math.min(1, trauma + power);
    },
    /** Everything is as before any fight. */
    reset() {
      if (down > 0) shifter.current.standUp();
      down = safe = slowMo = trauma = 0;
      fight.reset();
    },

    // --- every frame, in this order ---
    /** Returns the time that passes in the world, which nearly stops when a blow lands. */
    tick(realDt, input) {
      const dt = slowMo > 0 ? realDt * 0.08 : realDt;
      slowMo -= realDt;
      down -= dt;
      safe -= dt;
      if (down > 0) Object.assign(input, { x: 0, y: 0, jump: false, transform: false, attack: false });
      return dt;
    },
    /** Returns the speed of her lunge, or null. Her wounds show as frost: there are no bars on the screen. */
    strike(dt, pressed) {
      shifter.chill = fight.wounds;
      return fight.update(dt, pressed, down <= 0 && !player.airborne && !shifter.busy, this.enemy);
    },
    /** Moves her on while she is thrown. */
    slide(dt) {
      if (down <= 0) return;
      player.pos.addScaledVector(thrown, dt);
      thrown.multiplyScalar(Math.exp(-dt * 1.8));
      if (down < 1.4) thrown.multiplyScalar(Math.exp(-dt * 14)); // she lies still
    },
    /** After the camera has been placed. */
    shakeCamera(camera, realDt, time) {
      if (trauma <= 0) return;
      const s = trauma * trauma * (calmView.matches ? 0 : 1);
      camera.position.x += s * 0.16 * Math.sin(time * 61);
      camera.position.y += s * 0.2 * Math.sin(time * 73 + 1);
      camera.rotation.z += s * 0.025 * Math.sin(time * 53 + 2);
      trauma = Math.max(0, trauma - realDt * 1.5);
    },
  };
}
