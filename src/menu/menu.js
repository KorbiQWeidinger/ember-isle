// The menu. The world stands still and blurs behind her; she steps onto the temple's sign, as warm or as frozen as she is in the
// fight. Beside her the four things she carries lie in the four corners of the rune, just as they do on the cross.
import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { ITEMS } from "../items/belt.js";
import { showItem } from "../items/show.js";

const { damp, lerp } = THREE.MathUtils;
const WAY = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const STONE = 0.5; // m, middle to corner of one stone
const GAP = 0.53; // m, middle of the rune to the middle of a stone

/** A stone of the temple whose line turns from ice to fire. */
function stoneOf(model) {
  const heat = { value: 0 };
  const dim = { value: 1 };
  const mesh = model.clone(true);
  mesh.position.set(0, 0, 0);
  mesh.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    o.material = o.material.clone();
    o.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { heat, dim });
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float heat, dim;\nvec3 lineLight;")
        .replace("#include <map_fragment>", `#include <map_fragment>
        {
          vec3 c = diffuseColor.rgb;
          float line = smoothstep(0.35, 0.75, (c.b - c.r) / max(c.b, 0.02)) * smoothstep(0.2, 0.5, c.g);
          vec3 hot = vec3(1.0, 0.2, 0.015) * max(c.g, c.b);
          diffuseColor.rgb = mix(c * dim, mix(c, hot, heat), line);
          lineLight = mix(c * 0.22, hot * 0.7, heat) * line;
        }`)
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += lineLight;");
    };
    o.material.customProgramCacheKey = () => "menu-stone";
  });
  return { mesh, heat, dim };
}

/** hero(): { root, update(dt), take(), back() }, whoever she is at the moment. models(file): a loaded model. ready(): are the
 *  pictures of the stones there? here(id): those of a thing?
 *  leave(): may the menu go? It is asked again and again until it says yes. */
