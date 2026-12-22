// The page of the menu that explains the controls, for the keyboard, a controller and touch.
// The controller on it is the real 3D one of stage.js: what you press on yours lights up on it.
import "./controls-page.css";
import { ARROW, img, key } from "../keys.js";

const keys = (...names) => names.map((n) => key(n, true, `Key${n}`)).join("");
const PANEL = { w: 1240, h: 720 };
const SMALLEST = 0.68; // below this scale its words are too small to read
const TABS = { keyboard: "Keyboard", pad: "Controller", touch: "Touch" };
const BACK_KEY = { keyboard: "Esc", pad: "B", touch: ARROW.left };
/** Where the controller is on the page, in the panel's own pixels. */
const DEVICE = { x: 620, y: 392, width: 660 };
// Lines from the controller's buttons to their names: the points after the button.
const LINES = {
  L: [[300, 212], [262, 212]],
  Menu: [[664, 200], [664, 142]],
  X: [[762, 190], [762, 142]],
  Y: [[900, 190], [978, 190]],
  B: [[900, 278], [978, 278]],
  A: [[900, 366], [978, 366]],
  R: [[880, 470], [978, 470]],
};

const label = (side, style, title, note = "") =>
  `<div class="label ${side}" style="${style}"><b>${title}</b>${note && `<small>${note}</small>`}</div>`;
const group = (style, what, title, note = "") =>
  `<div class="group" style="${style}">${what}<b>${title}</b>${note && `<small>${note}</small>`}</div>`;
const list = (...rows) =>
  `<div class="compact list">${rows
    .map(([what, title, note]) => `<div><span class="keys">${what}</span><span><b>${title}</b>${note ? `<small>${note}</small>` : ""}</span></div>`)
    .join("")}</div>`;

const keyboardPage = `<div class="full">
  ${group("left:30px;top:62px;width:300px", `<div class="row">${key("W")}</div><div class="row">${keys("A", "S", "D")}</div>`, "Move", "or the arrow keys")}
  ${group("left:350px;top:132px;width:210px", key("Shift", true, "Shift"), "Run", "hold it while you move")}
  ${group("left:590px;top:132px;width:210px", key("F", true, "KeyF"), "Change form")}
  ${group("left:850px;top:52px;width:230px", img("mouse", 'style="width:98px"'), "Look around", "drag with the right button")}
  ${group("left:30px;top:342px;width:300px", key("Esc"), "Menu")}
  ${group("left:330px;top:342px;width:480px", key("Space", true, "Space"), "Jump")}
  ${group("left:850px;top:342px;width:230px", key("J", true, "KeyJ"), "Strike", "or a left click")}
</div>
${list(
  [keys("W", "A", "S", "D"), "Move", "or the arrow keys"],
  [key("Shift", true, "Shift"), "Run", "hold it while you move"],
  [key("Space", true, "Space"), "Jump"],
  [key("J", true, "KeyJ"), "Strike", "or a left click"],
  [key("F", true, "KeyF"), "Change form"],
  [img("mouse"), "Look around", "drag with the right button"],
  [key("Esc"), "Menu"],
)}`;

const padPage = `<div class="full">
  <svg class="lines"></svg>
  ${label("left", "right:990px;top:181px;width:210px", "Move", "push further to run")}
  ${label("mid", "left:584px;top:102px;width:160px", "Menu")}
  ${label("mid", "left:682px;top:102px;width:160px", "Strike")}
  ${label("", "left:992px;top:174px", "Change form")}
  ${label("", "left:992px;top:262px", "Back", "in menus")}
  ${label("", "left:992px;top:350px", "Jump")}
  ${label("", "left:992px;top:454px", "Look around")}
</div>
${list(
  [key("Left stick"), "Move", "push further to run"],
  [key("Right stick"), "Look around"],
  [key("A"), "Jump"],
  [key("X"), "Strike"],
  [key("Y"), "Change form"],
  [key("Menu"), "Menu"],
  [key("B"), "Back"],
)}`;

const medal = (name) => img(`medal-${name}`, 'class="medal"');
const touchPage = `<div class="full">
  ${group("left:52px;top:44px;width:300px", medal("move"), "Move", "drag on the left, further to run")}
  ${group("left:412px;top:44px;width:300px", medal("look"), "Look around", "drag on the right")}
  ${group("left:772px;top:44px;width:300px", medal("jump"), "Jump", "flick up on the right")}
  ${group("left:52px;top:290px;width:300px", medal("strike"), "Strike", "tap on the right")}
  ${group("left:412px;top:290px;width:300px", medal("hold"), "Change form", "hold still on the right")}
  ${group("left:772px;top:290px;width:300px", medal("three"), "Menu", "tap with three fingers")}
</div>
${list(
  [medal("move"), "Move", "drag on the left"],
  [medal("look"), "Look around", "drag on the right"],
  [medal("jump"), "Jump", "flick up on the right"],
  [medal("strike"), "Strike", "tap on the right"],
  [medal("hold"), "Change form", "hold still on the right"],
  [medal("three"), "Menu", "tap with three fingers"],
)}`;

