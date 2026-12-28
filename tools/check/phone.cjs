// node tools/check/phone.cjs: opens the start screen, the town and the fight as a phone would, and turns the phone.
// The start screen flies while the town loads behind it, so it holds both. For the counting it draws the flight in the page, not beside it.
// Somebody with a saved game presses Start there, once from the town and once from the fight: no other page may load, a phone has no room for a second one.
// Fails when the picture has other proportions than the screen, or when a page wants more of the graphics card than a phone gives.
// Numbers after it choose some of the PAGES, to run several at once: node tools/check/phone.cjs 0 2
// It is Chromium without a graphics card, no iPhone: it finds these two faults, not every one.
const { devices } = require("playwright");
const { inspect } = require("./inspect.cjs");

const MOST = 400; // MiB for pictures, shapes and all that is drawn into. An iPhone gave up on a town of 1,200, and perhaps on 700
const PAGES = [["", "", { page: "town", chapter: "town" }], ["", "", { page: "fight", chapter: "golem" }], ["town", "at=wake"], ["town", "at=attack"], ["fight", ""]];
const LOUD = 120; // MiB for the sounds that are unpacked before anybody plays. One piece of the fight's music takes 40
const only = process.argv.slice(2).map(Number);
const { userAgent, isMobile, hasTouch } = devices["iPhone 14"];

/** Adds up what the page asks of the graphics card. Runs in the page, before the game. */
function count() {
  delete HTMLCanvasElement.prototype.transferControlToOffscreen; // the flight beside the page could not be counted
  const gl = WebGL2RenderingContext.prototype;
  const held = new Map(); // texture, buffer ... -> Map(part -> bytes)
  const card = (window.card = { now: 0, most: 0, sounds: 0 });
  const decode = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = async function (...all) {
    const buffer = await decode.apply(this, all);
    card.sounds += buffer.length * buffer.numberOfChannels * 4;
    return buffer;
  };
  const PACKED = Object.fromEntries([[0x93b2, 25], [0x93b4, 36]].flatMap(([format, block]) => [[format, 16 / block], [format + 0x20, 16 / block]])); // ASTC in blocks of 5 x 5 and 6 x 6, as a measure and as a colour
  const BYTES = { [gl.R8]: 1, [gl.RG8]: 2, [gl.RGBA16F]: 8, [gl.RGBA32F]: 16, [gl.DEPTH_COMPONENT16]: 2, ...PACKED }; // all others have 4
  const hold = (thing, part, bytes) => {
    if (!held.has(thing)) held.set(thing, new Map());
    const parts = held.get(thing);
    card.now += bytes - (parts.get(part) ?? 0);
    parts.set(part, bytes);
    card.most = Math.max(card.most, card.now);
  };
  const after = (name, fn) => {
    const own = gl[name];
    gl[name] = function (...all) {
      const result = own.apply(this, all);
      fn(this, ...all);
      return result;
    };
  };
  const texture = (g, target) => g.getParameter({ [g.TEXTURE_2D]: g.TEXTURE_BINDING_2D, [g.TEXTURE_3D]: g.TEXTURE_BINDING_3D, [g.TEXTURE_2D_ARRAY]: g.TEXTURE_BINDING_2D_ARRAY }[target] ?? g.TEXTURE_BINDING_CUBE_MAP);
  const size = (format, ...sides) => sides.reduce((a, b) => a * b, BYTES[format] ?? 4);
  after("texImage2D", (g, target, level, format, ...rest) => {
    const { width, height } = rest.length > 3 ? { width: rest[0], height: rest[1] } : rest[2];
    hold(texture(g, target), `${target} ${level}`, size(format, width, height));
  });
  after("texImage3D", (g, target, level, format, width, height, deep) => hold(texture(g, target), level, size(format, width, height, deep)));
  after("texStorage2D", (g, target, levels, format, width, height) => hold(texture(g, target), "all", size(format, width, height) * (levels > 1 ? 4 / 3 : 1) * (target === g.TEXTURE_CUBE_MAP ? 6 : 1)));
  after("texStorage3D", (g, target, levels, format, width, height, deep) => hold(texture(g, target), "all", size(format, width, height, deep) * (levels > 1 ? 4 / 3 : 1)));
  after("generateMipmap", (g, target) => {
    const thing = texture(g, target);
    const whole = [...(held.get(thing) ?? [])].filter(([part]) => String(part).endsWith(" 0")).reduce((sum, [, bytes]) => sum + bytes, 0);
    hold(thing, "smaller", whole / 3);
  });
  after("renderbufferStorage", (g, target, format, width, height) => hold(g.getParameter(g.RENDERBUFFER_BINDING), "all", size(format, width, height)));
  after("renderbufferStorageMultisample", (g, target, samples, format, width, height) => hold(g.getParameter(g.RENDERBUFFER_BINDING), "all", size(format, width, height, samples)));
  after("bufferData", (g, target, data) => {
    const binding = { [g.ARRAY_BUFFER]: g.ARRAY_BUFFER_BINDING, [g.ELEMENT_ARRAY_BUFFER]: g.ELEMENT_ARRAY_BUFFER_BINDING, [g.UNIFORM_BUFFER]: g.UNIFORM_BUFFER_BINDING }[target];
    if (binding) hold(g.getParameter(binding), "all", typeof data === "number" ? data : data.byteLength);
  });
  for (const name of ["deleteTexture", "deleteBuffer", "deleteRenderbuffer"]) after(name, (g, thing) => {
    for (const bytes of held.get(thing)?.values() ?? []) card.now -= bytes;
    held.delete(thing);
  });
}

