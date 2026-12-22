// The player's side of a fight: attacks, health, and starting again after a defeat.
// A form can fight if it has attack(step): it plays its clip and returns the move as
//   { hit, length, next, reach, damage, speed, until }
// hit: s until the blow lands, next: s until another attack may follow, speed: m/s she lunges forward `until` s.
import * as THREE from "three";

export const HEALTH = 5;
const MEMORY = 0.25; // s a press before it is possible still counts
const AIM = 4; // m within which she turns to the enemy by herself
const COMBO = 0.45; // s after `next` in which the following blow continues the combo
const HEAL_AFTER = 12; // s without a fight before she starts to recover
const HEAL_EVERY = 4;
const DEFEAT = 3.2; // s from the last blow until she starts again

const { smoothstep } = THREE.MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** onLand(at, full): a blow has landed; full = it got through. onRestart(): put her back at the start. */
export function createFight({ player, shifter, onLand, onRestart }) {
  const veil = document.createElement("div");
  veil.style.cssText = "position:fixed;inset:0;background:#1a120c;opacity:0;pointer-events:none;z-index:4";
  document.body.append(veil);

  let health = HEALTH;
  let wants = 0;
  let move = null; // the attack she is in, with its time
  let step = 0;
  let peace = 0;
  let defeat = -1; // s since her last health went
  const at = new THREE.Vector3();

  return {
    get health() {
      return health;
    },
    /** 0 unhurt, 1 defeated. */
    get wounds() {
      return 1 - health / HEALTH;
    },
    get busy() {
      return move !== null;
    },
    get defeated() {
      return defeat >= 0;
    },
    /** Unhurt, and no fight going on. */
    reset() {
      health = HEALTH;
      wants = peace = 0;
      move = null;
      defeat = -1;
      veil.style.opacity = 0;
    },
    /** Takes a hit. Returns true if it was the last she could take. */
    hurt() {
      move = null;
      wants = 0;
      peace = 0;
      health = Math.max(0, health - 1);
      if (health === 0) defeat = 0;
      return health === 0;
    },
    /** Returns the speed the lunge gives her, or null when she moves as usual. */
    update(dt, pressed, free, enemy) {
      if (defeat >= 0) {
        const before = defeat;
        defeat += dt;
        veil.style.opacity = smoothstep(defeat, 1.9, 2.9) * (1 - smoothstep(defeat, DEFEAT + 0.2, DEFEAT + 1));
        if (before < DEFEAT && defeat >= DEFEAT) {
          health = HEALTH;
          onRestart();
        }
        if (defeat > DEFEAT + 1) defeat = -1;
        return null;
      }
      peace = enemy?.engaged ? 0 : peace + dt;
      if (health < HEALTH && peace > HEAL_AFTER) {
        peace -= HEAL_EVERY;
        health++;
      }
      wants = pressed ? MEMORY : wants - dt;
      if (!free) move = null;
      if (move) move.time += dt;
      const ready = !move || move.time >= move.next;
      if (wants > 0 && free && ready && shifter.current.attack) {
        step = move && move.time < move.next + COMBO ? step + 1 : 0;
        wants = 0;
        move = { ...shifter.current.attack(step), time: 0, landed: false };
      }
      if (!move) return null;

      if (enemy?.alive && move.time < move.hit) {
        const dx = enemy.pos.x - player.pos.x;
        const dz = enemy.pos.z - player.pos.z;
        const off = wrap(Math.atan2(dx, dz) - player.heading);
        if (Math.hypot(dx, dz) < AIM && Math.abs(off) < 1.9) player.heading += off * Math.min(1, dt * 14);
      }
      if (!move.landed && move.time >= move.hit) {
        move.landed = true;
        if (enemy?.inReach(player.pos, player.heading, move.reach)) {
          // on his skin, on the side she stands
          const dx = player.pos.x - enemy.pos.x;
          const dz = player.pos.z - enemy.pos.z;
          const d = Math.hypot(dx, dz) || 1;
          at.set(enemy.pos.x + (dx / d) * 0.5, player.pos.y + (shifter.form === "fox" ? 0.8 : 1.15), enemy.pos.z + (dz / d) * 0.5);
          const full = enemy.open;
          enemy.hurt(move.damage, at);
          onLand(at, full);
        }
      }
      const speed = move.time < move.until ? move.speed : 0;
      if (move.time >= move.length) move = null;
      return speed;
    },
  };
}
