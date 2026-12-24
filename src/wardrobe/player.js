// How she moves about: walking and running where the stick points, crouching and jumping. From the old game's player.js; here the
// jump's height is part of the animation, and the steps keep pace with the ground.
const WALK = 1.1; // m/s
const RUN = 3.5;
const CROUCH = 0.8;
// m/s at which the feet of a clip stand still on the ground
const STRIDE = { walk: 1, run: 3.53, crouch: 1.06 };
const RUNS = 1.7; // m/s from which she runs
const JUMP = { from: 0.3, to: 1.3 }; // s of the clip: from the bend of the knees to standing up again
const JUMP_MEMORY = 0.2; // s a press just before landing still counts

/** ground(x, z): height of the floor. keepInside(position): moves it back into the room. */
export function createPlayer(character, { ground, keepInside }) {
  const pos = character.root.position;
  let wantsJump = 0;
  let crouched = false;

  return {
    pos,
    heading: 0,
    speed: 0,
    get airborne() {
      return character.move === "jump";
    },

    /** Stands still, for the menu. */
    stop() {
      this.speed = 0;
      wantsJump = 0;
      crouched = false;
      character.move = "idle";
    },

    /** input: from controls.read(), relative to where the camera looks. */
    update(dt, input, cameraYaw) {
      if (input.crouch) crouched = !crouched;
      const push = Math.min(1, Math.hypot(input.x, input.y));
      let wanted = 0;
      if (push > 0.08) {
        const [sin, cos] = [Math.sin(cameraYaw), Math.cos(cameraYaw)];
        const want = Math.atan2(sin * input.y + cos * input.x, cos * input.y - sin * input.x);
        const turn = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
        this.heading += turn * Math.min(1, dt * 10);
        const runs = push > 0.85 || input.run;
        wanted = crouched ? CROUCH * push : runs ? RUN * push : WALK * Math.min(1, push / 0.8);
      }
      this.speed += (wanted - this.speed) * Math.min(1, dt * 7);
      if (!wanted && this.speed < 0.05) this.speed = 0;
      pos.x += Math.sin(this.heading) * this.speed * dt;
      pos.z += Math.cos(this.heading) * this.speed * dt;
      keepInside(pos);
      pos.y += (ground(pos.x, pos.z) - pos.y) * Math.min(1, dt * 12);
      character.root.rotation.y = this.heading;

      wantsJump = input.jump ? JUMP_MEMORY : wantsJump - dt;
      if (this.airborne && character.actions.jump.time < JUMP.to) return;
      if (wantsJump > 0) {
        wantsJump = 0;
        crouched = false;
        character.move = "jump";
        character.actions.jump.time = JUMP.from;
        return;
      }
      if (crouched) character.move = "crouch";
      else if (this.speed > RUNS) character.move = "run";
      else character.move = this.speed > 0.15 ? "walk" : "idle";
      const { walk, run, crouch } = character.actions;
      walk.timeScale = Math.min(Math.max(this.speed / STRIDE.walk, 0.6), 2.2);
      run.timeScale = Math.max(this.speed / STRIDE.run, 0.5);
      crouch.timeScale = this.speed / STRIDE.crouch; // standing still she holds the pose
    },
  };
}
