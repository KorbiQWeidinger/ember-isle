// What the player wants, from a controller, keyboard with mouse, or two thumbs. Nothing is drawn for it.
// Controller: left stick runs, right stick looks, A jumps (again in the air: change form), X or RB strikes, LT or LB shield, Y changes form,
//   the cross takes one of her four things. With the bow LT draws and X or RT shoots; X alone is a quick shot.
// Keyboard: WASD, mouse looks, Space jumps, left button or J strikes, right button or Shift shield, F changes form, 1 to 4 take a thing, Esc opens the menu.
// Touch: left half runs. Right half: drag looks, tap strikes, flick up jumps (again in the air: change form), hold is the shield. With the bow: hold draws and looks, lifting shoots, tap is a quick shot.
// A thumb that rests on the heroine herself opens the ring of her four things (src/items/ring.js); a tap on her strikes like any other.
import { createGamepad } from "../gamepad.js";

const RADIUS = 52; // px from where the thumb landed to full speed
const STILL = 24; // px a thumb may wander and still count as held
const FLICK = 22; // px upwards
const STEEP = 0.55; // of the way sideways it has to go up as well: about 60 degrees from upright still count
const DECIDE = 190; // ms in which a movement can still turn out to be a flick
const HOLD = 260; // ms until a resting thumb raises the shield
const REST = 350; // ms until one that rests on her opens the ring
const CALM = 12; // px it may wander meanwhile

