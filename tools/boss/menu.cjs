// Tries the menu and the ring of her four things without a graphics card, and takes pictures of both.
// usage: node tools/boss/menu.cjs <folder>
const { chromium } = require("playwright");
const { MAC } = require("../check/inspect.cjs");
const fs = require("fs");
const path = require("path");
const out = process.argv[2];
const root = path.resolve(__dirname, "../..");
const phone = { deviceScaleFactor: 2, hasTouch: true, isMobile: true };
const SCREENS = {
  wide: { viewport: { width: 1600, height: 900 }, userAgent: MAC },
  phone: { viewport: { width: 844, height: 390 }, ...phone },
  upright: { viewport: { width: 390, height: 844 }, ...phone },
};
let failed = 0;
const check = (screen, name, ok) => (console.log(ok ? "ok  " : "FAIL", screen, name), (failed += !ok));

/** Runs in the page. Returns [name, ok] pairs. */
async function tryAll() {
  const { boss } = window;
  const list = [];
  const is = (name, ok) => list.push([name, Boolean(ok)]);
  const go = (window.go = async (s) => {
    for (let i = 0; i < s * 60; i++) {
      boss.step(1 / 60);
      if (boss.stock.missing) await boss.stock.working;
    }
  });
  const { ring, menu, belt, player, Vector3 } = boss;
  const view = document.getElementById("view");
  view.setPointerCapture = () => {};
  window.finger = (type, x, y) => view.dispatchEvent(new PointerEvent(type, { pointerId: 5, pointerType: "touch", clientX: x, clientY: y, bubbles: true }));
  window.her = () => {
    const v = Vector3.TransformCoordinates(new Vector3(player.pos.x, player.pos.y + 0.7, player.pos.z), boss.scene.getTransformMatrix());
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
  };
  const key = (code) => dispatchEvent(new KeyboardEvent("keydown", { code }));
  await go(6);
  player.hit = () => null; // nobody hits her while the fingers are tried

  let [x, y] = her();
  const struck = () => boss.cast.hero.actor.move?.startsWith("slash");
  /** A thumb comes down on her and stays there. */
  const rest = async () => {
    [x, y] = her();
    finger("pointerdown", x, y);
    await new Promise((done) => setTimeout(done, 400));
    await go(0.02);
  };
  await rest();
  is("with one thing there is nothing to choose", !ring.open);
  finger("pointerup", x, y);
  belt.find("bow");
  await go(0.6);
  let blows = 0;
  for (let i = 0; i < 6; i++) {
    x = Math.max(her()[0], innerWidth / 2 + 1); // the half of the striking thumb
    y = her()[1];
    finger("pointerdown", x, y);
    await go(0.05);
    finger("pointerup", x, y);
    await go(0.05);
    blows += !ring.open && struck();
    await go(0.7);
  }
  is("six quick taps on her are six blows", blows === 6);
  await rest();
  is("a thumb that rests on her opens the ring", ring.open && !player.blocking);
  finger("pointermove", x, y + 60);
  finger("pointerup", x, y + 60);
  is("what is still frozen cannot be taken", !ring.open && belt.hand === "sword");
  await go(0.6);
  is("the picture goes back to its place", !boss.camera.getProjectionMatrix().m[8]);
  await rest();
  finger("pointermove", x + 60, y);
  finger("pointerup", x + 60, y);
  is("a slide to the right takes the bow", belt.hand === "bow");
  await go(0.6);
  await rest();
  finger("pointerup", x, y);
  is("without a slide the ring stays", ring.open);
  await go(0.3);
  finger("pointerdown", innerWidth / 2, 4);
  finger("pointerup", innerWidth / 2, 4);
  is("and a touch on a thing takes it", !ring.open && belt.hand === "sword");
  await go(0.6);
  finger("pointerdown", innerWidth - 20, 20);
  is("a touch beside her does not open it", !ring.open);
  finger("pointercancel", innerWidth - 20, 20);
  key("Digit2");
  await go(0.05);
  is("key 2 takes the bow", belt.hand === "bow");

  const right = innerWidth * 0.8;
  finger("pointerdown", right, 90);
  await new Promise((done) => setTimeout(done, 230));
  for (let i = 1; i <= 7; i++) finger("pointermove", right - i * 6, 90);
  await go(0.1);
  is("with the bow a moving thumb only looks", player.drawn < 0);
  await new Promise((done) => setTimeout(done, 400));
  await go(0.4);
  is("and draws once it rests", player.drawn > 0);
  const { shoot } = boss.arrows;
  let shots = 0;
  boss.arrows.shoot = (...how) => (shots++, shoot(...how));
  finger("pointerup", right - 42, 90);
  await go(0.05);
  is("lifting it shoots", shots === 1);
  boss.arrows.shoot = shoot;
  await go(1);
  belt.find("lantern");
  belt.take(3);
  await go(0.1);
  key("KeyJ");
  await go(0.05);
  is("a strike with the lantern is one with the sword", belt.hand === "sword" && struck());
  await go(1);
  const { foe } = boss.story;
  const aloft = foe.aloft;
  foe.aloft = true;
  key("KeyJ");
  await go(0.05);
  is("a strike at one out of reach takes the bow", belt.hand === "bow");
  foe.aloft = aloft;
  await go(1);

  const root = boss.cast.hero.actor.root;
  const home = root.parent;
  key("Escape");
  await go(0.1);
  is("Esc opens the menu", menu.open && root.parent !== home);
  key("ArrowUp");
  await go(0.05);
  key("Enter");
  await go(0.05);
  is("up and Enter take the sword", belt.hand === "sword");
  key("KeyR");
  await go(0.05);
  key("ArrowLeft");
  await go(0.05);
  is("R and left change two places", belt.slots.join() === "lantern,bow,hammer,sword");
  key("KeyR");
  await go(0.05);
  key("ArrowUp");
  await go(0.05);
  is("and back again", belt.slots.join() === "sword,bow,hammer,lantern");
  key("Escape");
  await go(0.1);
  is("Esc closes it and she is back in the world", !menu.open && root.parent === home && document.getElementById("menu").hidden);
  localStorage.clear();
  return list;
}

