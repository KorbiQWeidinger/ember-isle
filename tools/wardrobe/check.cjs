// Acceptance check of the dressing room in a real browser. Needs Playwright (npm i -g playwright) and a running preview:
//   npm run build && npx vite preview --port 5199
//   NODE_PATH=$(npm root -g) node tools/wardrobe/check.cjs [http://localhost:5199] [folder for pictures] [only these parts: swapping,play,menu,touch,trouble,caped-coat,ember-coat,travel-trousers,armored-trousers]
const { chromium } = require("playwright");
const { mkdirSync, writeFileSync } = require("node:fs");

const site = process.argv[2] ?? "http://localhost:5199";
const out = process.argv[3] ?? "tools/out/wardrobe";
mkdirSync(out, { recursive: true });
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail && `  (${detail})`}`);
};

async function open(browser, size = { width: 1200, height: 800 }) {
  const page = await browser.newPage({ viewport: size });
  const glbs = [];
  const errors = [];
  page.on("request", (r) => r.url().endsWith(".glb") && glbs.push(new URL(r.url()).pathname));
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${site}/wardrobe/?inspect`);
  await page.waitForFunction("window.room", null, { timeout: 60000 });
  return { page, glbs, errors };
}
const press = (page, name) => page.getByRole("button", { name }).click();
/** Opens the menu and waits until he stands still in it. */
async function openMenu(page) {
  await press(page, "Wardrobe");
  await page.waitForFunction("room.character.posing && room.orbit.enabled && room.character.actions[room.character.move].getEffectiveWeight() === 0", null, { timeout: 60000 });
}
/** Where a point on him is on the screen; height in metres. */
const onHim = (page, height) => page.evaluate((height) => {
  const p = room.character.root.localToWorld(new room.THREE.Vector3(0.06, height, 0)).project(room.camera);
  return { x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight };
}, height);
async function drag(page, name, to) {
  const box = await page.getByRole("button", { name }).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  await page.mouse.down();
  await page.mouse.move(to.x + 40, to.y, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 2 });
  await page.mouse.up();
}
/** Holds W until he walks at full speed. */
async function walk(page) {
  await page.keyboard.down("KeyW");
  await page.waitForFunction("room.character.actions.walk.getEffectiveWeight() === 1 && room.player.speed > 1.1499", null, { timeout: 60000 });
}
const wears = (page, id) => page.waitForFunction((want) => room.wardrobe.worn("legs") === want, id, { timeout: 60000 });