/** ring: from src/items/ring.js. her(): where she is on the screen, { x, y, r } in px, or null while there is nothing to choose. */
export function createInput(el, { ring, her }) {
  const gamepad = createGamepad({ cross: false });
  const keys = new Set();
  const pressed = new Set(); // since the last read
  let stick = null;
  let look = null; // the right thumb
  let choosing = null; // the thumb that chooses a thing
  let resting = null; // a thumb that landed on her: { id, x0, y0, t0 }, until it moves or is lifted
  let nudged = false; // the stick has already moved the choice in the menu
  let turn = 0;
  let tilt = 0;
  let mouseShield = false;
  let aims = false; // the thumb that holds also looks: she has the bow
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
    if (ring.open) {
      if (choosing !== null) return;
      choosing = e.pointerId;
      return ring.touch(e.clientX, e.clientY);
    }
    const body = her();
    if (body && !resting && Math.hypot(e.clientX - body.x, e.clientY - body.y) < body.r) resting = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: e.timeStamp };
    if (e.clientX < innerWidth / 2 && !stick) stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 };
    else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, x1: e.clientX, y1: e.clientY, t1: e.timeStamp, moved: 0, mode: "open" };
  });
  el.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse") {
      if (document.pointerLockElement !== el) return;
      turn += e.movementX * 0.0028;
      tilt += e.movementY * 0.002;
      looked = 0;
      return;
    }
    if (e.pointerId === resting?.id && Math.hypot(e.clientX - resting.x0, e.clientY - resting.y0) > CALM) resting = null;
    if (e.pointerId === choosing) ring.move(e.clientX, e.clientY);
    else if (e.pointerId === stick?.id) {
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
      if (look.mode === "look" || (look.mode === "shield" && aims)) {
        turn += (e.clientX - look.x) * 0.008;
        tilt += (e.clientY - look.y) * 0.005;
        looked = 0;
      }
      if (Math.hypot(e.clientX - look.x1, e.clientY - look.y1) > CALM / 2) Object.assign(look, { x1: e.clientX, y1: e.clientY, t1: e.timeStamp });
      look.x = e.clientX;
      look.y = e.clientY;
    }
  });
  const end = (e) => {
    if (e.pointerType === "mouse") {
      if (e.button === 2 || e.type !== "pointerup") mouseShield = false;
      return;
    }
    if (e.pointerId === resting?.id) resting = null;
    if (e.pointerId === choosing) {
      choosing = null;
      if (e.type === "pointerup") ring.release();
      else ring.cancel();
      return;
    }
    if (e.pointerId === stick?.id) stick = null;
    if (e.pointerId === look?.id) {
      if (e.type === "pointerup" && look.mode === "open" && e.timeStamp - look.t0 < HOLD) {
        if (look.moved <= STILL) pressed.add("strike");
      }
      if (e.type === "pointerup" && look.mode === "shield") pressed.add("loose");
      look = null;
    }
  };
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(type, end);

  /** A thumb has rested on her long enough: it chooses now, and does nothing else any more. */
  function rest() {
    if (!resting || performance.now() - resting.t0 < REST) return;
    const { id, x0, y0 } = resting;
    resting = null;
    const body = her();
    if (!body || ring.open) return;
    if (stick?.id === id) stick = null;
    if (look?.id === id) look = null;
    choosing = id;
    ring.begin(body, x0, y0);
  }

  const KEYS = { Space: "jump", KeyJ: "strike", KeyF: "change", KeyY: "change", Escape: "pause", KeyP: "pause", Enter: "accept", Digit1: "up", Digit2: "right", Digit3: "down", Digit4: "left", KeyQ: "last", KeyE: "next", KeyR: "move" };
  const WAYS = ["up", "right", "down", "left"];
  const ARROWS = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    device = "keyboard";
    if (!e.repeat && KEYS[e.code]) pressed.add(KEYS[e.code]);
    if (!e.repeat && e.code in ARROWS) pressed.add(`way${ARROWS[e.code]}`);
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
    set aims(on) {
      aims = on;
    },
    /** x and y: where to, y towards the camera. turn and tilt: of the camera, in radians. looking: the player steers the camera. */
    read(dt) {
      rest();
      const pad = gamepad.read(dt);
      if (pad.used) device = "pad";
      let x = down("KeyD", "ArrowRight") - down("KeyA", "ArrowLeft");
      let y = down("KeyS", "ArrowDown") - down("KeyW", "ArrowUp");
      if (x && y) {
        x *= Math.SQRT1_2;
        y *= Math.SQRT1_2;
      }
      if (!x && !y) ({ x, y } = stick ?? pad);
      if (look?.mode === "open" && look.moved <= STILL && performance.now() - look.t0 > HOLD && look.id !== resting?.id) look.mode = "shield";
      // With the bow she looks around first and draws as soon as the thumb rests
      if (aims && look?.mode === "look" && performance.now() - look.t1 > REST) look.mode = "shield";
      looked += dt;
      const has = (name, ...buttons) => pressed.has(name) || buttons.some((b) => pad.pressed.has(b));
      // One push of the stick is one step in the menu
      let way = [0, 1, 2, 3].find((i) => pressed.has(`way${i}`) || pressed.has(WAYS[i]) || pad.pressed.has(["Up", "Right", "Down", "Left"][i]));
      const push = Math.hypot(pad.x, pad.y);
      if (way === undefined && push > 0.6 && !nudged) way = Math.abs(pad.x) > Math.abs(pad.y) ? (pad.x > 0 ? 1 : 3) : pad.y < 0 ? 0 : 2;
      nudged = push > (nudged ? 0.35 : 0.6);
      const item = WAYS.findIndex((name, i) => has(name, ["Up", "Right", "Down", "Left"][i]));
      const out = {
        x, y,
        item: item < 0 ? null : item, // the direction whose thing she wants
        menu: { way, accept: has("accept", "A") || pressed.has("jump"), back: pad.pressed.has("B"), move: has("move", "X"), next: has("next", "RB"), last: has("last", "LB") },
        turn: turn + pad.look,
        tilt: tilt + pad.tilt,
        looking: looked < 1.2 || pad.looking,
        jump: has("jump", "A"),
        strike: has("strike", "X", "RB", "RT"),
        loose: pressed.has("loose"), // the thumb that held has been lifted: the arrow flies
        change: has("change", "Y"),
        shield: mouseShield || down("ShiftLeft", "ShiftRight", "KeyK") || look?.mode === "shield" || pad.held.has("LT") || pad.held.has("LB"),
        pause: has("pause", "Menu"),
        accept: has("accept", "A") || pressed.has("jump") || pressed.has("strike"),
        use: has("accept", "A") || ["jump", "strike", "next"].some((name) => pressed.has(name)), // what she stands before
        hold: down("Space", "Enter") || pad.held.has("A") || Boolean(stick || look), // for as long as something is held
        any: pressed.size > 0 || pad.pressed.size > 0,
      };
      pressed.clear();
      turn = tilt = 0;
      return out;
    },
  };
}
