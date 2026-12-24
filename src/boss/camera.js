// The camera behind her. In a fight it swings so that she and her enemy are both in the picture; in scenes it is led by the story.
import * as THREE from "three";

const { clamp, lerp } = THREE.MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const near = (rate, dt) => 1 - Math.exp(-rate * dt);

export function createCamera(camera, place) {
  const target = new THREE.Vector3(0, 0.9, 20);
  const seat = new THREE.Vector3();
  const want = new THREE.Vector3();
  const aim = new THREE.Vector3();
  let yaw = 0;
  let pitch = 0.2;
  let dist = 4.4;
  let short = 1; // how much of the way back is free
  let raise = 0;
  let trauma = 0;
  let over = 0; // m higher, to see her behind a fire bowl
  let wide = 0; // degrees added to the view while the enemy flies
  let time = 0;
  let scene = null; // { from, at, fov } while the story leads
  let side = 0.22; // over which shoulder, rad
  let lead = 0; // 0 behind her, 1 where the story wants it
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const normal = () => (camera.aspect < 1 ? 58 : 46);
  const trial = new THREE.Vector3();
  const SIDES = [0.22, -0.22, 0.6, -0.6, 1, -1];
  const led = { from: new THREE.Vector3(), at: new THREE.Vector3() };

  return {
    get yaw() {
      return yaw;
    },
    /** Behind her at once. */
    place(player, turn = player.heading + Math.PI) {
      yaw = turn;
      pitch = 0.2;
      target.set(player.pos.x, 0.95, player.pos.z);
      lead = 0;
      scene = null;
    },
    /** The story shows something: from and at are points in the world. null gives the camera back. cut: at once. */
    show(next, cut = false) {
      if (next && (cut || !scene)) {
        if (cut) {
          led.from.copy(next.from);
          led.at.copy(next.at);
          lead = 1;
        } else {
          led.from.copy(camera.position);
          camera.getWorldDirection(aim);
          led.at.copy(camera.position).addScaledVector(aim, 5);
          lead = 1;
        }
      }
      scene = next;
    },
    shake(power, at) {
      const far = at ? Math.hypot(at.x - target.x, (at.z ?? 0) - target.z) : 0;
      trauma = Math.min(1, trauma + power * clamp(1.4 - far / 12, 0.15, 1));
    },
    update(dt, { player, foe, input, fight }) {
      time += dt;
      yaw -= input.turn;
      pitch = clamp(pitch + input.tilt, -0.05, 0.95);
      let far = player.form === "fox" ? 3.9 : 4.1;
      let mix = 0;
      let high = player.form === "fox" ? 0.75 : 1.0;
      if (foe && fight) {
        const dx = foe.pos.x - player.pos.x;
        const dz = foe.pos.z - player.pos.z;
        const apart = Math.hypot(dx, dz);
        far = lerp(far, 4.4 + foe.high * 0.75, 1) + clamp(apart - 4, 0, 6) * 0.22;
        mix = foe.aloft ? 0.3 : clamp(1.7 / Math.max(apart, 1.7), 0.14, 0.3);
        far += mix * apart * 0.5; // she stays as far from the lower edge as when they are close
        high += foe.high * 0.14 + (foe.flying ? 1.1 : 0);
        if (foe.flying) far += 2.8; // room for both, one above the other
        if (!input.looking) {
          // Slowly over her shoulder towards the enemy, faster when it would leave the picture
          // With a wall behind her it goes to the side instead of climbing up
          const behind = Math.atan2(-dx, -dz);
          const cost = (s) => {
            const a = behind + s;
            trial.set(target.x + Math.sin(a) * dist * 0.95, 0, target.z + Math.cos(a) * dist * 0.95);
            const fire = place.bowls.some((b) => Math.hypot(trial.x - b.x, trial.z - b.z) < 1.9) ? 1 : 0; // nor behind a fire bowl
            return fire + (1 - place.clearView(target, trial)) * 2.2 + Math.abs(s) * 0.6 + Math.abs(wrap(a - yaw)) * 0.2;
          };
          const best = SIDES.reduce((a, b) => (cost(b) < cost(a) ? b : a));
          if (cost(best) < cost(side) - 0.2) side = best;
          const off = wrap(behind + side - yaw);
          if (apart > 1.6) yaw += off * near(foe.aloft ? 6 : Math.abs(off) > 0.6 ? 2.6 : 1.1, dt);
          pitch += (0.24 - foe.high * 0.012 - pitch) * near(0.8, dt);
        }
      } else if (!input.looking && player.speed > 0.5) {
        yaw += wrap(player.heading + Math.PI - yaw) * near(0.9, dt) * Math.min(1, player.speed / 4);
        pitch += (0.2 - pitch) * near(0.5, dt);
      }
      if (camera.aspect < 1) far *= 1.15;
      dist += (far - dist) * near(2, dt);
      want.set(player.pos.x, player.pos.y * 0.55 + high, player.pos.z);
      if (foe && fight) {
        want.x += (foe.pos.x - want.x) * mix;
        want.z += (foe.pos.z - want.z) * mix;
      }
      target.x += (want.x - target.x) * near(9, dt);
      target.z += (want.z - target.z) * near(9, dt);
      target.y += (want.y - target.y) * near(6, dt);
      seat.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(target);
      const clear = place.clearView(target, seat);
      short += (clear - short) * near(clear < short ? 18 : 3, dt);
      if (short < 0.999) {
        seat.lerpVectors(target, seat, short);
        seat.y += (1 - short) * 0.7; // looks over her when it stands with its back to a wall
      }
      // Over a fire, not through it
      for (const bowl of place.bowls) seat.y += 1.5 * (1 - THREE.MathUtils.smoothstep(Math.hypot(seat.x - bowl.x, seat.z - bowl.z), 0.8, 2.6)) * clamp(2.6 - seat.y, 0, 1);
      // A bowl between it and her: high enough to see her over the flames
      let need = 0;
      const [sx, sz] = [seat.x - player.pos.x, seat.z - player.pos.z];
      const long = Math.max(sx * sx + sz * sz, 0.01);
      for (const bowl of place.bowls) {
        const along = ((bowl.x - player.pos.x) * sx + (bowl.z - player.pos.z) * sz) / long;
        if (along < 0.12 || along > 1) continue;
        const beside = Math.hypot(player.pos.x + sx * along - bowl.x, player.pos.z + sz * along - bowl.z);
        const eye = 0.9 + (2.1 - 0.9) / along; // from her chest over the tips of the flames
        need = Math.max(need, Math.min(eye - seat.y, 2.6) * (1 - THREE.MathUtils.smoothstep(beside, 0.7, 1.5)));
      }
      over += (need - over) * near(5, dt);
      seat.y = Math.max(seat.y + over, 0.25);

      if (scene) {
        const k = near(scene.rate ?? 1.6, dt);
        led.from.lerp(scene.from, k);
        led.at.lerp(scene.at, k);
        lead = Math.min(1, lead + dt * 1.2);
      } else lead = Math.max(0, lead - dt * 1.1);
      const k = lead * lead * (3 - 2 * lead);
      camera.position.lerpVectors(seat, led.from, k);
      // A tall enemy close by: the look goes up so that his head stays in the picture
      const lift = foe && fight && !foe.flying ? foe.high * 0.18 * clamp(1.4 - Math.hypot(foe.pos.x - target.x, foe.pos.z - target.z) / 9, 0, 1) : 0;
      raise += (lift - raise) * near(3, dt);
      let look = target.y + raise;
      // An enemy in the air: a wider view, so that he and she both fit
      let more = 0;
      if (foe && fight && foe.flying) {
        const up = Math.atan2(foe.pos.y + 4.2 - seat.y, Math.max(Math.hypot(seat.x - foe.pos.x, seat.z - foe.pos.z), 1));
        const down = Math.atan2(player.pos.y - seat.y, Math.max(Math.hypot(seat.x - player.pos.x, seat.z - player.pos.z), 0.3));
        // (its clips fly 3 m above the place where it is)
        more = clamp(THREE.MathUtils.radToDeg(up - down) * 1.12 - normal(), 0, 28);
        look = seat.y + Math.tan(clamp((up + down) / 2, -1, 0.6)) * Math.max(Math.hypot(seat.x - target.x, seat.z - target.z), 0.3);
      }
      wide += (more - wide) * near(4.5, dt);
      const fov = normal() + wide * (1 - k);
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      if (foe && fight) {
        // Whatever the enemy does, she herself stays above the lower edge of the picture, unless that would show nothing but the floor
        const ground = Math.max(Math.hypot(seat.x - target.x, seat.z - target.z), 0.3);
        const her = Math.max(Math.hypot(seat.x - player.pos.x, seat.z - player.pos.z), 0.3);
        const lowest = Math.atan2(seat.y - player.pos.y - 0.25, her) - THREE.MathUtils.degToRad(camera.fov / 2) * 0.86;
        look = Math.min(look, seat.y - Math.tan(clamp(lowest, -1.2, foe.flying ? 1.2 : 0.45)) * ground);
      }
      aim.set(target.x, look, target.z);
      if (foe && fight) {
        // She stays between the left and right edge as well, which is close on an upright phone
        const to = Math.atan2(aim.x - seat.x, aim.z - seat.z);
        const off = wrap(Math.atan2(player.pos.x - seat.x, player.pos.z - seat.z) - to);
        const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect) * 0.72;
        if (Math.abs(off) > half) {
          const a = to + off - Math.sign(off) * half;
          const d = Math.hypot(aim.x - seat.x, aim.z - seat.z);
          aim.x = seat.x + Math.sin(a) * d;
          aim.z = seat.z + Math.cos(a) * d;
        }
      }
      aim.lerp(led.at, k);
      camera.lookAt(aim);
      if (trauma > 0) {
        const s = trauma * trauma * (still.matches ? 0 : 1);
        camera.position.x += s * 0.2 * Math.sin(time * 61);
        camera.position.y += s * 0.24 * Math.sin(time * 73 + 1);
        camera.rotation.z += s * 0.03 * Math.sin(time * 53 + 2);
        trauma = Math.max(0, trauma - dt * 1.7);
      }
      camera.updateMatrixWorld();
    },
  };
}
