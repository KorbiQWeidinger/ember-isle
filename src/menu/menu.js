// The menu. The world stands still and blurs behind her; she steps onto the temple's sign, as warm or as frozen as she is in the
// fight. Beside her the four things she carries lie in the four corners of the rune, just as they do on the cross.
import { BlurPostProcess, Constants, CreatePlane, PointLight, RenderTargetTexture, TargetCamera, Texture, Vector2, Vector3 } from "../core/babylon.js";
import { lightUp, MENU, only, onLayer, WORLD } from "../core/layers.js";
import { colour, lerp, near, rad } from "../core/numbers.js";
import { shade, surface, twin, uniform } from "../core/shade.js";
import { copyOf, holder, meshesOf, show, whereIs } from "../core/space.js";
import { ITEMS } from "../items/belt.js";
import { showItem } from "../items/show.js";

const WAY = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const STONE = 0.5; // m, middle to corner of one stone
const GAP = 0.53; // m, middle of the rune to the middle of a stone
const AWAY = 1e6; // m, there the haze begins while it is open

/** A stone of the temple whose line turns from ice to fire. */
function stoneOf({ root }) {
  const heat = uniform(0);
  const dim = uniform(1);
  const mesh = copyOf(root);
  mesh.position.setAll(0);
  for (const part of meshesOf(mesh)) {
    part.alwaysSelectAsActiveMesh = true;
    part.material = shade(twin(part.material, "menu stone"), "menu stone", {
      uniforms: { heat, dim },
      fragment: {
        pars: "vec3 lineLight;",
        albedo: /* glsl */ `{
          vec3 c = surfaceAlbedo;
          float line = smoothstep(0.35, 0.75, (c.b - c.r) / max(c.b, 0.02)) * smoothstep(0.2, 0.5, c.g);
          vec3 hot = vec3(1.0, 0.2, 0.015) * max(c.g, c.b);
          surfaceAlbedo = mix(c * dim, mix(c, hot, heat), line);
          lineLight = mix(c * 0.22, hot * 0.7, heat) * line;
        }`,
        light: "finalEmissive += lineLight;",
      },
    });
  }
  return { mesh, heat, dim };
}

/** What the player saw last, blurred and dark, as a wall behind the menu. */
function createBehind(scene, camera) {
  const photo = new RenderTargetTexture("the world", { width: 240, height: 135 }, scene, { generateMipMaps: false, type: Constants.TEXTURETYPE_HALF_FLOAT });
  photo.renderList = null;
  photo.wrapU = photo.wrapV = Texture.CLAMP_ADDRESSMODE;
  for (const way of [new Vector2(1, 0), new Vector2(0, 1)]) {
    photo.addPostProcess(new BlurPostProcess("blur", way, 37, 1, null, Texture.BILINEAR_SAMPLINGMODE, scene.getEngine(), false, Constants.TEXTURETYPE_HALF_FLOAT));
  }
  const [wide, fire] = [uniform(1), uniform(new Vector2(-0.45, -0.1), "vec2")];
  const wall = CreatePlane("the world behind", { size: 2 }, scene);
  Object.assign(wall, { parent: camera, layerMask: MENU, alwaysSelectAsActiveMesh: true });
  wall.material = shade(surface("the world behind", scene, { unlit: true, backFaceCulling: false, fogEnabled: false }), "behind the menu", {
    uniforms: { wide, fire },
    pictures: { photo: { value: photo } },
    vertex: { pars: "varying vec2 onScreen;", end: "onScreen = position.xy;" },
    fragment: {
      pars: "varying vec2 onScreen; uniform sampler2D photo;",
      albedo: /* glsl */ `{
        vec3 c = min(texture2D(photo, onScreen * 0.5 + 0.5).rgb, 2.0);
        float grey = dot(c, vec3(0.3, 0.5, 0.2));
        c = mix(vec3(grey), c, 0.75) * 0.1 + vec3(0.006, 0.007, 0.017);
        vec2 d = (onScreen - fire) * vec2(wide, 1.0);
        c += vec3(0.15, 0.036, 0.008) * exp(-dot(d, d) * 1.6);
        surfaceAlbedo = c * (1.0 - 0.55 * smoothstep(0.6, 1.5, length(onScreen)));
      }`,
    },
  });
  return {
    fire,
    take(eye) {
      photo.activeCamera = eye;
      photo.render();
    },
    /** high, broad: half of what the camera sees at a distance of 1 m. */
    fit(high, broad) {
      const far = camera.maxZ * 0.9;
      wall.position.z = -far;
      wall.scaling.set(broad * far, high * far, 1);
      wide.value = broad / high;
    },
  };
}

