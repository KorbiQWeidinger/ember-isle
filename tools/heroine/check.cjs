// Tries the dressing room in a real browser: dressed at the start, clothes off and on in the menu, walking, jumping, one skeleton.
//   npm run build && npx vite preview --port 5199 &   NODE_PATH=$(npm root -g) node tools/heroine/check.cjs [address]
const { chromium } = require("playwright");
const assert = require("node:assert");

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  const trouble = [];
  page.on("pageerror", (e) => trouble.push(e.message));
  page.on("console", (m) => m.type() === "error" && trouble.push(m.text()));
  await page.goto(`${process.argv[2] ?? "http://localhost:5199"}/wardrobe/?inspect`);
  await page.waitForFunction("window.room", null, { timeout: 60000 });
  // The check moves the clock itself: software rendering is slow.
  await page.evaluate("room.renderer.setAnimationLoop(null)");
  const steps = (n, seconds = 0.05) => page.evaluate(([n, s]) => { for (let i = 0; i < n; i++) room.step(s); }, [n, seconds]);
  const worn = () => page.evaluate(() => ["upper-body", "legs", "feet"].map((slot) => room.wardrobe.worn(slot)));
  const all = ["ember-tunic", "puffed-trousers", "buckled-boots"];
  await page.waitForFunction("['upper-body','legs','feet'].every((s) => room.wardrobe.worn(s))", null, { timeout: 60000 });
  assert.deepEqual(await worn(), all);
  const band = () => page.evaluate(() => { let seen = 0; room.scene.traverse((o) => { if (o.name === "Hair_band" && o.visible && o.isSkinnedMesh) seen++; }); return seen; });
  assert.equal(await band(), 1, "hair band");
  console.log("ok  she starts dressed, with her hair band");

  await page.click("#open");
  await steps(20, 0.1);
  for (const [i, id] of all.entries()) {
    const card = page.locator(".garment").nth(i);
    await card.click();
    assert.equal((await worn())[i], null, `${id} comes off`);
    assert.equal(await band(), 1, "hair band stays");
    const box = await card.boundingBox();
    const her = await page.evaluate(() => { const p = room.character.root.position.clone(); p.y += 0.7; p.project(room.camera); return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight]; });
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(...her, { steps: 5 });
    await page.mouse.up();
    await page.waitForFunction(([slot, id]) => room.wardrobe.worn(slot) === id, [["upper-body", "legs", "feet"][i], id]);
  }
  console.log("ok  every piece comes off with a click and goes on by dragging; the band stays");

  await page.keyboard.press("Escape");
  await steps(20, 0.1);
  const moves = new Set();
  const at = () => page.evaluate(() => { return [room.character.move, ...room.player.pos.toArray()]; });
  const [, x0, , z0] = await at();
  await page.keyboard.down("KeyW");
  for (let i = 0; i < 20; i++) { await steps(1); moves.add((await at())[0]); }
  await page.keyboard.up("KeyW");
  const [, x1, , z1] = await at();
  assert.ok(Math.hypot(x1 - x0, z1 - z0) > 0.5, "she walks");
  await page.keyboard.press("Space");
  await steps(1);
  moves.add((await at())[0]);
  await steps(50);
  await page.keyboard.press("KeyC");
  await steps(3);
  moves.add((await at())[0]);
  assert.ok(moves.has("jump") && moves.has("crouch") && (moves.has("walk") || moves.has("run")), [...moves].join());
  console.log("ok  moves seen:", [...moves].join(", "));

  assert.deepEqual(trouble, []);
  console.log("ok  no errors");
  await browser.close();
})().catch((error) => { console.error(error); process.exit(1); });
