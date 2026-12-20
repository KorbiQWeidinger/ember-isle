import { chromium } from "playwright";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 520, height: 810 } });
  p.on("pageerror", console.error);
  await p.addInitScript(() => {
    window.requestAnimationFrame = (f) => {
      window.frame = f;
      return 1;
    };
    performance.now = () => 2000;
  });
  await p.goto("http://127.0.0.1:8175");
  await p.waitForSelector("canvas");
  for (let [n, time, r] of [
    ["front", 2000, 0],
    ["side", 2000, 1.56],
    ["back", 2000, 3.14],
    ["half", 2000, 0.74],
    ["leap", 3060, 0],
    ["standing", 3500, 0],
    ["face", 3500, 0.65],
    ["rear", 3500, 3.14],
  ]) {
    await p.evaluate(
      ([n, time, r]) => {
        if (n === "leap") document.querySelector("button").click();
        let c = document.querySelector("canvas"),
          x = window.old || 0;
        c.setPointerCapture = () => {};
        c.onpointerdown({ clientX: 0, clientY: 0 });
        c.onpointermove({ clientX: (r - x) / 0.012 });
        window.old = r;
        window.frame(time);
      },
      [n, time, r],
    );
    await p.screenshot({ path: "/tmp/" + n + ".jpg", quality: 92 });
  }
} finally {
  await b.close();
}
