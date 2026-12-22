// The controls screen, the only thing ever drawn over the picture. It opens
// on Menu, Esc or three fingers and shows the controls of what you play with.
// Its rendered pieces are in ui/, made by tools/controls-screen/.
import "./controls-screen.css";

const ui = import.meta.glob("./ui/*.webp", { eager: true, query: "?url", import: "default" });
export const img = (name, attrs = "") => `<img src="${ui[`./ui/${name}.webp`]}" alt="" draggable="false" ${attrs}>`;
export const key = (text, lit = true, style = "") => `<span class="key ${lit ? "lit" : ""}" style="${style}">${text}</span>`;
const keys = (...names) => names.map((n) => key(n)).join("");

const PANEL = { w: 1240, h: 770 };
const SMALLEST = 0.68; // below this scale the panel's text is too small to read
const TABS = { keyboard: "Keyboard", pad: "Controller", touch: "Touch" };
const BACK_KEY = { keyboard: "Esc", pad: "B" };

// A label with a line to the thing it names. path: points, ending at the label.
const line = (...path) => {
  const [x, y] = path.at(-1);
  return `<path d="M${path.map((p) => p.join(" ")).join("L")}"/>
    <rect x="${x - 4}" y="${y - 4}" width="8" height="8" transform="rotate(45 ${x} ${y})"/>`;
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
  ${group("left:350px;top:132px;width:210px", key("Shift"), "Run", "hold it while you move")}
  ${group("left:590px;top:132px;width:210px", key("F"), "Change form")}
  ${group("left:850px;top:52px;width:230px", img("mouse", 'style="width:98px"'), "Look around", "drag with the right button")}
  ${group("left:30px;top:342px;width:300px", key("Esc"), "Controls", "open or close this screen")}
  ${group("left:330px;top:342px;width:480px", key("Space", true, "width:420px"), "Jump")}
  ${group("left:850px;top:342px;width:230px", key("J"), "Strike", "or a left click")}
</div>
${list(
  [keys("W", "A", "S", "D"), "Move", "or the arrow keys"],
  [key("Shift"), "Run", "hold it while you move"],
  [key("Space"), "Jump"],
  [key("J"), "Strike", "or a left click"],
  [key("F"), "Change form"],
  [img("mouse"), "Look around", "drag with the right button"],
  [key("Esc"), "Controls"],
)}`;

const padPage = `<div class="full">
  ${img("controller", 'class="device" style="left:190px;top:36px;width:744px"')}
  <svg class="lines">
    ${line([347, 180], [270, 140], [222, 140])}
    ${line([605, 184], [605, 122], [570, 90], [570, 64])}
    ${line([690, 175], [690, 64])}
    ${line([751, 150], [790, 96], [902, 96])}
    ${line([790, 197], [902, 197])}
    ${line([752, 239], [806, 298], [902, 298])}
    ${line([706, 315], [756, 399], [902, 399])}
  </svg>
  ${label("left", "right:912px;top:125px;width:210px", "Move", "push further to run")}
  ${label("mid", "left:420px;top:24px;width:300px", "Controls")}
  ${label("mid", "left:600px;top:24px;width:180px", "Strike")}
  ${label("", "left:918px;top:81px", "Change form")}
  ${label("", "left:918px;top:182px", "Back", "on this screen")}
  ${label("", "left:918px;top:283px", "Jump")}
  ${label("", "left:918px;top:384px", "Look around")}
</div>
${list(
  [key("Left stick"), "Move", "push further to run"],
  [key("Right stick"), "Look around"],
  [key("A"), "Jump"],
  [key("X"), "Strike"],
  [key("Y"), "Change form"],
  [key("Menu"), "Controls"],
  [key("B"), "Back"],
)}`;

const medal = (name) => img(`medal-${name}`, 'class="medal"');
const touchPage = `<div class="full">
  ${group("left:52px;top:44px;width:300px", medal("move"), "Move", "drag on the left, further to run")}
  ${group("left:412px;top:44px;width:300px", medal("look"), "Look around", "drag on the right")}
  ${group("left:772px;top:44px;width:300px", medal("jump"), "Jump", "flick up on the right")}
  ${group("left:52px;top:290px;width:300px", medal("strike"), "Strike", "tap on the right")}
  ${group("left:412px;top:290px;width:300px", medal("hold"), "Change form", "hold still on the right")}
  ${group("left:772px;top:290px;width:300px", medal("three"), "Controls", "tap with three fingers")}
</div>
${list(
  [medal("move"), "Move", "drag on the left"],
  [medal("look"), "Look around", "drag on the right"],
  [medal("jump"), "Jump", "flick up on the right"],
  [medal("strike"), "Strike", "tap on the right"],
  [medal("hold"), "Change form", "hold still on the right"],
  [medal("three"), "Controls", "tap with three fingers"],
)}`;

const html = `
    <div id="panel">
      <div class="wood"></div><div class="frame"></div>
      <div id="tabs" role="tablist">
        <span class="bumper">${key("LB", false)}</span>
        ${Object.entries(TABS)
          .map(([id, name]) => `<button class="tab" type="button" role="tab" id="tab-${id}" aria-controls="page-${id}" data-tab="${id}">${name}</button>`)
          .join("")}
        <span class="bumper">${key("RB", false)}</span>
      </div>
      <div id="pages">
        ${Object.entries({ keyboard: keyboardPage, pad: padPage, touch: touchPage })
          .map(([id, page]) => `<div class="page" role="tabpanel" id="page-${id}" aria-labelledby="tab-${id}">${page}</div>`)
          .join("")}
      </div>
      <button id="back" type="button">${key("Esc", false)}<span>Back to the island</span></button>
      <p id="credit">Music: Made with ElevenMusic</p>
    </div>`;

export function createControlsScreen() {
  const root = document.createElement("div");
  root.id = "controls";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Controls");
  root.innerHTML = html;
  document.body.append(root);
  const $ = (selector) => root.querySelector(selector);
  const backKey = $("#back .key");
  const order = Object.keys(TABS);
  let open = false;
  let tab = "keyboard";
  let device = null;

  function show() {
    root.classList.toggle("open", open);
    for (const id of order) {
      $(`#tab-${id}`).setAttribute("aria-selected", String(id === tab));
      $(`#page-${id}`).classList.toggle("on", id === tab);
    }
  }
  function setOpen(value) {
    open = value;
    if (open) tab = device;
    show();
    if (!open && root.contains(document.activeElement)) document.activeElement.blur();
  }
  function turn(step) {
    tab = order[(order.indexOf(tab) + step + order.length) % order.length];
    show();
  }
  function fit() {
    const scale = Math.min((innerWidth - 24) / PANEL.w, (innerHeight - 20) / PANEL.h, 1.4);
    root.style.setProperty("--scale", scale);
    root.classList.toggle("small", scale < SMALLEST);
    show();
  }
  addEventListener("resize", fit);
  fit();

  for (const id of order) $(`#tab-${id}`).addEventListener("click", () => ((tab = id), show()));
  $("#back").addEventListener("click", () => setOpen(false));

  return {
    // input: from controls.read(). Returns true while the game should wait.
    update(input) {
      if (input.device !== device) {
        device = root.dataset.device = input.device;
        backKey.textContent = BACK_KEY[device] ?? "";
      }
      if (input.menu || (open && input.back)) setOpen(!open);
      else if (open && input.tab) turn(input.tab);
      return open;
    },
  };
}