// ---- Swapping mid-stride, with the animation running
async function swapping(browser) {
  const { page, glbs, errors } = await open(browser);
  const state = () => page.evaluate(() => {
    const { character: c, scene } = room;
    window.first ??= { skeleton: c.skeleton, mixer: c.mixer, root: c.root, action: c.actions.walk, bones: [...c.skeleton.bones] };
    let bones = 0;
    const skinned = [];
    scene.traverse((o) => {
      if (o.isBone) bones++;
      if (o.isSkinnedMesh) skinned.push(o);
    });
    return {
      same: first.skeleton === c.skeleton && first.mixer === c.mixer && first.root === c.root && first.bones.every((b, i) => b === c.skeleton.bones[i]),
      bones,
      meshes: skinned.length,
      oneSkeleton: skinned.every((m) => m.skeleton === c.skeleton),
      time: c.actions.walk.time,
      total: c.mixer.time,
      hidden: c.mesh.material.filter((m) => !m.visible).length,
      weight: c.actions.walk.getEffectiveWeight(),
    };
  });
  await walk(page);
  const start = await state();
  check("one character file loaded, no trousers yet", glbs.join() === "/models/ember-man.glb", glbs.join());

  // Swapped while the loop is stopped for a moment, so that "the same animation time" can be compared exactly.
  const swapExactly = async (name, id) => {
    await page.evaluate("room.renderer.setAnimationLoop(null)");
    const before = await state();
    await page.evaluate((id) => (id ? room.wardrobe.equip(id) : room.wardrobe.remove("legs")), id);
    const after = await state();
    await page.evaluate("room.renderer.setAnimationLoop(room.frame)");
    check(`${name}: animation time unchanged by the swap`, after.time === before.time && after.total === before.total, `walk at ${after.time.toFixed(4)} s`);
    check(`${name}: same skeleton, bones and mixer; one skeleton in the scene`, after.same && after.oneSkeleton && after.bones === 56);
    check(`${name}: ${id ? "body under the trousers hidden" : "base layer back"}`, after.hidden === (id ? 1 : 0) && after.meshes === (id ? 2 : 1));
  };
  await swapExactly("Travel Trousers", "travel-trousers");
  await swapExactly("Armored Trousers", "armored-trousers");
  await swapExactly("Base Layer", null);
  await swapExactly("Travel Trousers", "travel-trousers");

  // And with the loop running: the walk goes on, never back to its start.
  const running = await page.evaluate(async () => {
    const { character: c, wardrobe } = room;
    const walk = c.actions.walk;
    const length = walk.getClip().duration;
    let last = c.mixer.time;
    let phase = walk.time;
    let worst = 0;
    for (let i = 0; i < 12; i++) {
      if (i % 3) await wardrobe.equip(i % 3 === 1 ? "travel-trousers" : "armored-trousers");
      else wardrobe.remove("legs");
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const step = c.mixer.time - last;
      const moved = (walk.time - phase + length) % length;
      worst = Math.max(worst, Math.abs(moved - step * walk.timeScale));
      last = c.mixer.time;
      phase = walk.time;
    }
    return worst;
  });
  check("12 swaps while walking: the walk never jumps", running < 1e-4, `largest difference ${running.toExponential(1)} s`);
  check("network: one character, one download of each garment after putting one on 11 times",
    glbs.join() === "/models/ember-man.glb,/wardrobe/travel-trousers.glb,/wardrobe/armored-trousers.glb", glbs.join(", "));
  check("still the same character as at the start", start.same && (await state()).same);
  const fit = await page.evaluate(() => {
    let g;
    room.scene.traverse((o) => { if (o.isSkinnedMesh && o !== room.character.mesh) g = o; });
    return g.userData;
  });
  check("joint mapping", fit.joints >= 9 && fit.drift < 5e-4, `${fit.joints} joints checked, bind poses differ by at most ${(fit.drift * 1000).toFixed(4)} mm`);
  check("no errors in the console", !errors.length, errors.join("; "));
  await page.close();
}

