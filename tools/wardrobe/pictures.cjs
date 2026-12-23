// Takes the menu's picture of every garment, from the front in A pose. Needs a running preview, as check.cjs does.
//   NODE_PATH=$(npm root -g) node tools/wardrobe/pictures.cjs [http://localhost:5199]
// Then build again, so that the pictures are part of the site.
const { chromium } = require("playwright");
const { readFileSync, writeFileSync } = require("node:fs");

(async () => {
  const { items } = JSON.parse(readFileSync("src/wardrobe/manifest.json"));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
  await page.goto(`${process.argv[2] ?? "http://localhost:5199"}/wardrobe/?inspect`);
  await page.waitForFunction("window.room", null, { timeout: 60000 });
  for (const { id, slot, asset, picture } of items.filter((item) => item.asset && item.picture)) {
    const webp = await page.evaluate(async ({ id, slot }) => {
      const { THREE, renderer, scene, character: c, wardrobe } = room;
      renderer.setAnimationLoop(null);
      await wardrobe.equip(id);
      c.posing = true;
      for (let i = 0; i < 10; i++) c.update(0.1);
      const garment = wardrobe.garment(id);
      scene.traverse((o) => { if (o.isMesh) o.visible = o === garment; });
      garment.receiveShadow = false;
      garment.computeBoundingBox();
      const { min, max } = garment.boundingBox;
      // A pair that hangs far apart, such as arm guards: only his left one, or the picture is mostly empty.
      const { position } = garment.geometry.attributes;
      let inner = Infinity;
      for (let v = 0; v < position.count; v++) inner = Math.min(inner, Math.abs(position.getX(v)));
      if (inner > 0.2) min.x = inner;
      const [w, h] = [max.x - min.x, max.y - min.y].map((v) => v * 1.02);
      const camera = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 0.1, 10);
      camera.position.set((min.x + max.x) / 2, (min.y + max.y) / 2, 4);
      const height = 800;
      const width = Math.round((height * w) / h);
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      const shot = document.createElement("canvas");
      Object.assign(shot, { width, height });
      const g = shot.getContext("2d", { willReadFrequently: true });
      const on = (color) => {
        scene.background = new THREE.Color(color);
        renderer.render(scene, camera);
        g.drawImage(renderer.domElement, 0, 0);
        return g.getImageData(0, 0, width, height);
      };
      // On white and on black: what differs is see-through.
      const [white, black] = [on(0xffffff), on(0x000000)];
      for (let i = 0; i < black.data.length; i += 4) {
        const alpha = 255 - (white.data[i + 1] - black.data[i + 1]);
        for (let k = 0; k < 3; k++) black.data[i + k] = alpha ? (black.data[i + k] * 255) / alpha : 0;
        black.data[i + 3] = alpha;
      }
      g.putImageData(black, 0, 0);
      wardrobe.remove(slot);
      return shot.toDataURL("image/webp", 0.88);
    }, { id, slot });
    writeFileSync(`public${picture}`, Buffer.from(webp.split(",")[1], "base64"));
    console.log(`public${picture} from ${asset}`);
  }
  await browser.close();
})();
