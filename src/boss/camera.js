// The camera behind her. In a fight it swings so that she and her enemy are both in the picture; in scenes it is led by the story.
import * as THREE from "three";

const { clamp, lerp } = THREE.MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const near = (rate, dt) => 1 - Math.exp(-rate * dt);

/** How it follows her when nobody fights, the same in the whole game. */
export const BEHIND = { hero: 4.1, fox: 3.9, slim: 1.15, turn: 0.9, tilt: 0.5, reach: 2 };

/**
 * Swings the camera so that she and her enemy are both in the picture, the same in the whole game. Returns swing(dt, now): now with
 * target: where it looks, dist, yaw, pitch, and far and high as they are without an enemy. That returns { far, mix, high, yaw, pitch },
 * mix: how far from her to the enemy the middle of the picture lies.
 */
export function createSwing(camera, place) {
  const trial = new THREE.Vector3();
  const SIDES = [0.22, -0.22, 0.6, -0.6, 1, -1];
  const SLIM = [0.22, -0.22, 0.5, -0.5]; // upright the enemy would leave the picture; the camera climbs instead
  let side = 0.22; // over which shoulder, rad
  return (dt, { player, foe, target, dist, yaw, pitch, far, high, looking }) => {
    const dx = foe.pos.x - player.pos.x;
    const dz = foe.pos.z - player.pos.z;
    const apart = Math.hypot(dx, dz);
    far = lerp(far, 4.4 + foe.high * 0.75, 1) + clamp(apart - 4, 0, 6) * 0.22;
    let mix = foe.aloft ? 0.3 : clamp(1.7 / Math.max(apart, 1.7), 0.14, 0.3);
    if (camera.aspect < 1) {
      mix = Math.max(mix, 0.3); // a narrow picture: she and it share the middle
      far += 0.8;
    }
    far += mix * apart * 0.5; // she stays as far from the lower edge as when they are close
    high += foe.high * 0.14 + (foe.flying ? 1.1 : 0);
    if (foe.flying) far += 2.8; // room for both, one above the other
    if (!looking) {
      // Slowly over her shoulder towards the enemy, faster when it would leave the picture
      // With a wall behind her it goes to the side instead of climbing up
      const behind = Math.atan2(-dx, -dz);
      const cost = (s) => {
        const a = behind + s;
        trial.set(target.x + Math.sin(a) * dist * 0.95, target.y + Math.sin(pitch) * dist, target.z + Math.cos(a) * dist * 0.95);
        const fire = place.bowls.some((b) => Math.hypot(trial.x - b.x, trial.z - b.z) < 1.9) ? 1 : 0; // nor behind a fire bowl
        // nor with one between it and her
        const over = place.bowls.some((b) => {
          const along = clamp(((b.x - player.pos.x) * (trial.x - player.pos.x) + (b.z - player.pos.z) * (trial.z - player.pos.z)) / (dist * dist), 0, 1);
          return Math.hypot(player.pos.x + (trial.x - player.pos.x) * along - b.x, player.pos.z + (trial.z - player.pos.z) * along - b.z) < 1.1;
        }) ? 0.7 : 0;
        return fire + over + (1 - place.clearView(target, trial, true)) * 2.2 + Math.abs(s) * 0.6 + Math.abs(wrap(a - yaw)) * 0.2;
      };
      const best = (camera.aspect < 1 ? SLIM : SIDES).reduce((a, b) => (cost(b) < cost(a) ? b : a));
      if (cost(best) < cost(side) - 0.2) side = best;
      const slim = camera.aspect < 1; // upright, the picture ends 14 degrees beside its middle
      const off = wrap(behind + (slim && Math.abs(side) < 0.3 ? side * 0.4 : side) - yaw);
      if (apart > 1.6) yaw += off * near(foe.aloft ? 6 : slim ? 4 : Math.abs(off) > 0.6 ? 2.6 : 1.1, dt);
      pitch += ((foe.flying ? 0.02 : 0.24 - foe.high * 0.012) - pitch) * near(foe.flying ? 2 : 0.8, dt); // from below one sees that it flies
    }
    return { far, mix, high, yaw, pitch };
  };
}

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
  let climb = 0; // m up a wall behind it
  let wide = 0; // degrees added to the view while the enemy flies
  let time = 0;
  let scene = null; // { from, at, fov } while the story leads
  let lead = 0; // 0 behind her, 1 where the story wants it
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const normal = () => (camera.aspect < 1 ? 58 : 46);
  let tip = 0; // rad upwards, for the same reason
  let pan = 0; // rad to the right, towards an enemy beside the picture
  const spot = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const swing = createSwing(camera, place);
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
      let far = BEHIND[player.form];
      let mix = 0;
      let high = player.form === "fox" ? 0.75 : 1.0;
      if (foe && fight) {
        ({ far, mix, high, yaw, pitch } = swing(dt, { player, foe, target, dist, yaw, pitch, far, high, looking: input.looking }));
      } else if (!input.looking && player.speed > 0.5) {
        yaw += wrap(player.heading + Math.PI - yaw) * near(BEHIND.turn, dt) * Math.min(1, player.speed / 4);
        pitch += (0.2 - pitch) * near(BEHIND.tilt, dt);
      }
      if (camera.aspect < 1) far *= BEHIND.slim;
      dist += (far - dist) * near(BEHIND.reach, dt);
      want.set(player.pos.x, player.pos.y * 0.55 + high, player.pos.z);
      if (foe && fight) {
        want.x += (foe.pos.x - want.x) * mix;
        want.z += (foe.pos.z - want.z) * mix;
      }
      target.x += (want.x - target.x) * near(9, dt);
      target.z += (want.z - target.z) * near(9, dt);
      target.y += (want.y - target.y) * near(6, dt);
      seat.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(target);
      const clear = place.clearView(target, seat, true);
      short += (clear - short) * near(clear < short ? 18 : 3, dt);
      if (short < 0.999) {
        seat.lerpVectors(target, seat, short);
        seat.y += (1 - short) * 0.7; // looks over her when it stands with its back to a wall
      }
      // In a fight it climbs up the wall instead of coming so close that it sees neither of the two
      const flat = Math.hypot(seat.x - target.x, seat.z - target.z);
      const steep = target.y + flat * (foe?.flying ? 0.3 : 0.75) - seat.y; // not so high that only the tops of their heads are left
      const rise = foe && fight ? Math.max(0, Math.min(steep, target.y + Math.sqrt(Math.max(0, (dist * 0.85) ** 2 - flat * flat)) - seat.y)) : 0;
      climb += (rise - climb) * near(rise > climb ? 5 : 2.5, dt);
      seat.y += climb;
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
        const up = Math.atan2(foe.pos.y + 5 - seat.y, Math.max(Math.hypot(seat.x - foe.pos.x, seat.z - foe.pos.z), 1));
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
        // She stays between the left and right edge, and as far as that allows her enemy does too
        camera.position.copy(seat);
        camera.lookAt(aim);
        camera.updateMatrixWorld();
        const up = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const half = Math.atan(up * camera.aspect);
        const beside = (who, high) => {
          spot.set(who.pos.x, who.pos.y + high, who.pos.z).applyMatrix4(camera.matrixWorldInverse);
          return Math.atan2(spot.x, Math.max(-spot.z, 0.3));
        };
        const her = beside(player, 0.7);
        const it = beside(foe, foe.flying ? 3.6 : foe.high * 0.55);
        const wish = clamp(it, -half * 0.7, half * 0.7);
        pan += (it - wish - pan) * near(7, dt);
        const swing = clamp(pan, her - half * 0.74, her + half * 0.74);
        if (Math.abs(swing) > 1e-4) {
          // Turned round the camera's own upright axis, so that it is right from high above as well
          spot.subVectors(aim, seat).applyAxisAngle(axis.setFromMatrixColumn(camera.matrixWorld, 1), -swing);
          aim.copy(seat).add(spot);
        }
        // The same up and down: her feet, then as much of it as fits
        camera.lookAt(aim);
        camera.updateMatrixWorld();
        const height = (who, high) => {
          spot.set(who.pos.x, who.pos.y + high, who.pos.z).applyMatrix4(camera.matrixWorldInverse);
          return Math.atan2(spot.y, Math.max(-spot.z, 0.3));
        };
        const tall = Math.atan(up);
        const feet = height(player, 0);
        const head = height(foe, foe.flying ? 5.2 : foe.high);
        const nod = Math.min(Math.max(0, head - tall * 0.92), Math.max(0, feet + tall * 0.9)) + Math.min(0, feet + tall * 0.9);
        tip += (nod - tip) * near(9, dt);
        if (Math.abs(tip) > 1e-4) {
          spot.subVectors(aim, seat).applyAxisAngle(axis.setFromMatrixColumn(camera.matrixWorld, 0), tip);
          aim.copy(seat).add(spot);
        }
      } else pan = tip = 0;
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
