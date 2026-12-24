// The wardrobe menu: she stands in A pose on the left, the clothes are on the right. Drag one onto her to put it on, click it
// (on her or in the list) to take it off. With keys or a controller: left and right choose, Enter or A puts on and takes off.
import * as THREE from "three";

const REACH = { width: 0.95, height: 1.5, middle: 0.7 }; // metres she takes up in A pose
const SLACK = 6; // pixels a click may wander
const RIDE = 0.8; // seconds the camera takes from play to the menu
const PUSH = 0.55; // how far the stick has to go to count
const REST = 0.3; // and how far back it has to come before it counts again
const $ = (id) => document.getElementById(id);

/** follow: the camera in play, from createFollowCamera(). controls: the OrbitControls that turn around her in the menu. */
export function createMenu({ character, wardrobe, items, camera, controls, canvas, room, follow, onTrouble }) {
  const cards = new Map();
  const ray = new THREE.Raycaster();
  let open = false;
  let part = 0; // 0: the camera of play, 1: the menu's
  let view = null; // the menu's camera: { target, yaw, pitch, dist, shift }, shift: how far left of the middle, as a share of the width
  let pushed = false;
  let chosen = null; // the card the keys or the controller are on
  const { target } = room;

  // ---- The camera: straight in front of her, with her in the left part of the picture
  const narrow = () => innerWidth / innerHeight < 0.8;
  function frontView() {
    const share = narrow() ? 0.6 : 0.5;
    const tall = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const far = Math.max(REACH.height / 0.88 / tall, REACH.width / share / (tall * camera.aspect));
    const middle = character.root.position.clone();
    middle.y += REACH.middle;
    return { target: middle, yaw: character.root.rotation.y, pitch: 0.12, dist: far, shift: narrow() ? 0.2 : 0.18 };
  }
  function place({ target: at, yaw, pitch, dist, shift }) {
    camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(at);
    camera.lookAt(at);
    controls.target.copy(at);
    if (shift) camera.setViewOffset(innerWidth, innerHeight, shift * innerWidth, 0, innerWidth, innerHeight);
    else camera.clearViewOffset();
  }
  /** Around her, never through her. */
  function between(from, to, t) {
    const turn = Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw));
    const mix = (key) => THREE.MathUtils.lerp(from[key], to[key], t);
    return { target: from.target.clone().lerp(to.target, t), yaw: from.yaw + turn * t, pitch: mix("pitch"), dist: mix("dist"), shift: mix("shift") };
  }

  function toggle(on, device) {
    if (on === open) return;
    if (!on && part === 1) {
      // From where the camera was turned to
      const around = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      view = { ...view, yaw: around.theta, pitch: Math.PI / 2 - around.phi, dist: around.radius };
    }
    open = on;
    character.posing = on;
    if (on) view = frontView();
    controls.enabled = false;
    $("menu").hidden = !on;
    $("open").hidden = on;
    canvas.style.cursor = "";
    if (!on) {
      document.activeElement?.blur();
      mark(null);
    } else if (device === "pad") {
      pushed = true; // the stick may still be held from walking: that chooses nothing
      choose(0);
    }
  }

  function mark(card) {
    chosen?.classList.remove("chosen");
    chosen = card;
    chosen?.classList.add("chosen");
  }

  /** The garment by places from the chosen one, no further than the last; without one, what she wears or the first. */
  function choose(by) {
    const all = [...cards.values()].filter((card) => !card.disabled);
    const now = all.indexOf(chosen);
    const next = now < 0 ? (all.find((card) => card.getAttribute("aria-pressed") === "true") ?? all[0]) : all[THREE.MathUtils.clamp(now + by, 0, all.length - 1)];
    next?.focus({ preventScroll: true });
    mark(next ?? null);
  }

  // ---- Putting on and taking off
  function show() {
    for (const [id, card] of cards) card.setAttribute("aria-pressed", String(items.some((i) => i.id === id && wardrobe.worn(i.slot) === id)));
  }
  async function putOn(item) {
    const card = cards.get(item.id);
    onTrouble("");
    card.setAttribute("aria-busy", "true");
    try {
      await wardrobe.equip(item.id);
    } catch (error) {
      console.error(error);
      onTrouble(`The ${item.name} could not be loaded. Please try again.`);
    }
    card.removeAttribute("aria-busy");
    show();
  }
  function takeOff(item) {
    wardrobe.remove(item.slot);
    canvas.style.cursor = "";
    show();
  }

  function isOverHer(x, y) {
    const corner = new THREE.Vector3();
    const xs = [];
    const ys = [];
    for (const side of [-1, 1]) {
      for (const height of [-1, 1]) {
        // As wide as she is from the front, also when she is turned
        corner.set((side * REACH.width) / 2, 0, 0).applyQuaternion(camera.quaternion);
        corner.add(character.root.position);
        corner.y += REACH.middle + (height * REACH.height) / 2;
        corner.project(camera);
        xs.push(((corner.x + 1) / 2) * innerWidth);
        ys.push(((1 - corner.y) / 2) * innerHeight);
      }
    }
    return x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys);
  }

  function addCard(item) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "garment";
    const picture = Object.assign(new Image(), { src: item.picture ?? "", alt: "", draggable: false });
    card.append(picture, Object.assign(document.createElement("span"), { textContent: item.name }));
    card.disabled = !wardrobe.available(item);
    const worn = () => wardrobe.worn(item.slot) === item.id;
    let drag = null;
    let dragged = false;

    // Tab chooses too; the mouse and a finger do not need the mark.
    card.addEventListener("focus", () => card.matches(":focus-visible") && mark(card));
    card.addEventListener("blur", () => chosen === card && mark(null));
    card.addEventListener("pointerdown", (e) => {
      mark(null);
      dragged = false;
      if (e.button || drag || worn()) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, copy: null };
      card.setPointerCapture(e.pointerId);
    });
    card.addEventListener("pointermove", (e) => {
      if (e.pointerId !== drag?.id) return;
      const [x, y] = [e.clientX - drag.x, e.clientY - drag.y];
      if (!drag.copy) {
        if (Math.hypot(x, y) < SLACK) return;
        dragged = true;
        wardrobe.fetch(item.id);
        const box = picture.getBoundingClientRect();
        drag.copy = picture.cloneNode();
        drag.copy.className = "dragged";
        Object.assign(drag.copy.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
        document.body.append(drag.copy);
        card.classList.add("lifted");
      }
      drag.copy.style.translate = `${x}px ${y}px`;
      target.visible = isOverHer(e.clientX, e.clientY);
    });
    const end = (e) => {
      if (e.pointerId !== drag?.id) return;
      if (drag.copy && e.type === "pointerup" && isOverHer(e.clientX, e.clientY)) putOn(item);
      drag.copy?.remove();
      drag = null;
      target.visible = false;
      card.classList.remove("lifted");
    };
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) card.addEventListener(type, end);

    card.addEventListener("click", (e) => {
      const pressed = e.detail === 0; // Enter, Space or A: they cannot drag, but a drag may have come before
      if (dragged && !pressed) return;
      if (worn()) takeOff(item);
      else if (pressed) putOn(item);
      else card.animate([{ translate: 0 }, { translate: "-18px" }, { translate: 0 }], { duration: 350, easing: "ease-in-out" }); // "that way"
    });
    cards.set(item.id, card);
    $("clothes").append(card);
  }

  // ---- Clicking what she wears
  function wornAt(e) {
    ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), camera);
    let nearest = null;
    for (const item of items) {
      const meshes = wardrobe.meshes(item.id);
      for (const mesh of meshes) mesh.boundingSphere = null; // it was measured in another pose
      const [hit] = ray.intersectObjects(meshes, false);
      if (hit && hit.distance < (nearest?.distance ?? Infinity)) nearest = { item, distance: hit.distance };
    }
    return nearest?.item;
  }
  let press = null;
  canvas.addEventListener("pointerdown", (e) => {
    press = open && e.isPrimary && !e.button ? { x: e.clientX, y: e.clientY } : null;
  });
  canvas.addEventListener("pointermove", (e) => {
    if (open && !e.buttons && e.pointerType === "mouse") canvas.style.cursor = wornAt(e) ? "pointer" : "";
  });
  canvas.addEventListener("pointerup", (e) => {
    if (!open || !press || !e.isPrimary || Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLACK) return;
    const item = wornAt(e);
    if (item) takeOff(item);
  });

  items.forEach(addCard);
  show();
  $("close").addEventListener("click", () => toggle(false));
  controls.enabled = controls.enableZoom = controls.enablePan = false;

  return {
    get open() {
      return open;
    },
    toggle,
    /** What she has on from the start. */
    dress(ids) {
      return Promise.all(items.filter((item) => ids.includes(item.id)).map(putOn));
    },
    resize() {
      if (open) view = frontView();
      if (part === 1) place(view);
    },
    /** input: from controls.read(). Moves the camera, in play too. */
    update(seconds, input) {
      if (open) {
        const push = Math.abs(input.x) > Math.abs(input.y) ? input.x : input.y;
        if (Math.abs(push) < REST) pushed = false;
        else if (!pushed && Math.abs(push) > PUSH) {
          pushed = true;
          choose(Math.sign(push));
        }
        if (input.accept) {
          if (!chosen) choose(0);
          else chosen.click();
        }
      }
      target.position.copy(character.root.position);
      if (part === 1 && open) {
        controls.update();
        return;
      }
      part = THREE.MathUtils.clamp(part + (open ? seconds : -seconds) / RIDE, 0, 1);
      const t = part * part * (3 - 2 * part);
      const play = { target: follow.target, yaw: follow.yaw, pitch: follow.pitch, dist: follow.dist, shift: 0 };
      place(part ? between(play, view, t) : play);
      // The light goes with her, and in the menu it falls on her face.
      const face = character.root.rotation.y;
      room.light.position.copy(character.root.position);
      room.light.rotation.y = Math.atan2(Math.sin(face), Math.cos(face)) * t;
      controls.enabled = open && part === 1;
    },
  };
}