// ---- The menu: A pose, drag to put on, click to take off
async function menu(browser, size) {
  const label = `menu ${size.width}x${size.height}`;
  const { page, glbs, errors } = await open(browser, size);
  await walk(page);
  await page.keyboard.up("KeyW");
  await page.evaluate(() => (window.first = { skeleton: room.character.skeleton, mixer: room.character.mixer, mesh: room.character.mesh }));
  await openMenu(page);

  const pose = await page.evaluate(() => {
    const { THREE, character: c } = room;
    let off = 0;
    c.skeleton.bones.forEach((bone, i) => {
      const bound = new THREE.Vector3().setFromMatrixPosition(c.skeleton.boneInverses[i].clone().invert());
      off = Math.max(off, c.root.worldToLocal(bone.getWorldPosition(new THREE.Vector3())).distanceTo(bound));
    });
    return off;
  });
  check(`${label}: he stands in the A pose of his own skeleton`, pose < 1e-4, `off by at most ${(pose * 1000).toFixed(3)} mm`);
  const hips = await onHim(page, 0.75);
  check(`${label}: he stands on the left`, hips.x < size.width * 0.42 && hips.x > size.width * 0.2);
  check(`${label}: nothing is downloaded by looking`, glbs.length === 1);

  await drag(page, "Travel Trousers", { x: size.width * 0.75, y: size.height * 0.95 });
  await page.waitForTimeout(300);
  const dropped = await page.evaluate("room.wardrobe.worn('legs')");
  check(`${label}: dropped beside him, nothing happens`, dropped === null);
  await drag(page, "Travel Trousers", hips);
  await wears(page, "travel-trousers");
  check(`${label}: dragged onto him, he wears it`, (await page.getByRole("button", { name: "Travel Trousers" }).getAttribute("aria-pressed")) === "true");
  await page.screenshot({ path: `${out}/menu-${size.width}.png` });
  await drag(page, "Armored Trousers", hips);
  await wears(page, "armored-trousers");
  check(`${label}: another one takes its place`, (await page.getByRole("button", { name: "Travel Trousers" }).getAttribute("aria-pressed")) === "false");

  const shirt = await onHim(page, 1.25);
  await page.mouse.click(shirt.x, shirt.y);
  check(`${label}: a click on his shirt takes nothing off`, (await page.evaluate("room.wardrobe.worn('legs')")) === "armored-trousers");
  const thigh = await page.evaluate(() => {
    const p = room.character.skeleton.bones.find((b) => b.name === "mixamorigLeftLeg").getWorldPosition(new room.THREE.Vector3()).project(room.camera);
    return { x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight };
  });
  await page.mouse.click(thigh.x, thigh.y);
  await wears(page, null);
  check(`${label}: a click on the trousers he wears takes them off`, true);
  await drag(page, "Travel Trousers", hips);
  await wears(page, "travel-trousers");
  await press(page, "Travel Trousers");
  await wears(page, null);
  check(`${label}: so does a click on them in the list`, true);
  await press(page, "Armored Trousers");
  await page.waitForTimeout(300);
  check(`${label}: a click puts nothing on`, (await page.evaluate("room.wardrobe.worn('legs')")) === null);
  await page.getByRole("button", { name: "Armored Trousers" }).focus();
  await page.keyboard.press("Enter");
  await wears(page, "armored-trousers");
  check(`${label}: the keyboard puts on too`, true);

  await page.keyboard.press("Escape");
  await walk(page);
  const after = await page.evaluate(() => {
    const { character: c, scene } = room;
    const bones = [];
    scene.traverse((o) => o.isBone && bones.push(o));
    const walk = c.actions.walk;
    return { same: first.skeleton === c.skeleton && first.mixer === c.mixer && first.mesh === c.mesh, bones: bones.length, walking: walk.isRunning(), worn: room.wardrobe.worn("legs") };
  });
  check(`${label}: closed, he walks again in the new trousers, still one character`, after.same && after.bones === 56 && after.walking && after.worn === "armored-trousers");
  check(`${label}: network: one character, each garment once`, glbs.length === 3 && new Set(glbs).size === 3, glbs.join(", "));
  check(`${label}: no errors in the console`, !errors.length, errors.join("; "));
  await page.close();
}