/** hero(): { root, update(dt), take(), back() }, whoever she is at the moment. models(file): a loaded model. ready(): are the
 *  pictures of the stones there? here(id): those of a thing?
 *  clothes: from clothes.js, shown on the same rune as the belt. words: from words.js, for the subtitles.
 *  leave(): may the menu go? It is asked again and again until it says yes. */
export function createMenu({ scene, eye, finish, belt, clothes, words, models, ready, here, leave, hero, sound, device, onClose }) {
  const el = document.getElementById("menu");
  const labels = [...el.querySelectorAll("[data-slot]")];
  const camera = new TargetCamera("menu", new Vector3(0, 1, 7), scene);
  Object.assign(camera, { minZ: 0.1, maxZ: 40, layerMask: MENU });
  const PAGES = ["items", "clothes", "controls"];
  let page = "items";
  const shelf = () => (page === "clothes" ? clothes : belt); // what lies on the rune
  const things = () => (page === "clothes" ? clothes.things : ITEMS);
  let open = false;
  let chosen = 0;
  let held = null; // the direction whose thing is being moved
  let time = 0;
  let stay = null; // gives her back to the world

  // ---- Light: fire from the left, the evening from the right
  const suns = [[0xffe2c2, 2.5, [-2.4, 3, 4]], [0xff8a3c, 2.4, [-4, 1.4, -2.5]], [0x7fa8ff, 2.6, [4, 2.4, -2]]];
  const lights = lightUp(scene, MENU, suns, [0xb9bff0, 0x4d3a3c, 1.1]);
  const behind = createBehind(scene, camera);

  // ---- What she stands on
  const place = holder("menu", scene);
  const floor = stoneOf(models("items/pedestal"));
  floor.heat.value = 1;
  floor.dim.value = 0.85;
  floor.mesh.scaling.setAll(1.2);
  floor.mesh.parent = place;

  // ---- The rune
  const rune = holder("rune", scene);
  const stones = WAY.map(([x, y]) => {
    const stone = stoneOf(models("items/rune"));
    stone.dim.value = 0.62;
    stone.mesh.scaling.set((STONE * 2) / 0.92, STONE * 2, STONE * 2); // Meshy's stone is a little narrower than high
    const group = holder("stone", scene, stone.mesh);
    group.position.set(x * GAP, y * GAP, 0);
    group.parent = rune;
    return { ...stone, group, thing: null, id: undefined };
  });
  const glow = only(new PointLight("glow", Vector3.Zero(), scene), MENU);
  glow.diffuse = glow.specular = colour(0xff8a3c);
  Object.assign(glow, { range: 1.2, parent: rune });
  onLayer(place, MENU);
  onLayer(rune, MENU);
  const away = () => {
    show(place, open);
    show(rune, open);
    for (const light of [...lights, glow]) light.setEnabled(open);
  };

  function fill() {
    shelf().slots.forEach((id, i) => {
      const stone = stones[i];
      const mark = `${id}${shelf().strength(id)}`;
      if (stone.mark === mark) return;
      stone.mark = mark;
      stone.thing?.root.dispose();
      stone.thing = id && { ...showItem(id, models, !shelf().strength(id), things()), size: null };
      if (!stone.thing) return;
      stone.thing.root.parent = stone.group;
      stone.thing.root.position.z = 0.3;
      onLayer(stone.thing.root, MENU);
    });
  }
  function write() {
    el.dataset.page = page;
    el.dataset.device = device();
    const id = shelf().slots[chosen];
    const strong = id ? shelf().strength(id) : 0;
    const worn = page === "clothes";
    el.querySelector(".name").textContent = id ? things()[id].name : "";
    el.querySelector(".use").textContent = !id ? "" : strong ? things()[id].use : "Still frozen. Find it.";
    el.querySelector(".wear").hidden = !worn || clothes.worn;
    el.querySelector(".subtitles b").textContent = words.subtitles ? "On" : "Off";
    el.querySelector(".gems").innerHTML = strong && !worn ? [1, 2, 3].map((n) => `<i class="${n <= strong ? "lit" : ""}"></i>`).join("") : "";
    el.querySelector(".gems").setAttribute("aria-label", strong && !worn ? `Strength ${strong} of 3` : "");
    el.querySelector(".what").classList.toggle("ice", !strong);
    labels.forEach((b, i) => {
      const one = shelf().slots[i];
      b.setAttribute("aria-label", one ? things()[one].name + (shelf().strength(one) ? "" : ", not found yet") : "Empty");
      b.setAttribute("aria-pressed", String(i === chosen));
      b.classList.toggle("held", held === i);
    });
    for (const tab of el.querySelectorAll("[data-tab]")) tab.setAttribute("aria-current", String(tab.dataset.tab === page));
  }
  function choose(slot) {
    if (slot !== chosen) sound?.play("step-stone", { volume: 0.35, rate: 1.5 });
    chosen = slot;
    write();
  }
  /** Into her hands, or all her clothes at once. */
  function take(slot) {
    if (page === "clothes") return clothes.take() && close();
    choose(slot);
    if (belt.take(slot)) {
      stones[slot].heat.value = 1.8;
      sound?.play("shield-up", { volume: 0.6 });
    }
    write();
  }
  /** What lies in these two directions changes places. */
  function swap(a, b) {
    const id = belt.slots[a] ?? belt.slots[b];
    if (a === b || !id) return;
    belt.put(id, belt.slots[a] ? b : a);
    sound?.play("step-stone", { volume: 0.7, rate: 0.8 });
    fill();
    choose(b);
  }
  function turnTo(next) {
    page = next;
    held = null;
    const { slots } = shelf();
    if (page !== "controls" && !slots[chosen]) chosen = slots.findIndex(Boolean);
    if (page !== "controls") fill();
    write();
  }
  function subtitles() {
    words.subtitles = !words.subtitles;
    write();
  }

  // ---- Fingers and mouse
  let drag = null;
  labels.forEach((b, i) => {
    b.addEventListener("pointerdown", (e) => {
      b.setPointerCapture(e.pointerId);
      drag = { slot: i, x: e.clientX, y: e.clientY, dx: 0, dy: 0, far: false };
      choose(i);
    });
    b.addEventListener("pointermove", (e) => {
      if (!drag) return;
      drag.dx = e.clientX - drag.x;
      drag.dy = e.clientY - drag.y;
      drag.far ||= Math.hypot(drag.dx, drag.dy) > 12;
    });
    b.addEventListener("pointerup", (e) => {
      if (!drag) return;
      const { slot, far } = drag;
      drag = null;
      if (!far) return take(slot);
      const over = labels.findIndex((l) => l !== b && document.elementsFromPoint(e.clientX, e.clientY).includes(l));
      if (over >= 0 && page === "items") swap(slot, over);
    });
    b.addEventListener("pointercancel", () => (drag = null));
    b.addEventListener("click", (e) => e.detail === 0 && take(i)); // a key or a reader
  });
  for (const tab of el.querySelectorAll("[data-tab]")) tab.addEventListener("click", () => turnTo(tab.dataset.tab));
  el.querySelector(".wear").addEventListener("click", () => take(chosen));
  el.querySelector(".subtitles").addEventListener("click", subtitles);
  el.querySelector(".back").addEventListener("click", () => close());

  // ---- Where everything lies: beside her on a wide picture, below her on a tall one
  const spot = new Vector3();
  function arrange() {
    const [w, h] = [innerWidth, innerHeight];
    const tall = w / h < 1;
    camera.fov = rad(tall ? 33 : 26);
    camera.position.set(0, tall ? 1.1 : 0.84, 7);
    camera.setTarget(new Vector3(0, tall ? 0 : 0.72, 0));
    const high = Math.tan(camera.fov / 2) * 7;
    const wide = (high * w) / h;
    if (tall) {
      place.scaling.setAll(1.12);
      place.position.set(0, 0.16, 0);
      rune.position.set(0, -0.98, 0);
      rune.scaling.setAll(Math.min(0.72, (wide * 0.92) / (GAP + STONE)));
    } else {
      place.scaling.setAll(1.45);
      place.position.set(Math.max(-wide * 0.46, -1.35), -0.4, 0);
      rune.position.set(Math.min(wide * 0.42, 1.2), 0.86, 0);
      rune.scaling.setAll(0.98);
    }
    behind.fit(high / 7, wide / 7);
    behind.fire.value.set(place.position.x / wide, tall ? 0.45 : -0.05);
    const onScreen = (point) => Vector3.TransformCoordinatesToRef(point, camera.getViewMatrix(true).multiply(camera.getProjectionMatrix(true)), spot);
    const pixels = (STONE * rune.scaling.x * h) / high / 2;
    stones.forEach(({ group }, i) => {
      onScreen(whereIs(group, spot));
      Object.assign(labels[i].style, { left: `${(spot.x + 1) * 0.5 * w}px`, top: `${(1 - spot.y) * 0.5 * h}px`, width: `${pixels * 2}px`, height: `${pixels * 2}px` });
    });
    onScreen(spot.set(rune.position.x, rune.position.y - (GAP + STONE) * rune.scaling.x, 0));
    el.style.setProperty("--x", `${(spot.x + 1) * 50}%`);
    el.style.setProperty("--y", `${(1 - spot.y) * 0.5 * h}px`);
  }

  let leaving = false;
  function close() {
    if (!open) return;
    leaving = !leave();
    if (leaving) {
      show(floor.mesh, false); // their pictures went first
      show(rune, false);
      return;
    }
    open = false;
    held = drag = null;
    el.hidden = true;
    stay?.();
    stay = null;
    away();
    onClose?.();
  }

  arrange();
  return {
    arrange,
    get open() {
      return open;
    },
    /** It has been closed, but the world is not ready yet. */
    get leaving() {
      return leaving;
    },
    /** The world stops, and stays as a picture. first: the page. */
    show(first = "items") {
      if (open) return;
      behind.take(eye);
      const her = hero();
      const { root } = her;
      const [at, turn, size] = [root.position.clone(), root.rotation.clone(), root.scaling.clone()];
      const air = [scene.fogStart, scene.fogEnd, scene.environmentIntensity];
      [scene.fogStart, scene.fogEnd, scene.environmentIntensity] = [AWAY, 2 * AWAY, 0];
      root.parent = place;
      root.position.set(0, 0.004, 0);
      root.rotation.set(0, 0.32, 0);
      root.scaling.setAll(1);
      onLayer(root, MENU);
      scene.activeCamera = camera;
      finish.addCamera(camera);
      her.rest?.();
      stay = () => {
        root.parent = null;
        root.position.copyFrom(at);
        root.rotation.copyFrom(turn);
        root.scaling.copyFrom(size);
        onLayer(root, WORLD);
        [scene.fogStart, scene.fogEnd, scene.environmentIntensity] = air;
        finish.removeCamera(camera);
        scene.activeCamera = eye;
      };
      open = true;
      away();
      page = first;
      chosen = page === "items" ? Math.max(0, belt.slots.indexOf(belt.hand)) : 0;
      fill();
      arrange();
      write();
      el.hidden = false;
      this.her = her;
    },
    close,
    /** wishes: from input.js, with the buttons that only the menu knows. */
    update(dt, wishes) {
      time += dt;
      if (leaving) return close();
      if (el.dataset.device !== device()) write();
      const { menu: m = {} } = wishes;
      if (wishes.pause || m.back) {
        if (held === null) return close();
        held = null;
        write();
      }
      if (m.next || m.last) turnTo(PAGES[(PAGES.indexOf(page) + (m.next ? 1 : PAGES.length - 1)) % PAGES.length]);
      if (page === "controls" && m.accept) subtitles();
      if (page === "clothes") {
        if (m.way !== undefined && clothes.slots[m.way]) choose(m.way);
        if (m.accept) return take(chosen);
      }
      if (page === "items") {
        if (m.way !== undefined) {
          if (held !== null) {
            swap(held, m.way);
            held = null;
            write();
          } else choose(m.way);
        }
        if (m.accept) take(chosen);
        if (m.move) {
          held = held === null && belt.slots[chosen] ? chosen : null;
          write();
        }
      }
      this.her.update(dt);
      show(floor.mesh, ready());
      show(rune, page !== "controls" && ready());
      const scale = (innerWidth < innerHeight ? 0.9 : 1) * 0.86;
      const damp = (from, to, rate) => from + (to - from) * near(rate, dt);
      stones.forEach((stone, i) => {
        const on = i === chosen;
        const inHand = page === "clothes" ? clothes.worn && Boolean(clothes.slots[i]) : belt.slots[i] === belt.hand;
        const lifted = page === "items" && (held === i || (drag?.slot === i && drag.far));
        stone.heat.value = damp(stone.heat.value, inHand ? 1 : on ? 0.72 : 0, 9);
        stone.dim.value = damp(stone.dim.value, on ? 1 : 0.6, 10);
        stone.group.position.z = damp(stone.group.position.z, on ? 0.16 : 0, 12);
        const { thing } = stone;
        if (!thing) return;
        const { root, frozen } = thing;
        show(root, page === "clothes" || frozen || here(belt.slots[i]));
        const unit = (Math.tan(camera.fov / 2) * 14) / innerHeight / rune.scaling.x; // m in a pixel
        const [dx, dy] = lifted && drag ? [drag.dx * unit, -drag.dy * unit] : [0, 0];
        root.position.x = lifted && drag ? dx : damp(root.position.x, 0, 14);
        root.position.y = lifted && drag ? dy : damp(root.position.y, Math.sin(time * 1.4 + i) * 0.008, 14);
        root.position.z = damp(root.position.z, lifted ? 0.6 : 0.3, 12);
        root.rotation.y = on ? Math.sin(time * 0.9) * 0.4 : 0.12;
        const big = scale * (frozen ? 0.8 : 0.82) * (on ? 1.12 : 1) * (lifted ? 1.1 : 1);
        thing.size = damp(thing.size ?? big, big, 14);
        root.scaling.setAll(thing.size);
      });
      const { group } = stones[chosen];
      glow.position.set(group.position.x, group.position.y - 0.1, 0.5);
      glow.intensity = damp(glow.intensity, shelf().strength(shelf().slots[chosen]) ? 0.45 : 0, 8) * lerp(0.95, 1.05, Math.random());
    },
    /** For the first look without a hitch. */
    async warm() {
      const { root } = hero();
      fill();
      open = true;
      away();
      onLayer(root, MENU);
      await Promise.all([place, rune, root].flatMap(meshesOf).map((mesh) => mesh.material?.forceCompilationAsync(mesh)));
      onLayer(root, WORLD);
      open = false;
      away();
    },
  };
}
