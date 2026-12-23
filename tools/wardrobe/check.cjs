// Acceptance check of the dressing room in a real browser. Needs Playwright (npm i -g playwright) and a running preview:
//   npm run build && npx vite preview --port 5199
//   NODE_PATH=$(npm root -g) node tools/wardrobe/check.cjs [http://localhost:5199] [folder for pictures] [only these parts: swapping,trouble,travel-trousers,armored-trousers]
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
  await press(page, "Walk");
  await page.waitForFunction("room.character.actions.walk.getEffectiveWeight() === 1 && room.character.actions.walk.time > 0.6");
  const start = await state();
  check("one character file loaded, no trousers yet", glbs.join() === "/models/ember-man-moves.glb", glbs.join());

  // Clicked while the loop is stopped for a moment, so that "the same animation time" can be compared exactly.
  const swapExactly = async (name, id) => {
    await page.evaluate("room.renderer.setAnimationLoop(null)");
    const before = await state();
    await press(page, name);
    await wears(page, id);
    const after = await state();
    await page.evaluate("room.renderer.setAnimationLoop(room.frame)");
    check(`${name}: animation time unchanged by the swap`, after.time === before.time && after.total === before.total, `walk at ${after.time.toFixed(4)} s`);
    check(`${name}: same skeleton, bones and mixer; one skeleton in the scene`, after.same && after.oneSkeleton && after.bones === 24);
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
      worst = Math.max(worst, Math.abs(moved - step));
      last = c.mixer.time;
      phase = walk.time;
    }
    return worst;
  });
  check("12 swaps while walking: the walk never jumps", running < 1e-6, `largest difference ${running.toExponential(1)} s`);
  check("network: one character, one download of each garment after putting one on 11 times",
    glbs.join() === "/models/ember-man-moves.glb,/wardrobe/travel-trousers.glb,/wardrobe/armored-trousers.glb", glbs.join(", "));
  check("still the same character as at the start", start.same && (await state()).same);
  const fit = await page.evaluate(() => {
    let g;
    room.scene.traverse((o) => { if (o.isSkinnedMesh && o !== room.character.mesh) g = o; });
    return g.userData;
  });
  check("joint mapping", fit.joints === 9 && fit.drift < 5e-4, `${fit.joints} joints checked, bind poses differ by at most ${(fit.drift * 1000).toFixed(4)} mm`);
  check("no errors in the console", !errors.length, errors.join("; "));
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
  await press(page, "Travel Trousers");
  await page.waitForFunction(() => document.getElementById("trouble").textContent);
  check("failed download: he keeps the base layer", (await page.evaluate("room.wardrobe.worn('legs')")) === null);
  mode = "slow";
  await press(page, "Travel Trousers");
  await press(page, "Base Layer");
  await page.waitForFunction(() => !document.querySelector("[aria-busy]"), null, { timeout: 60000 });
  check("changed his mind during the download: base layer stays", (await page.evaluate("room.wardrobe.worn('legs')")) === null);
  await press(page, "Travel Trousers");
  await wears(page, "travel-trousers");
  check("a failed download is tried again, a finished one is not", glbs.filter((g) => g.includes("trousers")).length === 2);
  await page.close();
}

// ---- Fit: how much of the body shows through the trousers, all around, over all nine moves; and close-ups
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
  check(`${item}: was in every picture`, results.length === 9 && results.every((r) => r.cloth / r.views > 10000));

  const parts = [["waist-front", "Hips", 0.3, 0.8, 0.05], ["waist-back", "Hips", 2.5, 0.8, 0.05], ["knees", "LeftLeg", 0.5, 0.9, 0], ["cuff", "LeftFoot", 0.7, 0.65, 0.06], ["cuff-back", "RightFoot", 2.6, 0.65, 0.06]];
  for (const { name: clip } of results) {
    for (const t of [0.25, 0.6]) {
      const jpegs = await page.evaluate(([clip, t, parts]) => {
        const { THREE, renderer, scene, camera, character } = room;
        pose(character.clips.find((c) => c.name === clip), t);
        const bone = (name) => character.skeleton.bones.find((b) => b.name === name);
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
  const parts = { swapping: () => swapping(browser), trouble: () => trouble(browser), "travel-trousers": () => fit(browser, "travel-trousers"), "armored-trousers": () => fit(browser, "armored-trousers") };
  await Promise.all((process.argv[4]?.split(",") ?? Object.keys(parts)).map((part) => parts[part]()));
  await browser.close();
  console.log(failed ? `${failed} checks failed` : `All checks passed. Close-ups are in ${out}`);
  process.exit(failed ? 1 : 0);
})();