// ---- The same with a finger
async function touch(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 750 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto(`${site}/wardrobe/?inspect`);
  await page.waitForFunction("window.room", null, { timeout: 60000 });
  await openMenu(page);
  const to = await onHim(page, 0.75);
  const box = await page.getByRole("button", { name: "Travel Trousers" }).boundingBox();
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 3 };
  const finger = await context.newCDPSession(page);
  const send = (type, points) => finger.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  await send("touchStart", [from]);
  for (let i = 1; i <= 6; i++) await send("touchMove", [{ x: from.x + ((to.x - from.x) * i) / 6, y: from.y + ((to.y - from.y) * i) / 6 }]);
  await send("touchEnd", []);
  await wears(page, "travel-trousers");
  check("touch: dragged on with a finger", true);
  const knee = await onHim(page, 0.75);
  await page.touchscreen.tap(knee.x, knee.y);
  await wears(page, null);
  check("touch: tapped off", true);
  const three = [40, 110, 180].map((x, id) => ({ x, y: 600, id }));
  await send("touchStart", three);
  await send("touchEnd", []);
  await page.waitForFunction("!room.menu.open", null, { timeout: 30000 });
  await page.waitForTimeout(300);
  await send("touchStart", three);
  await send("touchEnd", []);
  await page.waitForFunction("room.menu.open", null, { timeout: 30000 });
  check("touch: three fingers close and open the menu", true);
  await press(page, "Back");
  await page.waitForFunction("!room.menu.open", null, { timeout: 30000 });
  await send("touchStart", [{ x: 90, y: 600 }]);
  await send("touchMove", [{ x: 90, y: 565 }]);
  await page.waitForFunction("room.character.move === 'walk'", null, { timeout: 30000 });
  await send("touchMove", [{ x: 90, y: 500 }]);
  await page.waitForFunction("room.character.move === 'run'", null, { timeout: 30000 });
  await send("touchEnd", []);
  await page.waitForFunction("room.character.move === 'idle'", null, { timeout: 30000 });
  check("touch: a thumb on the left walks and runs", true);
  // All at once: a flick is quick
  await Promise.all([send("touchStart", [{ x: 300, y: 600 }]), send("touchMove", [{ x: 300, y: 540 }]), send("touchEnd", [])]);
  await page.waitForFunction("room.player.airborne", null, { timeout: 30000 });
  check("touch: a flick on the right jumps", true);
  await context.close();
}

