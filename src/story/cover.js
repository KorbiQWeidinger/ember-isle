// The binding of the guide: dark leather with stamped gold, and the patterned paper inside the covers.
import * as THREE from "three";
import { emblem } from "./pages.js";

const GOLD = "#c9984a";

function random(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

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

/** Grain: many small cells pressed into the hide, darker where hands have not polished it. */
function leather(g, w, h, seed) {
  const rnd = random(seed);
  g.fillStyle = "#4a2116";
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const r = 60 + rnd() * 220;
    const [x, y] = [rnd() * w, rnd() * h];
    const cloud = g.createRadialGradient(x, y, 0, x, y, r);
    const tone = rnd() < 0.5 ? "20,6,4" : "128,62,38";
    cloud.addColorStop(0, `rgba(${tone},.16)`);
    cloud.addColorStop(1, `rgba(${tone},0)`);
    g.fillStyle = cloud;
    g.fillRect(0, 0, w, h);
  }
  g.lineWidth = 1.3;
  for (let i = 0; i < (w * h) / 75; i++) {
    const [x, y, r] = [rnd() * w, rnd() * h, 2.5 + rnd() * 4];
    g.strokeStyle = `rgba(22,8,5,${0.2 + rnd() * 0.3})`;
    g.beginPath();
    g.ellipse(x, y, r, r * (0.6 + rnd() * 0.4), rnd() * 3, 0, 7);
    g.stroke();
  }
}

/** Draws in gold, pressed into the leather: a dark edge above, a light one below. */
function stamped(g, draw) {
  for (const [dx, dy, color] of [[-2, -3, "rgba(14,4,2,.75)"], [1.5, 2.5, "rgba(255,190,120,.25)"], [0, 0, GOLD]]) {
    g.save();
    g.translate(dx, dy);
    draw(color);
    g.restore();
  }
}

const knot = (g, x, y, r, sx, sy) => {
  g.beginPath();
  g.moveTo(x, y + sy * r * 2.1);
  g.lineTo(x, y);
  g.lineTo(x + sx * r * 2.1, y);
  g.moveTo(x + sx * r * 0.45, y + sy * r * 1.5);
  g.lineTo(x + sx * r * 0.45, y + sy * r * 0.45);
  g.lineTo(x + sx * r * 1.5, y + sy * r * 0.45);
  g.lineTo(x + sx * r * 1.5, y + sy * r * 0.95);
  g.lineTo(x + sx * r * 0.95, y + sy * r * 0.95);
  g.stroke();
};

function cover() {
  const [w, h] = [1024, 1384];
  const [c, g] = canvas(w, h);
  leather(g, w, h, 41);
  const fold = g.createLinearGradient(0, 0, 90, 0); // where it bends when the book is opened
  fold.addColorStop(0, "rgba(0,0,0,.5)");
  fold.addColorStop(0.55, "rgba(0,0,0,.05)");
  fold.addColorStop(0.7, "rgba(0,0,0,.35)");
  fold.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = fold;
  g.fillRect(0, 0, 90, h);
  stamped(g, (color) => {
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = 9;
    g.strokeRect(112, 60, w - 172, h - 120);
    g.lineWidth = 3;
    g.strokeRect(130, 78, w - 208, h - 156);
    g.lineWidth = 7;
    for (const [x, y, sx, sy] of [[156, 104, 1, 1], [w - 104, 104, -1, 1], [156, h - 104, 1, -1], [w - 104, h - 104, -1, -1]]) knot(g, x, y, 52, sx, sy);
    const mid = (112 + w - 60) / 2;
    emblem(g, mid, 520, 210, color, color === GOLD ? "#d9702a" : color);
    g.textAlign = "center";
    g.font = "700 150px Almendra";
    g.fillText("Ember", mid, 960);
    g.fillText("Isle", mid, 1090);
    g.font = "700 38px Alegreya";
    g.letterSpacing = "12px";
    g.fillText("THE GUIDE", mid + 6, 1190);
    g.letterSpacing = "0px";
  });
  return texture(c);
}

function spine() {
  const [w, h] = [176, 1384];
  const [c, g] = canvas(w, h);
  leather(g, w, h, 97);
  stamped(g, (color) => {
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = 6;
    for (const y of [110, 134, 330, 354, h - 354, h - 330, h - 134, h - 110]) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
    emblem(g, w / 2, 232, 52, color, color);
    g.save();
    g.translate(w / 2, h / 2);
    g.rotate(Math.PI / 2);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "700 88px Almendra";
    g.fillText("Ember Isle", 0, 4);
    g.restore();
  });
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

/** Needs the fonts, so call it after createPages(). */
export const createBinding = () => ({ cover: cover(), spine: spine(), lining: lining() });
