// Touch: the first finger is a floating joystick wherever it lands;
// a second finger drags to swing the camera.
// Desktop: WASD / arrows to walk, Shift to run, right-drag to look
// (left-drag also works as the joystick).
// Controller: see gamepad.js. All of them work side by side.
import { createGamepad } from "./gamepad.js";

const RADIUS = 56;

export function createControls(el) {
  const ui = document.getElementById("stick");
  const knob = document.getElementById("knob");
  const hint = document.getElementById("hint");
  let stick = null; // { id, x0, y0, x, y }
  let lookId = null;
  let lookX = 0;
  let lookY = 0;
  let lookDelta = 0;
  let tiltDelta = 0;
  const keys = new Set();
  const gamepad = createGamepad();
  let hintHold = 0; // s the controller message stays, even while already walking

  addEventListener("gamepadconnected", () => {
    hint.innerHTML = "Controller connected<br />Left stick to walk · push further to run · right stick turns the camera";
    hint.classList.remove("gone");
    hintHold = 4;
  });

  function showStick(x, y) {
    ui.style.left = x + "px";
    ui.style.top = y + "px";
    ui.classList.add("on");
  }

  el.addEventListener("contextmenu", (e) => e.preventDefault());
  el.addEventListener("pointerdown", (e) => {
    el.setPointerCapture(e.pointerId);
    hint.classList.add("gone");
    const wantsLook = e.button === 2 || (stick && e.pointerType === "touch");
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
      knob.style.transform = "";
    }
    if (e.pointerId === lookId) lookId = null;
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);

  addEventListener("keydown", (e) => {
    keys.add(e.code);
    hint.classList.add("gone");
  });
  addEventListener("keyup", (e) => keys.delete(e.code));
  addEventListener("blur", () => keys.clear());

  return {
    read(dt) {
      const pad = gamepad.read(dt);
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
      hintHold -= dt;
      if (hintHold <= 0 && (x || y || pad.look || pad.tilt)) hint.classList.add("gone");
      const look = lookDelta + pad.look;
      lookDelta = 0;
      const tilt = tiltDelta + pad.tilt;
      tiltDelta = 0;
      return { x, y, run, look, tilt, looking: lookId !== null || pad.looking };
    },
  };
}