// ---- Walking about and opening the menu, with keys, mouse and a controller the browser is made to believe in
async function play(browser) {
  const { page, errors } = await open(browser, { width: 800, height: 500 });
  const until = (what) => page.waitForFunction(what, null, { timeout: 30000 });
  await walk(page);
  await page.keyboard.up("KeyW");
  await until("room.character.move === 'idle'");
  const at = await page.evaluate("[room.player.pos.x, room.player.pos.z]");
  check("keys: W walks away from the camera, then he stands", Math.hypot(...at) > 0.3, `${Math.hypot(...at).toFixed(2)} m from the start`);
  await page.keyboard.down("ShiftLeft");
  await page.keyboard.down("KeyD");
  await until("room.character.move === 'run' && room.player.speed > 4.7");
  check("keys: Shift runs", true);
  await page.keyboard.press("Space");
  await until("room.player.airborne");
  await page.keyboard.press("Escape");
  await page.keyboard.up("KeyD");
  await page.keyboard.up("ShiftLeft");
  const early = await page.evaluate("room.menu.open && room.player.airborne");
  await until("room.menu.open");
  check("keys: Space jumps, and Escape in the air opens the menu once he has landed", !early && !(await page.evaluate("room.player.airborne")));
  await until("room.orbit.enabled");
  const hips = await onHim(page, 0.75);
  check("he stands on the left of the menu wherever he is", hips.x > 160 && hips.x < 336);
  await page.keyboard.press("Escape");
  await until("!room.menu.open");
  await page.keyboard.press("KeyC");
  await until("room.character.move === 'crouch'");
  await page.keyboard.press("KeyC");
  await until("room.character.move === 'idle'");
  check("keys: C crouches and stands up", true);
  const yaw = await page.evaluate("room.follow.yaw");
  await page.mouse.move(400, 250);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(500, 250, { steps: 4 });
  await page.mouse.up({ button: "right" });
  await until(`Math.abs(room.follow.yaw - ${yaw} + 0.8) < 0.01`);
  check("mouse: a drag with the right button looks around", true);
  await page.keyboard.down("KeyW");
  await page.keyboard.down("ShiftLeft");
  await until("Math.hypot(room.player.pos.x, room.player.pos.z) > 11.99");
  await page.waitForTimeout(500);
  check("he stays inside the room", await page.evaluate("Math.hypot(room.player.pos.x, room.player.pos.z) < 12.001"));
  await page.keyboard.up("KeyW");
  await page.keyboard.up("ShiftLeft");

  await page.evaluate(() => {
    window.pad = { index: 0, connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) };
    navigator.getGamepads = () => [pad];
  });
  const button = async (i, then) => {
    await page.evaluate((i) => (pad.buttons[i].pressed = true), i);
    await until(then);
    await page.evaluate((i) => (pad.buttons[i].pressed = false), i);
    await page.waitForTimeout(400);
  };
  await page.evaluate("pad.axes[1] = 1");
  await until("room.character.move === 'run'");
  await page.evaluate("pad.axes[1] = 0");
  await until("room.character.move === 'idle'");
  check("controller: the stick runs", true);
  await button(9, "room.menu.open && document.activeElement.textContent === 'Caped Coat'");
  await page.evaluate("pad.axes[0] = 1");
  await until("document.activeElement.textContent === 'Ember Coat'");
  await page.evaluate("pad.axes[0] = 0");
  await button(0, "room.wardrobe.worn('upper-body') === 'ember-coat'");
  await button(0, "room.wardrobe.worn('upper-body') === null");
  await button(14, "document.activeElement.textContent === 'Caped Coat'");
  await button(0, "room.wardrobe.worn('upper-body') === 'caped-coat'");
  await button(1, "!room.menu.open");
  check("controller: Menu opens, stick and cross choose, A puts on and takes off, B closes", (await page.evaluate("room.character.move")) === "idle");

  // Opened while the stick is still held from walking, and after a drag with the mouse
  const chosen = () => page.evaluate("document.activeElement.textContent");
  const ring = () => page.evaluate("getComputedStyle(document.activeElement).outlineStyle");
  await page.evaluate("room.wardrobe.remove('upper-body')");
  await page.evaluate("pad.axes[0] = 1");
  await until("room.character.move === 'run'");
  await button(9, "room.menu.open");
  check("controller: a stick still held from walking chooses nothing", (await chosen()) === "Caped Coat", await chosen());
  await page.evaluate("pad.axes[0] = 0");
  await until("room.orbit.enabled");
  await drag(page, "Caped Coat", { x: 600, y: 480 });
  await page.waitForTimeout(200);
  await button(14, "document.activeElement.textContent === 'Caped Coat'");
  check("controller: the chosen garment is marked, also after the mouse was used", (await ring()) === "solid", await ring());
  await page.evaluate("pad.buttons[0].pressed = true");
  await page.waitForTimeout(1500);
  await page.evaluate("pad.buttons[0].pressed = false");
  check("controller: A puts on what was dragged with the mouse before", (await page.evaluate("room.wardrobe.worn('upper-body')")) === "caped-coat");
  for (const push of [1, 0.6, 0.45, 0.6, 1, 0]) {
    await page.evaluate((push) => (pad.axes[0] = push), push);
    await page.waitForTimeout(120);
  }
  check("controller: an unsteady stick moves on by one", (await chosen()) === "Ember Coat", await chosen());
  for (const push of [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0]) {
    await page.evaluate((push) => (pad.axes[0] = push), push);
    await page.waitForTimeout(120);
  }
  check("controller: the last one is the end", (await chosen()) === "Ember Boots", await chosen());
  await button(1, "!room.menu.open");
  await button(0, "room.player.airborne");
  check("controller: A jumps", true);
  check("play: no errors in the console", !errors.length, errors.join("; "));
  await page.close();
}

