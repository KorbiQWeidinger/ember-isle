// Game controllers (Xbox and others the browser knows): the left stick walks,
// pushed all the way it runs (the cross can walk too), and the right stick turns and tilts the camera.
// Browsers only reveal a controller once one of its buttons has been pressed.
const DEAD = 0.16; // worn sticks do not rest at exactly zero
const FULL = 0.95; // some sticks never quite reach 1
const TURN_SPEED = 2.8; // camera, rad/s at full push
const TILT_SPEED = 1.5;
const LOOK_REST = 1.5; // s the camera stays put after you let go of the right stick
// Order of the buttons in the browser's "standard" layout.
const BUTTONS = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu", "LS", "RS", "Up", "Down", "Left", "Right"];

// Round dead zone, rescaled so movement starts from zero at its edge.
function readStick(x = 0, y = 0) {
  const d = Math.hypot(x, y);
  if (d <= DEAD) return { x: 0, y: 0, push: 0 };
  const push = Math.min(1, (d - DEAD) / (FULL - DEAD));
  return { x: (x / d) * push, y: (y / d) * push, push };
}

/** cross: the cross walks too. Without it its buttons are free for something else. */
export function createGamepad({ cross = true } = {}) {
  const held = new Map(); // controller index -> names of the buttons that are down
  let active = null; // index of the controller used last
  let rest = 0;
  addEventListener("gamepaddisconnected", (e) => {
    held.delete(e.gamepad.index);
    if (active === e.gamepad.index) active = null;
  });

  return {
    /** Shakes the controller in use, if it can. strength 0 to 1, ms. */
    rumble(strength, ms) {
      const pad = active === null ? null : navigator.getGamepads?.()[active];
      pad?.vibrationActuator?.playEffect?.("dual-rumble", { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 })?.catch(() => {});
    },
    // pressed: names of the buttons that went down since the last read, held: of those that are down
    read(dt) {
      const out = { x: 0, y: 0, look: 0, tilt: 0, looking: false, used: false, pressed: new Set(), held: new Set() };
      rest = Math.max(0, rest - dt);
      const pads = [...(navigator.getGamepads?.() ?? [])].filter((p) => p?.connected);
      const states = pads.map((pad) => {
        const known = pad.mapping === "standard";
        const down = new Set(known ? BUTTONS.filter((_, i) => pad.buttons[i]?.pressed) : []);
        // A button already down when the controller appears only woke it up.
        const before = held.get(pad.index) ?? down;
        held.set(pad.index, down);
        const move = readStick(pad.axes[0], pad.axes[1]);
        // In other layouts these axes can be triggers, which would spin the camera.
        const look = known ? readStick(pad.axes[2], pad.axes[3]) : readStick(0, 0);
        return { index: pad.index, down, before, move, look, used: move.push > 0 || look.push > 0 || down.size > 0 };
      });
      const state = states.find((s) => s.index === active && s.used) ?? states.find((s) => s.used);
      if (state) {
        active = state.index;
        out.used = true;
        out.held = state.down;
        out.x = state.move.x;
        out.y = state.move.y;
        if (cross && !state.move.push) {
          out.x = state.down.has("Right") - state.down.has("Left");
          out.y = state.down.has("Down") - state.down.has("Up");
        }
        for (const b of state.down) if (!state.before.has(b)) out.pressed.add(b);
        if (state.look.push > 0) {
          // Multiplying by the push again gives fine control near the middle.
          out.look = state.look.x * state.look.push * TURN_SPEED * dt;
          out.tilt = state.look.y * state.look.push * TILT_SPEED * dt;
          rest = LOOK_REST;
        }
      }
      out.looking = rest > 0;
      return out;
    },
  };
}
