// What lies over the picture: the crest of the form she is in, the touch
// stick and buttons, and the controls screen. The rendered pieces are in ui/.
// Buttons only report presses to controls.js; the game itself decides.
import "./hud.css";

const ui = import.meta.glob("./ui/*.webp", { eager: true, query: "?url", import: "default" });
const img = (name, attrs = "") => `<img src="${ui[`./ui/${name}.webp`]}" alt="" draggable="false" ${attrs}>`;
const key = (text, lit = true, style = "") => `<span class="key ${lit ? "lit" : ""}" style="${style}">${text}</span>`;
const keys = (...names) => names.map((n) => key(n)).join("");

const PANEL = { w: 1240, h: 770 };
const SMALLEST = 0.68; // below this scale the panel's text is too small to read
const TABS = { keyboard: "Keyboard", pad: "Controller", touch: "Touch" };
const FORM_KEY = { keyboard: "F", pad: "Y" };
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
</div>
${list(
  [keys("W", "A", "S", "D"), "Move", "or the arrow keys"],
  [key("Shift"), "Run", "hold it while you move"],
  [key("Space"), "Jump"],
  [key("F"), "Change form"],
  [img("mouse"), "Look around", "drag with the right button"],
  [key("Esc"), "Controls"],
)}`;

const padPage = `<div class="full">
  ${img("controller", 'class="device" style="left:190px;top:36px;width:744px"')}
  <svg class="lines">
    ${line([347, 180], [270, 140], [222, 140])}
    ${line([605, 184], [605, 64])}
    ${line([751, 150], [790, 96], [902, 96])}
    ${line([790, 197], [902, 197])}
    ${line([752, 239], [806, 298], [902, 298])}
    ${line([706, 315], [756, 399], [902, 399])}
  </svg>
  ${label("left", "right:912px;top:125px;width:210px", "Move", "push further to run")}
  ${label("mid", "left:455px;top:24px;width:300px", "Controls")}
  ${label("", "left:918px;top:81px", "Change form")}
  ${label("", "left:918px;top:182px", "Back", "on this screen")}
  ${label("", "left:918px;top:283px", "Jump")}
  ${label("", "left:918px;top:384px", "Look around")}
</div>
${list(
  [key("Left stick"), "Move", "push further to run"],
  [key("Right stick"), "Look around"],
  [key("A"), "Jump"],
  [key("Y"), "Change form"],
  [key("Menu"), "Controls"],
  [key("B"), "Back"],
)}`;

const touchPage = `<div class="full">
  <div class="view" style="left:258px;top:78px;width:608px;height:278px">${img("touch-view")}</div>
  ${img("phone", 'class="device" style="left:232px;top:52px;width:660px"')}
  <svg class="lines">
    ${line([318, 300], [262, 210], [222, 210])}
    ${line([842, 90], [870, 76], [902, 76])}
    ${line([752, 268], [800, 176], [902, 176])}
    ${line([838, 306], [880, 290], [902, 290])}
  </svg>
  ${label("left", "right:912px;top:196px;width:200px", "Move", "drag on the left side, further to run")}
  ${label("", "left:918px;top:62px", "Controls")}
  ${label("", "left:918px;top:162px", "Change form")}
  ${label("", "left:918px;top:276px", "Jump")}
  ${label("mid", "left:232px;width:660px;top:402px", "Look around", "drag anywhere on the right side")}
</div>`;

const html = `
  <div id="crest" data-form="hero">
    <div class="forms">${img("crest-elf", 'data-form="hero"')}${img("crest-fox", 'data-form="fox"')}</div>
    ${key("F")}
  </div>
  <div id="controls" role="dialog" aria-modal="true" aria-label="Controls">
    <div id="on-buttons" aria-hidden="true">
      <div class="on-move"><b>Move</b><small>drag on the left, further to run</small></div>
      <div class="on-look"><b>Look around</b><small>drag on the right</small></div>
      <div class="on-form"><b>Change form</b></div>
      <div class="on-jump"><b>Jump</b></div>
    </div>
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
    </div>
  </div>
  <div id="touch">
    <div id="stick">${img("stick-base")}<div id="knob">${img("stick-knob")}</div></div>
    <button id="btn-transform" class="round" type="button" tabindex="-1" aria-label="Change form">${img("btn-form")}</button>
    <button id="btn-jump" class="round" type="button" tabindex="-1" aria-label="Jump">${img("btn-jump")}</button>
    <button id="btn-menu" class="round" type="button" tabindex="-1" aria-label="Controls">${img("btn-menu")}</button>
  </div>`;

export function createHud() {
  const root = document.createElement("div");
  root.id = "hud";
  root.innerHTML = html;
  document.body.append(root);
  const $ = (selector) => root.querySelector(selector);
  const crest = $("#crest");
  const formKey = crest.querySelector(".key");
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
    // On a phone the touch page points at the real buttons.
    root.classList.toggle("on-buttons", open && tab === "touch" && root.classList.contains("small"));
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
    // The elements controls.js listens to.
    touch: {
      stick: $("#stick"),
      knob: $("#knob"),
      buttons: { jump: $("#btn-jump"), transform: $("#btn-transform"), menu: $("#btn-menu") },
    },
    // input: from controls.read(). form: "hero" or "fox". Returns true while the game should wait.
    update(input, form, canJump) {
      if (input.device !== device) {
        device = root.dataset.device = input.device;
        formKey.textContent = FORM_KEY[device] ?? "";
        backKey.textContent = BACK_KEY[device] ?? "";
      }
      if (crest.dataset.form !== form) {
        crest.dataset.form = form;
        crest.classList.remove("flare");
        void crest.offsetWidth; // restarts the animation
        crest.classList.add("flare");
      }
      this.touch.buttons.jump.classList.toggle("off", !canJump);
      if (input.menu || (open && input.back)) setOpen(!open);
      else if (open && input.tab) turn(input.tab);
      return open;
    },
  };
}
