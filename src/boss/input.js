// What the player wants, from a controller, keyboard with mouse, or two thumbs. Nothing is drawn for it.
// Controller: left stick runs, right stick looks, A jumps (again in the air: change form), X or RB strikes, LT or LB shield, Y changes form.
// Keyboard: WASD, mouse looks, Space jumps, left button or J strikes, right button or Shift shield, F changes form, Esc pauses.
// Touch: left half runs. Right half: drag looks, tap strikes, flick up jumps (again in the air: change form), hold is the shield.
import { createGamepad } from "../gamepad.js";

const RADIUS = 52; // px from where the thumb landed to full speed
const STILL = 24; // px a thumb may wander and still count as held
const FLICK = 22; // px upwards
const STEEP = 0.55; // of the way sideways it has to go up as well: about 60 degrees from upright still count
const DECIDE = 190; // ms in which a movement can still turn out to be a flick
const HOLD = 260; // ms until a resting thumb raises the shield

export function createInput(el) {
  const gamepad = createGamepad();
  const keys = new Set();
  const pressed = new Set(); // since the last read
  let stick = null;
  let look = null; // the right thumb
  let turn = 0;
  let tilt = 0;
  let mouseShield = false;
  let looked = 0; // s since the player last turned the camera
  let device = matchMedia("(pointer: coarse)").matches ? "touch" : "keyboard";

  el.addEventListener("contextmenu", (e) => e.preventDefault());
  el.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") {
      device = "keyboard";
      if (document.pointerLockElement !== el) el.requestPointerLock?.()?.catch?.(() => {});
      if (e.button === 0) pressed.add("strike");
      if (e.button === 2) mouseShield = true;
      return;
    }
    device = "touch";
    el.setPointerCapture(e.pointerId);
    if (e.clientX < innerWidth / 2 && !stick) stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 };
    else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, moved: 0, mode: "open" };
  });
  el.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse") {
      if (document.pointerLockElement !== el) return;
      turn += e.movementX * 0.0028;
      tilt += e.movementY * 0.002;
      looked = 0;
      return;
    }
    if (e.pointerId === stick?.id) {
      let dx = e.clientX - stick.x0;
      let dy = e.clientY - stick.y0;
      const d = Math.hypot(dx, dy);
      if (d > RADIUS) {
        // The starting point follows the thumb.
        stick.x0 += (dx / d) * (d - RADIUS);
        stick.y0 += (dy / d) * (d - RADIUS);
        dx *= RADIUS / d;
        dy *= RADIUS / d;
      }
      stick.x = dx / RADIUS;
      stick.y = dy / RADIUS;
    } else if (e.pointerId === look?.id) {
      const up = look.y0 - e.clientY;
      look.moved = Math.max(look.moved, Math.hypot(e.clientX - look.x0, up));
      if (look.mode === "open") {
        const quick = e.timeStamp - look.t0 < DECIDE;
        const flick = up > Math.abs(e.clientX - look.x0) * STEEP;
        if (quick && up > FLICK && flick) {
          look.mode = "done";
          pressed.add("jump");
        } else if (look.moved > STILL && (!quick || (!flick && look.moved > STILL * 2))) look.mode = "look";
      }
      if (look.mode === "look") {
        turn += (e.clientX - look.x) * 0.008;
        tilt += (e.clientY - look.y) * 0.005;
        looked = 0;
      }
      look.x = e.clientX;
      look.y = e.clientY;
    }
  });
  const end = (e) => {
    if (e.pointerType === "mouse") {
      if (e.button === 2 || e.type !== "pointerup") mouseShield = false;
      return;
    }
    if (e.pointerId === stick?.id) stick = null;
    if (e.pointerId === look?.id) {
      if (e.type === "pointerup" && look.mode === "open" && e.timeStamp - look.t0 < HOLD) {
        if (look.moved <= STILL) pressed.add("strike");
      }
      look = null;
    }
  };
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(type, end);

  const KEYS = { Space: "jump", KeyJ: "strike", KeyF: "change", KeyY: "change", Escape: "pause", KeyP: "pause", Enter: "accept" };
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    device = "keyboard";
    if (!e.repeat && KEYS[e.code]) pressed.add(KEYS[e.code]);
    if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
    keys.add(e.code);
  });
  addEventListener("keyup", (e) => keys.delete(e.code));
  addEventListener("blur", () => (keys.clear(), (mouseShield = false)));
  // Leaving the mouse lock is how a browser answers Escape.
  document.addEventListener("pointerlockchange", () => document.pointerLockElement !== el && device === "keyboard" && pressed.add("pause"));

  const down = (...codes) => codes.some((code) => keys.has(code));
  return {
    get device() {
      return device;
    },
    rumble: gamepad.rumble,
    /** x and y: where to, y towards the camera. turn and tilt: of the camera, in radians. looking: the player steers the camera. */
    read(dt) {
      const pad = gamepad.read(dt);
      if (pad.used) device = "pad";
      let x = down("KeyD", "ArrowRight") - down("KeyA", "ArrowLeft");
      let y = down("KeyS", "ArrowDown") - down("KeyW", "ArrowUp");
      if (x && y) {
        x *= Math.SQRT1_2;
        y *= Math.SQRT1_2;
      }
      if (!x && !y) ({ x, y } = stick ?? pad);
      if (look?.mode === "open" && look.moved <= STILL && performance.now() - look.t0 > HOLD) look.mode = "shield";
      looked += dt;
      const has = (name, ...buttons) => pressed.has(name) || buttons.some((b) => pad.pressed.has(b));
      const out = {
        x, y,
        turn: turn + pad.look,
        tilt: tilt + pad.tilt,
        looking: looked < 1.2 || pad.looking,
        jump: has("jump", "A"),
        strike: has("strike", "X", "RB", "RT"),
        change: has("change", "Y"),
        shield: mouseShield || down("ShiftLeft", "ShiftRight", "KeyK") || look?.mode === "shield" || pad.held.has("LT") || pad.held.has("LB"),
        pause: has("pause", "Menu"),
        accept: has("accept", "A") || pressed.has("jump") || pressed.has("strike"),
        any: pressed.size > 0 || pad.pressed.size > 0,
      };
      pressed.clear();
      turn = tilt = 0;
      return out;
    },
  };
}