// ---- A whole outfit: several slots at once, and pictures of it from all sides in every move
async function outfit(browser, coat) {
  const { page, errors } = await open(browser, { width: 480, height: 640 });
  const state = () => page.evaluate(() => {
    const worn = [];
    room.scene.traverse((o) => o.isSkinnedMesh && worn.push(o));
    return { meshes: worn.length, oneSkeleton: worn.every((m) => m.skeleton === room.character.skeleton), hidden: room.character.mesh.material.filter((m) => !m.visible).length };
  });
  await page.evaluate("room.renderer.setAnimationLoop(null)");
  for (const id of [coat, "ember-belt", "arm-guards", "travel-trousers", "ember-boots"]) await page.evaluate((id) => room.wardrobe.equip(id), id);
  const all = await state();
  const regions = coat === "ember-coat" ? 4 : 3; // its sleeves reach the wrists
  check(`${coat}: worn with belt, arm guards, trousers and boots on one skeleton`, all.meshes === 6 && all.oneSkeleton && all.hidden === regions, `${all.meshes} meshes, ${all.hidden} regions hidden`);
  for (const trousers of ["travel-trousers", "armored-trousers", null]) {
    const jpegs = await page.evaluate(async (trousers) => {
      const { THREE, renderer, scene, camera, character: c, wardrobe } = room;
      if (trousers) await wardrobe.equip(trousers);
      else wardrobe.remove("legs");
      renderer.setPixelRatio(1);
      renderer.setSize(400, 500, false);
      camera.aspect = 0.8;
      camera.fov = 32;
      camera.updateProjectionMatrix();
      const sheet = document.createElement("canvas");
      const g = sheet.getContext("2d");
      const times = [0.1, 0.35, 0.6, 0.85];
      const jpegs = [];
      for (const clip of c.clips) {
        Object.assign(sheet, { width: 1600, height: 1000 });
        times.forEach((t, x) => {
          c.mixer.stopAllAction();
          const action = c.mixer.clipAction(clip).reset().setEffectiveWeight(1).play();
          action.time = t * clip.duration;
          c.mixer.update(0);
          c.root.updateMatrixWorld(true);
          const at = c.skeleton.bones.find((b) => b.name === "mixamorigHips").getWorldPosition(new THREE.Vector3());
          [0.5, 0.5 + Math.PI].forEach((angle, y) => {
            camera.position.set(at.x + Math.sin(angle) * 3.9, at.y + 0.5, at.z + Math.cos(angle) * 3.9);
            camera.lookAt(at.x, at.y, at.z);
            renderer.render(scene, camera);
            g.drawImage(renderer.domElement, x * 400, y * 500);
          });
        });
        jpegs.push([clip.name, sheet.toDataURL("image/jpeg", 0.88)]);
      }
      return jpegs;
    }, trousers);
    for (const [clip, jpeg] of jpegs) writeFileSync(`${out}/${coat}-${trousers ?? "shorts"}-${clip}.jpg`, Buffer.from(jpeg.split(",")[1], "base64"));
  }
  for (const slot of ["upper-body", "belt", "forearms", "feet"]) await page.evaluate((slot) => room.wardrobe.remove(slot), slot);
  const none = await state();
  check(`${coat}: everything off again, the whole body is back`, none.meshes === 1 && none.hidden === 0);
  check(`${coat}: no errors in the console`, !errors.length, errors.join("; "));
  await page.close();
}

// ---- Slow and failing downloads
async function trouble(browser) {
  const { page, glbs } = await open(browser);
  let mode = "fail";
  await page.route("**/travel-trousers.glb", async (route) => {
    if (mode === "fail") return route.abort();
    await new Promise((r) => setTimeout(r, 1500));
    return route.continue();
  });
  await openMenu(page);
  const him = await onHim(page, 0.75);
  await drag(page, "Travel Trousers", him);
  await page.waitForFunction(() => document.getElementById("trouble").textContent);
  check("failed download: he keeps the base layer", (await page.evaluate("room.wardrobe.worn('legs')")) === null);
  const failed = glbs.length;
  mode = "slow";
  await drag(page, "Travel Trousers", him);
  await drag(page, "Armored Trousers", him);
  await page.waitForFunction(() => !document.querySelector("[aria-busy]"), null, { timeout: 60000 });
  check("changed his mind during the download: the later choice stays", (await page.evaluate("room.wardrobe.worn('legs')")) === "armored-trousers");
  await drag(page, "Travel Trousers", him);
  await wears(page, "travel-trousers");
  check("a failed download is tried again, a finished one is not", glbs.length === failed + 2);
  await page.close();
}