const html = `
  <div class="panel">
    <div class="tabs" role="tablist">
      <span class="bumper">${key("LB", false)}</span>
      ${Object.entries(TABS)
        .map(([id, name]) => `<button class="tab" type="button" role="tab" id="tab-${id}" aria-controls="page-${id}" data-tab="${id}">${name}</button>`)
        .join("")}
      <span class="bumper">${key("RB", false)}</span>
    </div>
    <div class="pages">
      ${Object.entries({ keyboard: keyboardPage, pad: padPage, touch: touchPage })
        .map(([id, page]) => `<div class="page" role="tabpanel" id="page-${id}" aria-labelledby="tab-${id}">${page}</div>`)
        .join("")}
    </div>
    <footer>
      <button class="back" type="button">${key("Esc", false)}<span>Back</span></button>
      <p>Music: Made with ElevenMusic</p>
    </footer>
  </div>`;

export function createControlsPage({ onBack }) {
  const root = document.createElement("div");
  root.id = "controls";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Controls");
  root.innerHTML = html;
  document.body.append(root);
  const $ = (selector) => root.querySelector(selector);
  const lines = $(".lines");
  const order = Object.keys(TABS);
  let open = false;
  let tab = "keyboard";
  let device = null;
  let scale = 1;
  let small = false;

  function show() {
    root.classList.toggle("open", open);
    for (const id of order) {
      $(`#tab-${id}`).setAttribute("aria-selected", String(id === tab));
      $(`#page-${id}`).classList.toggle("on", id === tab);
    }
  }
  function turn(step) {
    tab = order[(order.indexOf(tab) + step + order.length) % order.length];
    show();
  }
  function fit() {
    scale = Math.min((innerWidth - 24) / PANEL.w, (innerHeight - 20) / PANEL.h, 1.6);
    small = scale < SMALLEST;
    root.style.setProperty("--scale", scale);
    root.classList.toggle("small", small);
  }
  addEventListener("resize", fit);
  fit();

  for (const id of order) $(`#tab-${id}`).addEventListener("click", () => ((tab = id), show()));
  $(".back").addEventListener("click", onBack);
  // The keys on the page go down with the real ones.
  const press = (down) => (e) => {
    if (!open) return;
    const code = e.code.replace(/^Shift.*/, "Shift");
    for (const cap of root.querySelectorAll(`[data-code="${CSS.escape(code)}"]`)) cap.classList.toggle("down", down);
  };
  addEventListener("keydown", press(true));
  addEventListener("keyup", press(false));

  return {
    setOpen(value) {
      open = value;
      if (open && device) tab = device;
      if (!open && root.contains(document.activeElement)) document.activeElement.blur();
      for (const cap of root.querySelectorAll(".down")) cap.classList.remove("down");
      show();
    },
    /** Where stage.js should show the controller: its middle and width in heights of the window, or null. */
    get place() {
      if (!open || small || tab !== "pad") return null;
      const k = scale / innerHeight;
      return { x: (DEVICE.x - PANEL.w / 2) * k, y: (PANEL.h / 2 - DEVICE.y) * k, width: DEVICE.width * k };
    },
    /** buttons: { name: [x, y, radius] } from stage.js, in heights of the window from its middle. */
    draw(buttons) {
      const k = innerHeight / scale;
      lines.innerHTML = Object.entries(LINES)
        .map(([name, points]) => {
          const [x, y, radius] = buttons[name];
          const from = [PANEL.w / 2 + x * k, PANEL.h / 2 - y * k];
          const [dx, dy] = [points[0][0] - from[0], points[0][1] - from[1]];
          const edge = (radius * k * 1.12) / Math.hypot(dx, dy); // the line starts beside the button
          from[0] += dx * edge;
          from[1] += dy * edge;
          const [ex, ey] = points.at(-1);
          return `<path d="M${[from, ...points].map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}"/><rect x="${ex - 4}" y="${ey - 4}" width="8" height="8" transform="rotate(45 ${ex} ${ey})"/>`;
        })
        .join("");
    },
    /** input: from controls.read(). */
    update(input) {
      if (input.device !== device) {
        device = root.dataset.device = input.device;
        $(".back .key").innerHTML = BACK_KEY[device];
      }
      if (open && input.tab) turn(input.tab);
    },
  };
}
