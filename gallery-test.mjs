import { chromium } from "playwright";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
let p = await b.newPage({ viewport: { width: 840, height: 500 } });
p.on("pageerror", console.error);
p.setDefaultTimeout(12000);
await p.setViewportSize({ width: 390, height: 790 });
await p.goto("http://127.0.0.1:8175/assets/");
await p.waitForSelector("canvas");
await p.waitForTimeout(600);
await p.screenshot({ path: "/tmp/fox.jpg" });
await p.click("text=Run");
await p.click("#mode");
await p.mouse.move(90, 310);
await p.mouse.down();
await p.mouse.move(300, 290);
await p.mouse.up();
await p.click("#reset");
for (let i = 0; i < 9; i++) await p.click('[aria-label="Next asset"]');
await p.click("a");
await p.waitForSelector("#life:not(:empty)");
await b.close();
