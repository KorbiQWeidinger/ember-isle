import { chromium } from "playwright";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 840, height: 600 },
    reducedMotion: "reduce",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await p.goto(process.argv[2] || "http://127.0.0.1:8290/fox/");
  await p.waitForSelector("body[data-ready]", { timeout: 12000 });
  for (let i of [0, 1, 2]) {
    await p.locator("footer button").nth(i).click();
    await p.screenshot({ path: "../fox" + i + ".jpg", quality: 94 });
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator("footer button").first().click();
  await p.screenshot({ path: "../mobile.jpg" });
  await p.click("#motion");
  await p.waitForTimeout(600);
  await p.click("#motion");
  if (errors.length) throw Error(errors.join("\n"));
} finally {
  await b.close();
}