// ---- Fit: how much of the body shows through the trousers, all around, over all its moves; and close-ups
async function fit(browser, item) {
  const { page } = await open(browser, { width: 480, height: 400 });
  const results = await page.evaluate(async (item) => {
    const { THREE, renderer, scene, camera, character: c } = room;
    renderer.setAnimationLoop(null);
    await room.wardrobe.equip(item);
    let garment;
    scene.traverse((o) => { if (o.isSkinnedMesh && o !== c.mesh) garment = o; });
    window.pose = (clip, t) => {
      c.mixer.stopAllAction();
      const action = c.mixer.clipAction(clip).reset().setEffectiveWeight(1).play();
      action.time = t * clip.duration;
      c.mixer.update(0);
      c.root.updateMatrixWorld(true);
    };

    // Both are drawn as "distance from the eye, height at rest". Where the body lies in front of the outside of the cloth,
    // but less than 25 mm, it has come through.
    const measure = (side) => {
      const m = new THREE.MeshBasicMaterial({ side, toneMapped: false });
      m.onBeforeCompile = (s) => {
        s.vertexShader = s.vertexShader.replace("void main() {", "varying float restY;\nvoid main() {\nrestY = position.y;");
        s.fragmentShader = s.fragmentShader.replace("void main() {", "varying float restY;\nvoid main() {")
          .replace("#include <opaque_fragment>", "gl_FragColor = vec4(gl_FragCoord.z * 10.0, restY, 0.0, 1.0);")
          .replace("#include <colorspace_fragment>", "");
      };
      return m;
    };
    const kept = [c.mesh.material, garment.material, scene.background, scene.fog];
    const body = c.mesh.material.map((m) => (m.visible ? measure(THREE.DoubleSide) : m));
    c.mesh.material = body;
    garment.material = measure(THREE.FrontSide);
    scene.background = scene.fog = null;
    const others = scene.children.filter((o) => o.isMesh);
    others.forEach((o) => (o.visible = false));
    const N = 600;
    const target = new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType });
    const eye = new THREE.OrthographicCamera(-0.75, 0.75, 0.75, -0.75, 0, 10); // 2.5 mm a pixel, 10 m deep
    const FRAMES = 6;
    const results = [];
    const draw = (what, pixels) => {
      c.mesh.visible = what === "body";
      garment.visible = what === "cloth";
      renderer.setRenderTarget(target);
      renderer.render(scene, eye);
      renderer.readRenderTargetPixels(target, 0, 0, N, N, pixels);
    };
    const cloth = new Float32Array(N * N * 4);
    const skin = new Float32Array(N * N * 4);
    for (const clip of c.clips) {
      const sum = { name: clip.name, waist: 0, cuffs: 0, cloth: 0, waistWorst: 0, cuffsWorst: 0, views: FRAMES * 8 };
      for (let f = 0; f < FRAMES; f++) {
        pose(clip, f / FRAMES);
        for (let a = 0; a < 8; a++) {
          eye.position.set(5 * Math.sin((a * Math.PI) / 4), 0.6, 5 * Math.cos((a * Math.PI) / 4));
          eye.lookAt(0, 0.6, 0);
          draw("cloth", cloth);
          draw("body", skin);
          let waist = 0;
          let cuffs = 0;
          for (let i = 0; i < cloth.length; i += 4) {
            if (!cloth[i + 3] || !cloth[i]) continue;
            sum.cloth++;
            const before = cloth[i] - skin[i];
            if (!skin[i] || before <= 0 || before > 0.025) continue;
            if (skin[i + 1] > 0.9 && skin[i + 1] < 1.1 && cloth[i + 1] > 0.9) waist++;
            else if (skin[i + 1] < 0.25 && cloth[i + 1] < 0.25) cuffs++;
          }
          sum.waist += waist;
          sum.cuffs += cuffs;
          sum.waistWorst = Math.max(sum.waistWorst, waist);
          sum.cuffsWorst = Math.max(sum.cuffsWorst, cuffs);
        }
      }
      results.push(sum);
    }
    renderer.setRenderTarget(null);
    c.mesh.visible = garment.visible = true;
    [c.mesh.material, garment.material, scene.background, scene.fog] = kept;
    others.forEach((o) => (o.visible = true));
    return results;
  }, item);

  const cm2 = (pixels) => (pixels * 0.0625).toFixed(1).padStart(4);
  for (const r of results) {
    console.log(`fit  ${item} ${r.name.padEnd(37)} body in front of the waistband ${cm2(r.waist / r.views)} cm² a view, worst ${cm2(r.waistWorst)}; `
      + `of the cuffs ${cm2(r.cuffs / r.views)}, worst ${cm2(r.cuffsWorst)} (${r.views} views)`);
  }
  check(`${item}: was in every picture`, results.length === 5 && results.every((r) => r.cloth / r.views > 10000));

  const parts = [["waist-front", "Hips", 0.3, 0.8, 0.05], ["waist-back", "Hips", 2.5, 0.8, 0.05], ["knees", "LeftLeg", 0.5, 0.9, 0], ["cuff", "LeftFoot", 0.7, 0.65, 0.06], ["cuff-back", "RightFoot", 2.6, 0.65, 0.06]];
  for (const { name: clip } of results) {
    for (const t of [0.25, 0.6]) {
      const jpegs = await page.evaluate(([clip, t, parts]) => {
        const { THREE, renderer, scene, camera, character } = room;
        pose(character.clips.find((c) => c.name === clip), t);
        const bone = (name) => character.skeleton.bones.find((b) => b.name === `mixamorig${name}`);
        const hips = bone("Hips").getWorldPosition(new THREE.Vector3());
        const front = bone("Hips").localToWorld(new THREE.Vector3(0, 0, 1)).sub(hips);
        return parts.map(([, name, side, far, up]) => {
          const at = bone(name).getWorldPosition(new THREE.Vector3());
          const angle = side + Math.atan2(front.x, front.z); // seen from the way he is facing
          at.y += up;
          camera.position.set(at.x + Math.sin(angle) * far, at.y + far * 0.2, at.z + Math.cos(angle) * far);
          camera.lookAt(at);
          renderer.render(scene, camera);
          return renderer.domElement.toDataURL("image/jpeg", 0.9);
        });
      }, [clip, t, parts]);
      jpegs.forEach((jpeg, i) => writeFileSync(`${out}/${item}-${clip}-${t * 100}-${parts[i][0]}.jpg`, Buffer.from(jpeg.split(",")[1], "base64")));
    }
  }
  await page.close();
}

(async () => {
  const browser = await chromium.launch();
  const parts = { swapping: () => swapping(browser), play: () => play(browser), menu: () => Promise.all([menu(browser, { width: 1200, height: 750 }), menu(browser, { width: 390, height: 750 })]), touch: () => touch(browser), trouble: () => trouble(browser), "caped-coat": () => outfit(browser, "caped-coat"), "ember-coat": () => outfit(browser, "ember-coat"), "travel-trousers": () => fit(browser, "travel-trousers"), "armored-trousers": () => fit(browser, "armored-trousers") };
  await Promise.all((process.argv[4]?.split(",") ?? Object.keys(parts)).map((part) => parts[part]()));
  await browser.close();
  console.log(failed ? `${failed} checks failed` : `All checks passed. Close-ups are in ${out}`);
  process.exit(failed ? 1 : 0);
})();
