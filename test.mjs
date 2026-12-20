import { chromium } from "playwright";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
let p = await b.newPage({ viewport: { width: 840, height: 500 } });
p.on("pageerror", console.error);
await p.addInitScript(
  () =>
    (navigator.getGamepads = () => [
      { axes: [0, window.walk ? -1 : 0], buttons: [] },
    ]),
);
await p.route("**/ember-isle/**", (route) =>
  route.continue({ url: route.request().url().replace("/ember-isle/", "/") }),
);
await p.goto("http://127.0.0.1:8000/ember-isle/");
await p.waitForSelector("#life:not(:empty)", { timeout: 8000 });
await p.screenshot({ path: "/tmp/game.jpg" });
await p.evaluate(() => (window.walk = true));
await p.waitForTimeout(1200);
await p.click("#menu");
let d = p.waitForEvent("download");
await p.click("#save");
let path = await (await d).path();
console.log(await p.evaluate(() => localStorage["ember-isle-v1"]));
await p.setInputFiles("input", path);
await p.waitForSelector("dialog", { state: "hidden", timeout: 3000 });
await p.setViewportSize({ width: 375, height: 720 });
if (!(await p.isVisible("#stick"))) throw Error("Missing joystick");
await b.close();
