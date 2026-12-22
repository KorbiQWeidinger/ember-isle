// The binding of the guide: gilded leather boards, the seal of the game on them, and the patterned paper inside.
import * as THREE from "three";
import { emblem } from "./pages.js";
import { loadGuide } from "./parts.js";

const GOLD = "#dc9a3e";

function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
}

function texture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The emblem of the game in the middle of the front board, stamped in gold like the ornaments around it. */
function seal() {
  const [w, h] = [768, 768];
  const [c, g] = canvas(w, h);
  for (const [dx, dy, color, stone] of [[-3, -4, "rgba(14,4,2,.8)", "rgba(14,4,2,.8)"], [2, 3, "rgba(255,214,150,.35)", "rgba(0,0,0,0)"], [0, 0, GOLD, "#d9581a"]]) {
    g.save();
    g.translate(dx, dy);
    emblem(g, w / 2, 285, 185, color, stone);
    g.fillStyle = color;
    g.textAlign = "center";
    g.font = "700 128px Almendra";
    g.fillText("Ember Isle", w / 2, 655);
    g.restore();
  }
  return texture(c);
}

function lining() {
  const [w, h] = [768, 1038];
  const [c, g] = canvas(w, h);
  g.fillStyle = "#243c46";
  g.fillRect(0, 0, w, h);
  for (let row = 0; row * 87 < h + 90; row++)
    for (let i = 0; i * 96 < w + 96; i++) {
      const x = i * 96 + (row % 2) * 48;
      emblem(g, x, row * 87 + 20, 22, "rgba(201,152,74,.55)", "rgba(217,112,42,.22)");
    }
  return texture(c);
}

/** Boards and spine come from a found model, seal and lining are painted here. Needs the fonts, so call it after createPages(). */
export async function createBinding() {
  const { cover, spine } = await loadGuide();
  return { cover, spine, seal: seal(), lining: lining() };
}
