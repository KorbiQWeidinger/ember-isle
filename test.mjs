import { chromium } from "playwright";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 430, height: 820 },
    hasTouch: true,
  });
  p.on("pageerror", console.error);
  await p.goto(process.argv[2] || "http://127.0.0.1:8175/");
  await p.waitForSelector("canvas");
  await p.waitForTimeout(650);
  await p.screenshot({ path: "/tmp/woman.jpg" });
  await p.tap("button");
  await p.waitForSelector("text=Become human");
  await p.screenshot({ path: "/tmp/animal.jpg" });
  await p.tap("canvas");
  await p.waitForSelector("text=Become the fox");
} finally {
  await browser.close();
}
