// Nothing is drawn while playing. All inputs work side by side.
// Touch: a thumb on the left half walks: drag from where it lands, further to run.
// One on the right half looks around by dragging, strikes with a tap, jumps by
// flicking up and changes form by holding still. Three fingers open the menu.
// Desktop: WASD / arrows to walk, Shift to run, right-drag to look
// (left-drag walks like the left thumb), left click or J to strike, Space to jump,
// F to change form, Esc for the menu, where Enter or Space opens what is chosen.
// On a controller A jumps, X strikes, Y changes form and Menu opens the menu, see gamepad.js.
import { createGamepad } from "./gamepad.js";

const RADIUS = 56; // px from where the thumb landed to full speed
const STILL = 12; // px a thumb may wander and still count as held or tapped
const FLICK = 40; // px upwards
const DECIDE = 170; // ms in which a movement can still turn out to be a flick
const HOLD = 420; // ms
const TAP = 250; // ms

export function createControls(el) {
  let stick = null; // { id, x0, y0, x, y }
  let look = null; // { id, x, y, x0, y0, t0, moved, mode, hold }, mode: "undecided", "look" or "done"
  const touches = new Set();
  let lookDelta = 0;
  let tiltDelta = 0;
  const keys = new Set();
  const gamepad = createGamepad();
  // Presses since the last read
  let jump = false;
  let transform = false;
  let attack = false;
  let menu = false;
  let accept = false;
  let tab = 0; // -1 or 1: the controls page turns to the one before or after
  // What the player used last: "touch", "keyboard" (with the mouse) or "pad"
  let device = matchMedia("(pointer: coarse)").matches ? "touch" : "keyboard";

  addEventListener("pointerdown", (e) => (device = e.pointerType === "mouse" ? "keyboard" : "touch"), true);

  // What the right thumb's gestures do
  const onPress = {
    flick: () => (jump = true),
    hold: () => (transform = true),
    tap: () => (attack = true),
  };

  function startLook(e) {
    look = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, moved: 0, mode: "look" };
    if (e.pointerType === "mouse") return;
    const started = look;
    look.mode = "undecided";
    look.hold = setTimeout(() => {
      if (look !== started || look.moved > STILL) return;
      look.mode = "done";
      onPress.hold();
    }, HOLD);
  }
  function stopLook() {
    clearTimeout(look?.hold);
    look = null;
  }

  el.addEventListener("contextmenu", (e) => e.preventDefault());
  el.addEventListener("pointerdown", (e) => {
    el.setPointerCapture(e.pointerId);
    const mouse = e.pointerType === "mouse";
    if (!mouse) touches.add(e.pointerId);
    if (touches.size === 3) {
      menu = true;
      stick = null;
      stopLook();
      return;
    }
    const wantsLook = mouse ? e.button === 2 : stick || e.clientX > innerWidth / 2;
    if (!wantsLook && !stick) stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0, click: mouse ? e.timeStamp + TAP : 0 };
    else if (wantsLook && !look) startLook(e);
  });
  el.addEventListener("pointermove", (e) => {
    if (e.pointerId === stick?.id) {
      let dx = e.clientX - stick.x0;
      let dy = e.clientY - stick.y0;
      const d = Math.hypot(dx, dy);
      // Drag past full speed and the starting point follows your thumb.
      if (d > RADIUS) {
        stick.x0 += (dx / d) * (d - RADIUS);
        stick.y0 += (dy / d) * (d - RADIUS);
        dx = e.clientX - stick.x0;
        dy = e.clientY - stick.y0;
      }
      stick.x = dx / RADIUS;
      stick.y = dy / RADIUS;
    } else if (e.pointerId === look?.id) {
      const dx = e.clientX - look.x0;
      const dy = e.clientY - look.y0;
      look.moved = Math.max(look.moved, Math.hypot(dx, dy));
      if (look.mode === "undecided") {
        const upwards = -dy > Math.abs(dx);
        if (upwards && -dy > FLICK && e.timeStamp - look.t0 < DECIDE) {
          look.mode = "done";
          onPress.flick();
        } else if (look.moved > STILL && (!upwards || e.timeStamp - look.t0 >= DECIDE)) {
          look.mode = "look"; // catches up with what it moved so far
        }
      }
      if (look.mode !== "look") return;
      lookDelta += (e.clientX - look.x) * 0.008;
      tiltDelta += (e.clientY - look.y) * 0.005;
      look.x = e.clientX;
      look.y = e.clientY;
    }
  });
  const end = (e) => {
    touches.delete(e.pointerId);
    if (e.pointerId === stick?.id) {
      if (e.type === "pointerup" && e.timeStamp < stick.click && Math.hypot(stick.x, stick.y) < 0.12) attack = true;
      stick = null;
    }
    if (e.pointerId === look?.id) {
      if (e.type === "pointerup" && look.mode === "undecided" && look.moved <= STILL && e.timeStamp - look.t0 < TAP) onPress.tap();
      stopLook();
    }
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  el.addEventListener("lostpointercapture", end);

  addEventListener("keydown", (e) => {
    device = "keyboard";
    if (!e.repeat && e.code === "Space") jump = true;
    if (!e.repeat && e.code === "KeyF") transform = true;
    if (!e.repeat && e.code === "KeyJ") attack = true;
    if (!e.repeat && e.code === "Escape") menu = true;
    if (!e.repeat && (e.code === "Enter" || e.code === "Space")) accept = true;
    if (e.code === "ArrowLeft") tab = -1;
    if (e.code === "ArrowRight") tab = 1;
    keys.add(e.code);
  });
  addEventListener("keyup", (e) => keys.delete(e.code));
  addEventListener("blur", () => keys.clear());

  return {
    rumble: gamepad.rumble,
    read(dt) {
      const pad = gamepad.read(dt);
      if (pad.used) device = "pad";
      if (pad.pressed.has("LB") || pad.pressed.has("Left")) tab = -1;
      if (pad.pressed.has("RB") || pad.pressed.has("Right")) tab = 1;
      let x = 0;
      let y = 0;
      if (keys.has("KeyA") || keys.has("ArrowLeft")) x -= 1;
      if (keys.has("KeyD") || keys.has("ArrowRight")) x += 1;
      if (keys.has("KeyW") || keys.has("ArrowUp")) y -= 1;
      if (keys.has("KeyS") || keys.has("ArrowDown")) y += 1;
      const run = keys.has("ShiftLeft") || keys.has("ShiftRight");
      if (x || y) {
        const m = Math.hypot(x, y);
        x /= m;
        y /= m;
        if (!run) {
          x *= 0.8;
          y *= 0.8;
        }
      } else if (stick) {
        const m = Math.hypot(stick.x, stick.y);
        const k = m > 1 ? 1 / m : 1;
        x = stick.x * k;
        y = stick.y * k;
      } else {
        x = pad.x;
        y = pad.y;
      }
      const look = lookDelta + pad.look;
      lookDelta = 0;
      const tilt = tiltDelta + pad.tilt;
      tiltDelta = 0;
      const press = {
        jump: jump || pad.pressed.has("A"),
        transform: transform || pad.pressed.has("Y"),
        attack: attack || pad.pressed.has("X"),
        menu: menu || pad.pressed.has("Menu"),
        back: pad.pressed.has("B"),
        accept: accept || pad.pressed.has("A"),
        tab,
      };
      jump = transform = attack = menu = accept = false;
      tab = 0;
      return { x, y, run, look, tilt, ...press, held: pad.held, right: pad.right, device, looking: look !== null || pad.looking };
    },
  };
}
