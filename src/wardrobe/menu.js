// The wardrobe menu: he stands in A pose on the left, the clothes are on the right. Drag one onto him to put it on, click it
// (on him or in the list) to take it off.
import * as THREE from "three";

const REACH = { width: 1.25, height: 1.95, middle: 0.93 }; // metres he takes up in A pose
const SLACK = 6; // pixels a click may wander
const $ = (id) => document.getElementById(id);

export function createMenu({ character, wardrobe, items, camera, controls, canvas, target, onTrouble }) {
  const cards = new Map();
  const ray = new THREE.Raycaster();
  let open = false;
  let before; // where the camera was
  let ride; // the camera on its way
  let shift = 0; // how far he stands left of the middle, as a share of the width

  // ---- The camera: straight in front of him, with him in the left part of the picture
  const narrow = () => innerWidth / innerHeight < 0.8;
  function frontView() {
    const share = narrow() ? 0.6 : 0.5;
    const tall = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const far = Math.max(REACH.height / 0.88 / tall, REACH.width / share / (tall * camera.aspect));
    const middle = new THREE.Vector3(0, REACH.middle, 0);
    return { position: new THREE.Vector3(0, 0.12, 1).setLength(far).add(middle), target: middle, shift: narrow() ? 0.2 : 0.18 };
  }
  function place(view) {
    camera.position.copy(view.position);
    controls.target.copy(view.target);
    shift = view.shift;
    if (shift) camera.setViewOffset(innerWidth, innerHeight, shift * innerWidth, 0, innerWidth, innerHeight);
    else camera.clearViewOffset();
  }
  const here = () => ({ position: camera.position.clone(), target: controls.target.clone(), shift });
  function goTo(view) {
    ride = { from: here(), to: view, part: 0 };
    controls.enabled = false;
  }

  function toggle(on) {
    if (on === open) return;
    open = on;
    character.posing = on;
    if (on) before = ride ? ride.to : here();
    goTo(on ? frontView() : before);
    controls.enableZoom = controls.enablePan = !on;
    $("menu").hidden = !on;
    $("controls").hidden = on;
    canvas.style.cursor = "";
    $(on ? "close" : "open").focus({ preventScroll: true, focusVisible: false });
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

  function isOverHim(x, y) {
    const corner = new THREE.Vector3();
    const xs = [];
    const ys = [];
    for (const side of [-1, 1]) {
      for (const height of [-1, 1]) {
        // As wide as he is from the front, also when he is turned
        corner.set((side * REACH.width) / 2, 0, 0).applyQuaternion(camera.quaternion);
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

    card.addEventListener("pointerdown", (e) => {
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
      target.visible = isOverHim(e.clientX, e.clientY);
    });
    const end = (e) => {
      if (e.pointerId !== drag?.id) return;
      if (drag.copy && e.type === "pointerup" && isOverHim(e.clientX, e.clientY)) putOn(item);
      drag.copy?.remove();
      drag = null;
      target.visible = false;
      card.classList.remove("lifted");
    };
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) card.addEventListener(type, end);

    card.addEventListener("click", (e) => {
      if (dragged) return;
      if (worn()) takeOff(item);
      else if (e.detail === 0) putOn(item); // Enter or space: a keyboard cannot drag
      else card.animate([{ translate: 0 }, { translate: "-18px" }, { translate: 0 }], { duration: 350, easing: "ease-in-out" }); // "that way"
    });
    cards.set(item.id, card);
    $("clothes").append(card);
  }

  // ---- Clicking what he wears
  function wornAt(e) {
    ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), camera);
    let nearest = null;
    for (const item of items) {
      const garment = wardrobe.garment(item.id);
      if (!garment) continue;
      garment.boundingSphere = null; // it was measured in another pose
      const [hit] = ray.intersectObject(garment, false);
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
  $("open").addEventListener("click", () => toggle(true));
  $("close").addEventListener("click", () => toggle(false));
  addEventListener("keydown", (e) => e.key === "Escape" && toggle(false));

  return {
    resize() {
      if (!open) return;
      ride = null;
      controls.enabled = true;
      place(frontView());
    },
    update(seconds) {
      if (!ride) return;
      ride.part = Math.min(ride.part + seconds / 0.6, 1);
      const t = ride.part * ride.part * (3 - 2 * ride.part);
      const { from, to } = ride;
      place({
        position: from.position.clone().lerp(to.position, t),
        target: from.target.clone().lerp(to.target, t),
        shift: THREE.MathUtils.lerp(from.shift, to.shift, t),
      });
      if (ride.part < 1) return;
      ride = null;
      controls.enabled = true;
    },
  };
}