async function screen(browser, port, name) {
  const context = await browser.newContext({ ...SCREENS[name], reducedMotion: "reduce" });
  const page = await context.newPage();
  page.on("console", (m) => m.type() === "error" && console.log("!", name, m.text().slice(0, 600)));
  page.on("pageerror", (e) => (failed++, console.log("ERROR", name, e.stack.slice(0, 900))));
  const open = async (query) => {
    await page.goto(`http://localhost:${port}/fight/?inspect&found&${query}`);
    await page.waitForFunction(() => window.boss, null, { timeout: 180000, polling: 200 });
    await page.evaluate(() => document.getElementById("loading")?.remove());
  };
  const shoot = async (what) => {
    await page.evaluate(() => boss.draw());
    await page.screenshot({ path: path.join(out, `${what}-${name}.png`) });
  };
  await open("at=dragon");
  for (const [what, ok] of await page.evaluate(tryAll)) check(name, what, ok);
  if (name !== "wide") {
    await page.evaluate(async () => {
      const [x, y] = her();
      finger("pointerdown", x, y);
      await new Promise((done) => setTimeout(done, 400));
      await go(0.02);
      finger("pointermove", x, y - 40);
      await go(0.7);
    });
    await shoot("ring");
    await page.evaluate(async () => (finger("pointercancel", 0, 0), await go(0.6)));
    await shoot("play");
  }
  await page.evaluate(async () => (boss.pause(), await go(1)));
  await shoot("menu");
  await page.evaluate(async () => (document.querySelector("[data-tab=controls]").click(), await go(0.2)));
  await shoot("controls");
  await context.close();
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { createServer } = await import(path.join(root, "node_modules/vite/dist/node/index.js"));
  const server = await createServer({ root, server: { port: 0, hmr: false, watch: null }, logLevel: "error", cacheDir: `/tmp/vite-${process.pid}` });
  await server.listen();
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  await Promise.all(Object.keys(SCREENS).map((name) => screen(browser, server.httpServer.address().port, name)));
  await browser.close();
  await server.close();
  process.exit(failed ? 1 : 0);
})();