export function createMenu({ renderer, belt, models, ready, here, leave, hero, sound, device, onClose }) {
  const el = document.getElementById("menu");
  const labels = [...el.querySelectorAll("[data-slot]")];
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 40);
  let page = "items";
  let open = false;
  let chosen = 0;
  let held = null; // the direction whose thing is being moved
  let time = 0;
  let stay = null; // gives her back to the world

  // ---- Light: fire from the left, the evening from the right
  const key = new THREE.DirectionalLight(0xffe2c2, 2.5);
  key.position.set(-2.4, 3, 4);
  const warm = new THREE.DirectionalLight(0xff8a3c, 2.4);
  warm.position.set(-4, 1.4, -2.5);
  const cold = new THREE.DirectionalLight(0x7fa8ff, 2.6);
  cold.position.set(4, 2.4, -2);
  scene.add(key, warm, cold, new THREE.HemisphereLight(0xb9bff0, 0x4d3a3c, 1.1));

  // ---- The world she comes from, blurred
  const shots = [0, 1].map(() => new THREE.WebGLRenderTarget(240, 135, { type: THREE.HalfFloatType, depthBuffer: true }));
  const soften = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, step: { value: new THREE.Vector2() } },
    vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `varying vec2 at; uniform sampler2D map; uniform vec2 step;
      void main() {
        vec3 sum = vec3(0.0); float all = 0.0;
        for (int i = -8; i <= 8; i++) { float w = exp(-float(i * i) / 26.0); sum += min(texture2D(map, at + step * float(i)).rgb, 2.0) * w; all += w; }
        gl_FragColor = vec4(sum / all, 1.0);
      }`,
  }));
  const back = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { map: { value: shots[0].texture }, wide: { value: 1 }, fire: { value: new THREE.Vector2(-0.45, -0.1) } },
    vertexShader: "varying vec2 at; void main() { at = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }",
    fragmentShader: `varying vec2 at; uniform sampler2D map; uniform float wide; uniform vec2 fire;
      void main() {
        vec3 c = texture2D(map, at * 0.5 + 0.5).rgb;
        float grey = dot(c, vec3(0.3, 0.5, 0.2));
        c = mix(vec3(grey), c, 0.75) * 0.1 + vec3(0.006, 0.007, 0.017);
        vec2 d = (at - fire) * vec2(wide, 1.0);
        c += vec3(0.15, 0.036, 0.008) * exp(-dot(d, d) * 1.6);
        c *= 1.0 - 0.55 * smoothstep(0.6, 1.5, length(at));
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  back.renderOrder = -2;
  back.frustumCulled = false;
  scene.add(back);
  function photograph(world, eye) {
    renderer.setRenderTarget(shots[0]);
    renderer.render(world, eye);
    const { map, step } = soften.material.uniforms;
    for (let i = 0; i < 6; i++) {
      map.value = shots[i % 2].texture;
      step.value.set(i % 2 ? 0 : 1 / 240, i % 2 ? 1 / 135 : 0);
      renderer.setRenderTarget(shots[(i + 1) % 2]);
      soften.render(renderer);
    }
    renderer.setRenderTarget(null);
  }

  // ---- What she stands on
  const place = new THREE.Group();
  scene.add(place);
  const floor = stoneOf(models("items/pedestal"));
  floor.heat.value = 1;
  floor.dim.value = 0.85;
  floor.mesh.scale.setScalar(1.2);
  place.add(floor.mesh);

  // ---- The rune
  const rune = new THREE.Group();
  scene.add(rune);
  const stones = WAY.map(([x, y]) => {
    const stone = stoneOf(models("items/rune"));
    stone.dim.value = 0.62;
    stone.mesh.scale.set((STONE * 2) / 0.92, STONE * 2, STONE * 2); // Meshy's stone is a little narrower than high
    const group = new THREE.Group().add(stone.mesh);
    group.position.set(x * GAP, y * GAP, 0);
    rune.add(group);
    return { ...stone, group, thing: null, id: undefined };
  });
  const glow = new THREE.PointLight(0xff8a3c, 0, 1.2, 1.6);
  rune.add(glow);

  function fill() {
    belt.slots.forEach((id, i) => {
      const stone = stones[i];
      const mark = `${id}${belt.strength(id)}`;
      if (stone.mark === mark) return;
      stone.mark = mark;
      if (stone.thing) stone.group.remove(stone.thing);
      stone.thing = id && showItem(id, models, !belt.strength(id));
      if (stone.thing) stone.group.add(stone.thing);
    });
  }
  function write() {
    el.dataset.page = page;
    el.dataset.device = device();
    const id = belt.slots[chosen];
    const strong = id ? belt.strength(id) : 0;
    el.querySelector(".name").textContent = id ? ITEMS[id].name : "";
    el.querySelector(".use").textContent = !id ? "" : strong ? ITEMS[id].use : "Still frozen. Find it.";
    el.querySelector(".gems").innerHTML = strong ? [1, 2, 3].map((n) => `<i class="${n <= strong ? "lit" : ""}"></i>`).join("") : "";
    el.querySelector(".gems").setAttribute("aria-label", strong ? `Strength ${strong} of 3` : "");
    el.querySelector(".what").classList.toggle("ice", !strong);
    labels.forEach((b, i) => {
      const one = belt.slots[i];
      b.setAttribute("aria-label", one ? ITEMS[one].name + (belt.strength(one) ? "" : ", not found yet") : "Empty");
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
  /** Into her hands. */
  function take(slot) {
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
      if (over >= 0) swap(slot, over);
    });
    b.addEventListener("pointercancel", () => (drag = null));
    b.addEventListener("click", (e) => e.detail === 0 && take(i)); // a key or a reader
  });
  for (const tab of el.querySelectorAll("[data-tab]")) tab.addEventListener("click", () => turnTo(tab.dataset.tab));
  el.querySelector(".back").addEventListener("click", () => close());

  // ---- Where everything lies: beside her on a wide picture, below her on a tall one
  const spot = new THREE.Vector3();
  function arrange() {
    const [w, h] = [innerWidth, innerHeight];
    const tall = w / h < 1;
    camera.aspect = w / h;
    camera.fov = tall ? 33 : 26;
    camera.position.set(0, tall ? 1.1 : 0.84, 7);
    camera.lookAt(0, tall ? 0 : 0.72, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const high = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 7;
    const wide = high * camera.aspect;
    if (tall) {
      place.scale.setScalar(1.12);
      place.position.set(0, 0.16, 0);
      rune.position.set(0, -0.98, 0);
      rune.scale.setScalar(Math.min(0.72, (wide * 0.92) / (GAP + STONE)));
    } else {
      place.scale.setScalar(1.45);
      place.position.set(Math.max(-wide * 0.46, -1.35), -0.4, 0);
      rune.position.set(Math.min(wide * 0.42, 1.2), 0.86, 0);
      rune.scale.setScalar(0.98);
    }
    back.material.uniforms.wide.value = w / h;
    back.material.uniforms.fire.value.set(place.position.x / wide, tall ? 0.45 : -0.05);
    rune.updateWorldMatrix(true, true);
    const pixels = (STONE * rune.scale.x * h) / high / 2;
    stones.forEach(({ group }, i) => {
      group.getWorldPosition(spot).project(camera);
      Object.assign(labels[i].style, { left: `${(spot.x + 1) * 0.5 * w}px`, top: `${(1 - spot.y) * 0.5 * h}px`, width: `${pixels * 2}px`, height: `${pixels * 2}px` });
    });
    spot.set(rune.position.x, rune.position.y - (GAP + STONE) * rune.scale.x, 0).project(camera);
    el.style.setProperty("--x", `${(spot.x + 1) * 50}%`);
    el.style.setProperty("--y", `${(1 - spot.y) * 0.5 * h}px`);
  }

  let leaving = false;
  function close() {
    if (!open) return;
    leaving = !leave();
    if (leaving) {
      floor.mesh.visible = rune.visible = false; // their pictures went first
      return;
    }
    open = false;
    held = drag = null;
    el.hidden = true;
    stay?.();
    stay = null;
    onClose?.();
  }

  return {
    scene,
    camera,
    arrange,
    get open() {
      return open;
    },
    /** It has been closed, but the world is not ready yet. */
    get leaving() {
      return leaving;
    },
    /** world, eye: what the player saw last. */
    show(world, eye) {
      if (open) return;
      photograph(world, eye);
      const her = hero();
      const { root } = her;
      const [parent, at, turn, size] = [root.parent, root.position.clone(), root.rotation.clone(), root.scale.clone()];
      place.add(root);
      root.position.set(0, 0.004, 0);
      root.rotation.set(0, 0.32, 0);
      root.scale.setScalar(1);
      her.rest?.();
      stay = () => {
        parent.add(root);
        root.position.copy(at);
        root.rotation.copy(turn);
        root.scale.copy(size);
      };
      open = true;
      page = "items";
      chosen = Math.max(0, belt.slots.indexOf(belt.hand));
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
      if (m.next || m.last) turnTo(page === "items" ? "controls" : "items");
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
      floor.mesh.visible = ready();
      rune.visible = page === "items" && ready();
      const scale = (camera.aspect < 1 ? 0.9 : 1) * 0.86;
      stones.forEach((stone, i) => {
        const on = i === chosen;
        const inHand = belt.slots[i] === belt.hand;
        const lifted = held === i || (drag?.slot === i && drag.far);
        stone.heat.value = damp(stone.heat.value, inHand ? 1 : on ? 0.72 : 0, 9, dt);
        stone.dim.value = damp(stone.dim.value, on ? 1 : 0.6, 10, dt);
        stone.group.position.z = damp(stone.group.position.z, on ? 0.16 : 0, 12, dt);
        const { thing } = stone;
        if (!thing) return;
        thing.visible = thing.userData.frozen || here(belt.slots[i]);
        const unit = (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 14) / innerHeight / rune.scale.x; // m in a pixel
        const [dx, dy] = lifted && drag ? [drag.dx * unit, -drag.dy * unit] : [0, 0];
        thing.position.x = drag?.slot === i ? dx : damp(thing.position.x, 0, 14, dt);
        thing.position.y = drag?.slot === i ? dy : damp(thing.position.y, Math.sin(time * 1.4 + i) * 0.008, 14, dt);
        thing.position.z = damp(thing.position.z || 0.3, lifted ? 0.6 : 0.3, 12, dt);
        thing.rotation.y = on ? Math.sin(time * 0.9) * 0.4 : 0.12;
        const big = scale * (thing.userData.frozen ? 0.8 : 0.82) * (on ? 1.12 : 1) * (lifted ? 1.1 : 1);
        thing.scale.setScalar(damp(thing.scale.x === 1 ? big : thing.scale.x, big, 14, dt));
      });
      const { group } = stones[chosen];
      glow.position.set(group.position.x, group.position.y - 0.1, 0.5);
      glow.intensity = damp(glow.intensity, belt.strength(belt.slots[chosen]) ? 0.45 : 0, 8, dt) * lerp(0.95, 1.05, Math.random());
    },
    /** For the first look without a hitch. */
    async warm() {
      const { root } = hero();
      const { parent } = root;
      fill();
      place.add(root);
      const ready = renderer.compileAsync(scene, camera);
      parent.add(root);
      await ready;
    },
  };
}
