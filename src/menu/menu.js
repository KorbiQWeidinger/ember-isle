// The menu: it opens on Menu, Esc or three fingers, and the world waits. It shows her as she is, her health and stamina,
// and four carved stones: up the map and right her things, both still frozen, down the controls, left the story.
// The 3D part is stage.js, the page with the controls is controls-page.js.
import "./menu.css";
import { ARROW, key } from "../keys.js";
import { createControlsPage } from "./controls-page.js";
import { createStage, STONES } from "./stage.js";

const NAMES = { map: "Map", items: "Items", controls: "Controls", story: "Story" };
const STORY = "/story";
const PUSH = 0.55; // how far the stick has to go to count
const DIRECTION = { "0,1": "map", "1,0": "items", "0,-1": "controls", "-1,0": "story" };

/**
 * looks(): { form, root } of who is shown. state(): { health, full, stamina }, stamina from 0 to 1.
 * picture: { scene, camera, hide() } for the background. onLeave(): called before the menu leads to another page.
 */
export function createMenu(renderer, { looks, state, picture, onLeave }) {
  const root = document.createElement("div");
  root.id = "menu";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Menu");
  root.innerHTML = `
    ${Object.entries(NAMES)
      .map(([id, name]) => `<button type="button" class="stone ${["left", "", "right"][STONES[id].at[0] + 1]}${STONES[id].ice ? " ice" : ""}" data-id="${id}"${STONES[id].ice ? ' aria-disabled="true"' : ""}><span>${name}</span></button>`)
      .join("")}
    <button type="button" class="close" aria-label="Close the menu">${key(ARROW.left, false)}</button>
    <p class="vitals" role="status"></p>`;
  document.body.append(root);
  const buttons = [...root.querySelectorAll(".stone")];
  const vitals = root.querySelector(".vitals");

  let stage = null;
  let loading = null;
  let open = false;
  let shown = 0; // 0 to 1
  let chosen = "controls";
  let device = null;
  let reading = false; // the controls page is open
  const page = createControlsPage({ onBack: () => read(false) });

  /** Fetches what the menu is made of. The game calls it once it runs. */
  function load() {
    loading ??= createStage(renderer).then(
      async (made) => {
        made.resize(innerWidth / innerHeight, innerHeight < 500);
        const { form, root: her } = looks();
        made.show(form, her);
        made.update(0, 1, state());
        await renderer.compileAsync(made.scene, made.camera);
        stage = made;
        if (open) enter();
      },
      (err) => {
        console.error("Could not load the menu", err);
        loading = null;
      },
    );
    return loading;
  }

  function choose(id) {
    chosen = id;
    stage?.choose(id);
    for (const b of buttons) b.classList.toggle("on", b.dataset.id === id);
  }
  function enter() {
    const { form, root: her } = looks();
    stage.show(form, her);
    stage.backdrop.take(renderer, picture.scene, picture.camera, picture.hide());
    fit();
    choose(chosen);
  }
  function setOpen(value) {
    open = value;
    read(false);
    root.classList.toggle("open", open);
    if (!open) return document.activeElement?.blur?.();
    const { health, full, stamina } = state();
    vitals.textContent = `Health ${health} of ${full}, stamina ${Math.round(stamina * 100)} percent`;
    if (stage) enter();
    else load();
  }
  function read(value) {
    if (value === reading) return;
    reading = value;
    page.setOpen(reading);
    root.classList.toggle("aside", reading);
  }
  function go(id) {
    if (STONES[id].ice) return stage?.knock(id);
    if (id !== "story") return read(true);
    onLeave();
    location.href = STORY;
  }
  function fit() {
    if (!stage) return;
    stage.resize(innerWidth / innerHeight, innerHeight < 500);
    const { wheel, reach, stone } = stage.layout;
    const px = innerHeight;
    root.style.setProperty("--stone", `${stone * 2 * px}px`);
    for (const b of buttons) {
      const [dx, dy] = STONES[b.dataset.id].at;
      b.style.left = `${innerWidth / 2 + (wheel[0] + dx * reach) * px}px`;
      b.style.top = `${innerHeight / 2 - (wheel[1] + dy * reach) * px}px`;
    }
  }
  addEventListener("resize", fit);
  for (const b of buttons) {
    // Only a mouse that moves chooses, not one that rests where the menu opens.
    b.addEventListener("pointermove", (e) => e.pointerType === "mouse" && (e.movementX || e.movementY) && chosen !== b.dataset.id && choose(b.dataset.id));
    b.addEventListener("focus", () => choose(b.dataset.id));
    b.addEventListener("click", () => {
      choose(b.dataset.id);
      go(b.dataset.id);
    });
  }
  // Out of the menu again by touch: the button, or anywhere beside the stones.
  root.querySelector(".close").addEventListener("click", () => setOpen(false));
  root.addEventListener("click", (e) => e.target === root && setOpen(false));
  choose(chosen);

  return {
    load,
    /** input: from controls.read(). Draws the menu and returns true while the world should wait. */
    update(dt, input) {
      if (input.device !== device) device = root.dataset.device = input.device;
      page.update(input);
      if (reading && (input.back || (input.menu && device === "keyboard"))) read(false); // Esc goes back one step at a time
      else if (input.menu || (open && input.back)) setOpen(!open);
      else if (open && !reading) {
        const x = Math.abs(input.x) > Math.abs(input.y) ? input.x : 0;
        const y = x ? 0 : input.y;
        if (Math.abs(x + y) > PUSH) {
          const id = DIRECTION[`${Math.sign(x)},${-Math.sign(y)}`.replace("-0", "0")];
          if (id && id !== chosen) choose(id);
        }
        if (input.accept) go(chosen);
      }
      if (!open) shown = 0;
      if (!open || !stage) return open;
      shown = Math.min(1, shown + dt / 0.55);
      const { place } = page;
      const buttons = stage.update(dt, 1 - (1 - shown) ** 3, state(), { reading, place, input });
      if (place) page.draw(buttons);
      renderer.render(stage.scene, stage.camera);
      return true;
    },
  };
}
