// Touch: a finger on the left half is a floating joystick wherever it lands,
// one on the right half swings the camera. Buttons jump, change form and open
// the controls screen; hud.js draws them.
// Desktop: WASD / arrows to walk, Shift to run, right-drag to look
// (left-drag also works as the joystick), Space to jump, F to change form,
// Esc for the controls screen.
// On a controller A jumps, Y changes form and Menu opens the controls screen, see gamepad.js.
// All of them work side by side.
import { createGamepad } from "./gamepad.js";

const RADIUS = 56;

// touch: the stick, its knob and the buttons, from hud.js
export function createControls(el, touch) {
  const { stick: ui, knob } = touch;
  let stick = null; // { id, x0, y0, x, y }
  let lookId = null;
  let lookX = 0;
  let lookY = 0;
  let lookDelta = 0;
  let tiltDelta = 0;
  const keys = new Set();
  const gamepad = createGamepad();
  // Presses since the last read
  let jump = false;
  let transform = false;
  let menu = false;
  let tab = 0; // -1 or 1: the controls screen turns to the page before or after
  // What the player used last: "touch", "keyboard" (with the mouse) or "pad"
  let device = matchMedia("(pointer: coarse)").matches ? "touch" : "keyboard";

  addEventListener("pointerdown", (e) => (device = e.pointerType === "mouse" ? "keyboard" : "touch"), true);

  const onPress = {
    jump: () => (jump = true),
    transform: () => (transform = true),
    menu: () => (menu = true),
  };
  for (const [name, button] of Object.entries(touch.buttons)) {
    button.addEventListener("contextmenu", (e) => e.preventDefault());
    button.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      button.classList.add("down");
      onPress[name]();
    });
    for (const type of ["pointerup", "pointercancel", "pointerleave"]) {
      button.addEventListener(type, () => button.classList.remove("down"));
    }
  }

  function showStick(x, y) {
    ui.style.left = x + "px";
    ui.style.top = y + "px";
    ui.classList.add("on");
  }

  el.addEventListener("contextmenu", (e) => e.preventDefault());
  el.addEventListener("pointerdown", (e) => {
    el.setPointerCapture(e.pointerId);
    const wantsLook = e.pointerType === "mouse" ? e.button === 2 : stick || e.clientX > innerWidth / 2;
    if (!wantsLook && !stick) {
      stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 };
      showStick(e.clientX, e.clientY);
    } else if (lookId === null) {
      lookId = e.pointerId;
      lookX = e.clientX;
      lookY = e.clientY;
    }
  });
  el.addEventListener("pointermove", (e) => {
    if (stick && e.pointerId === stick.id) {
      let dx = e.clientX - stick.x0;
      let dy = e.clientY - stick.y0;
      const d = Math.hypot(dx, dy);
      // Drag past the rim and the stick follows your thumb.
      if (d > RADIUS) {
        stick.x0 += (dx / d) * (d - RADIUS);
        stick.y0 += (dy / d) * (d - RADIUS);
        dx = e.clientX - stick.x0;
        dy = e.clientY - stick.y0;
        showStick(stick.x0, stick.y0);
      }
      stick.x = dx / RADIUS;
      stick.y = dy / RADIUS;
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
    } else if (e.pointerId === lookId) {
      lookDelta += (e.clientX - lookX) * 0.008;
      tiltDelta += (e.clientY - lookY) * 0.005;
      lookX = e.clientX;
      lookY = e.clientY;
    }
  });
  const end = (e) => {
    if (stick && e.pointerId === stick.id) {
      stick = null;
      ui.classList.remove("on");
      ui.style.left = ui.style.top = ""; // back to its corner
      knob.style.transform = "";
    }
    if (e.pointerId === lookId) lookId = null;
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  el.addEventListener("lostpointercapture", end);

  addEventListener("keydown", (e) => {
    device = "keyboard";
    if (!e.repeat && e.code === "Space") jump = true;
    if (!e.repeat && e.code === "KeyF") transform = true;
    if (!e.repeat && e.code === "Escape") menu = true;
    if (e.code === "ArrowLeft") tab = -1;
    if (e.code === "ArrowRight") tab = 1;
    keys.add(e.code);
  });
  addEventListener("keyup", (e) => keys.delete(e.code));
  addEventListener("blur", () => keys.clear());

  return {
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
        menu: menu || pad.pressed.has("Menu"),
        back: pad.pressed.has("B"),
        tab,
      };
      jump = transform = menu = false;
      tab = 0;
      return { x, y, run, look, tilt, ...press, device, looking: lookId !== null || pad.looking };
    },
  };
}