/** Turns the phone without telling the window, as an iPhone may do too early, and looks at the proportions. */
async function turned() {
  const game = window.town ?? window.boss; // the start screen has none, and draws by itself
  const sky = document.getElementById("loading");
  const canvas = game?.canvas ?? sky.querySelector("canvas");
  const wrong = [];
  for (const [width, height] of [[390, 760], [844, 390], [390, 760]]) {
    Object.assign((game ? canvas : sky).style, { width: `${width}px`, height: `${height}px` });
    // The browser tells of the new size with its next picture, which takes a machine without a graphics card a while
    for (const until = Date.now() + 15000; Date.now() < until && Math.abs(canvas.width / canvas.height / (width / height) - 1) > 0.02; ) await new Promise((done) => setTimeout(done, 100));
    game?.step(1 / 60);
    game?.draw();
    const seen = [["picture", canvas.width / canvas.height]];
    if (game) {
      const { m } = game.camera.getProjectionMatrix();
      seen.push(["camera", m[5] / m[0]]);
    }
    for (const [what, is] of seen) {
      if (Math.abs(is / (width / height) - 1) > 0.02) wrong.push(`on ${width} x ${height} the ${what} has proportions of ${is.toFixed(2)} instead of ${(width / height).toFixed(2)}`);
    }
  }
  return wrong;
}

(async () => {
  let faults = 0;
  for (const [chapter, query, kept = null] of only.length ? only.map((i) => PAGES[i]) : PAGES) {
    const { page, browser, server, errors } = await inspect({ chapter, query, width: 390, height: 760, sharp: 3, device: { userAgent, isMobile, hasTouch }, before: `localStorage.setItem("ember-isle-progress", ${JSON.stringify(JSON.stringify(kept))});(${count})();` });
    const wrong = [...(await page.evaluate(turned)), ...errors];
    const loud = Math.round(await page.evaluate(() => window.card.sounds / 2 ** 20));
    if (loud > LOUD) wrong.push(`${loud} MiB of unpacked sounds, at most ${LOUD}: leave them packed until they are needed, see sound.js`);
    if (!chapter) {
      const begun = await page.evaluate(() => performance.timeOrigin);
      await page.click("[data-do=start]");
      await page.waitForFunction(() => !document.getElementById("loading"), null, { timeout: 420000, polling: 300 });
      if (begun !== (await page.evaluate(() => performance.timeOrigin))) wrong.push("Start has loaded one more page over the town that was there");
    }
    const most = Math.round(await page.evaluate(() => window.card.most / 2 ** 20));
    if (!(most > 100)) wrong.push(`only ${most} MiB were counted, so this check no longer sees the graphics card`);
    if (most > MOST) wrong.push(`${most} MiB on the graphics card, a phone gets at most ${MOST}`);
    console.log(`${chapter || `start screen, ${kept.page} kept`} ${query}: ${most} MiB, sounds ${loud} MiB${wrong.map((text) => `\n  WRONG: ${text}`).join("")}`);
    faults += wrong.length;
    await browser.close();
    await server.close();
  }
  process.exit(faults ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
