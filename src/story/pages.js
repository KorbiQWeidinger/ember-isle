// Prints the pages: turns src/story/content.js into pictures of paper with ink on it.
// Measures are in units of a page that is 1200 wide and 1600 high.
import * as THREE from "three";
import { BOOK } from "./content.js";
import alegreya from "./fonts/alegreya-latin-400-normal.woff2";
import alegreyaItalic from "./fonts/alegreya-latin-400-italic.woff2";
import alegreyaBold from "./fonts/alegreya-latin-700-normal.woff2";
import almendra from "./fonts/almendra-latin-700-normal.woff2";

const W = 1200;
const H = 1600;
const TOP = 92;
const BOTTOM = 1500;
const OUTER = 104;
const INNER = 92;
const KEEP = 10; // printed pages kept in memory

const PAPER = "#f7f0e1";
const INK = "#2d2620";
const SOFT = "#6d6154";
const EMBER = "#b1431b";
const GOLD = "#b18a4c";
const COLD = "#2b6584";
const BODY = "Alegreya";
const TITLE = "Almendra";

// --- the order of the pages ----------------------------------------------------------

/** All pages in order. 0 is the inside of the cover, 1 the contents; every section starts on a left page. */
export const PAGES = [{ blank: true }, { contents: true }];
export const SECTIONS = [];
for (const section of BOOK) {
  if (PAGES.length % 2) PAGES.push({ blank: true });
  const entry = { ...section, first: section.pages ? PAGES.length : null };
  SECTIONS.push(entry);
  for (const page of section.pages ?? []) PAGES.push({ ...page, section: entry });
}
if (PAGES.length % 2) PAGES.push({ blank: true });

export const sectionOf = (n) => PAGES[n]?.section ?? null;

// --- drawing -------------------------------------------------------------------------

function font(g, size, { bold = false, italic = false, family = BODY } = {}) {
  g.font = `${italic ? "italic " : ""}${bold || family === TITLE ? 700 : 400} ${size}px ${family}`;
}

/** Text in lines no wider than w. **bold**. Returns the y below it; with draw = false it only measures. */
function write(g, text, x, y, w, { size = 31, leading = 1.32, color = INK, italic = false, align = "left", draw = true } = {}) {
  const words = [];
  text.split("**").forEach((part, i) => {
    for (const piece of part.split(/(?<=\s)/)) if (piece) words.push({ word: piece, bold: i % 2 === 1 });
  });
  const lines = [[]];
  let used = 0;
  let glued = false; // the word before did not end with a space
  for (const w0 of words) {
    font(g, size, { bold: w0.bold, italic });
    w0.width = g.measureText(w0.word).width;
    w0.bare = g.measureText(w0.word.trimEnd()).width;
    if (used + w0.bare > w && lines.at(-1).length && !glued) {
      lines.push([]);
      used = 0;
    }
    lines.at(-1).push(w0);
    used += w0.width;
    glued = !/\s$/.test(w0.word);
  }
  if (draw) {
    g.fillStyle = color;
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    lines.forEach((line, i) => {
      const width = line.reduce((a, b) => a + b.width, 0) - (line.at(-1) ? line.at(-1).width - line.at(-1).bare : 0);
      let at = align === "center" ? x + (w - width) / 2 : x;
      for (const { word, bold, width: ww } of line) {
        font(g, size, { bold, italic });
        g.fillText(word, at, y + size * 0.86 + i * size * leading);
        at += ww;
      }
    });
  }
  return y + lines.length * size * leading;
}

function capitals(g, text, x, y, size, color, align = "left") {
  font(g, size, { bold: true });
  g.letterSpacing = `${size * 0.14}px`;
  g.fillStyle = color;
  g.textAlign = align;
  g.fillText(text.toUpperCase(), x, y);
  g.letterSpacing = "0px";
}

function diamond(g, x, y, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x, y - r);
  g.lineTo(x + r, y);
  g.lineTo(x, y + r);
  g.lineTo(x - r, y);
  g.fill();
}

/** A crystal in its two rings, the mark of the guide. */
export function emblem(g, x, y, r, color, inside) {
  g.save();
  g.translate(x, y);
  g.lineJoin = "round";
  g.strokeStyle = color;
  g.fillStyle = inside;
  g.lineWidth = r * 0.07;
  const ring = (turn, from, to) => {
    g.save();
    g.rotate(turn);
    g.beginPath();
    g.ellipse(0, 0, r * 0.92, r * 0.27, 0, from, to);
    g.stroke();
    g.restore();
  };
  ring(0.42, Math.PI, Math.PI * 2);
  ring(-0.42, Math.PI, Math.PI * 2);
  const shape = [[0, -1.25], [0.42, -0.62], [0.42, 0.55], [0, 1.2], [-0.42, 0.55], [-0.42, -0.62]];
  g.beginPath();
  shape.forEach(([a, b]) => g.lineTo(a * r, b * r));
  g.closePath();
  g.fill();
  g.stroke();
  g.lineWidth = r * 0.045;
  g.beginPath();
  for (const line of [[[0, -1.25], [-0.12, -0.5], [-0.12, 0.48], [0, 1.2]], [[-0.42, -0.62], [-0.12, -0.5], [0.42, -0.62]], [[-0.42, 0.55], [-0.12, 0.48], [0.42, 0.55]]])
    line.forEach(([a, b], i) => (i ? g.lineTo(a * r, b * r) : g.moveTo(a * r, b * r)));
  g.stroke();
  g.lineWidth = r * 0.07;
  ring(0.42, 0, Math.PI);
  ring(-0.42, 0, Math.PI);
  g.restore();
}

function mark(g, nr, x, y, r, cold) {
  g.fillStyle = cold ? COLD : EMBER;
  g.strokeStyle = "#fffaf0";
  g.lineWidth = r * 0.16;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  g.stroke();
  font(g, r * 1.25, { bold: true });
  g.fillStyle = "#fffaf0";
  g.textAlign = "center";
  g.textBaseline = "middle";
  // Old-style figures sit low, so they are centred by what is really inked.
  const m = g.measureText(nr);
  g.fillText(nr, x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  g.textBaseline = "alphabetic";
}

function picture(g, img, x, y, w, h, at = [0.5, 0.5], frame = true) {
  if (img) {
    const s = Math.max(w / img.width, h / img.height);
    const [sw, sh] = [w / s, h / s];
    g.drawImage(img, (img.width - sw) * at[0], (img.height - sh) * at[1], sw, sh, x, y, w, h);
  } else {
    const fill = g.createLinearGradient(x, y, x, y + h);
    fill.addColorStop(0, "#d8dfe2");
    fill.addColorStop(1, "#b9c7ce");
    g.fillStyle = fill;
    g.fillRect(x, y, w, h);
    emblem(g, x + w / 2, y + h / 2, Math.min(w, h) * 0.2, "#f3f0e8", "#c9d4d8");
  }
  if (!frame) return;
  g.strokeStyle = GOLD;
  g.lineWidth = 3;
  g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
}

const roundRect = (g, x, y, w, h, r) => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
};

const BLOCKS = {
  lead: (g, b, x, y, w) => write(g, b.lead, x, y, w, { size: 38, leading: 1.26, color: EMBER, italic: true }) + 18,
  text: (g, b, x, y, w) => write(g, b.text, x, y, w) + 18,
  head: (g, b, x, y) => (capitals(g, b.head, x, y + 26, 25, EMBER), y + 46),
  gap: (g, b, x, y) => y + b.gap,
  picture(g, b, x, y, w, images) {
    picture(g, images[b.picture], x, y, w, b.high, b.at);
    return (b.caption ? write(g, b.caption, x, y + b.high + 10, w, { size: 25, color: SOFT, italic: true }) : y + b.high) + 20;
  },
  tip(g, b, x, y, w) {
    const color = b.cold ? COLD : EMBER;
    const inner = w - 92;
    const h = write(g, b.text, 0, 0, inner, { size: 29, draw: false }) + 82;
    g.fillStyle = b.cold ? "#e3ebec" : "#f3e2c8";
    roundRect(g, x, y, w, h, 8);
    g.fill();
    g.fillStyle = color;
    g.fillRect(x, y, 8, h);
    capitals(g, b.tip, x + 44, y + 48, 25, color);
    write(g, b.text, x + 44, y + 62, inner, { size: 29 });
    return y + h + 20;
  },
  rows(g, b, x, y, w) {
    if (b.head) {
      g.fillStyle = GOLD;
      g.fillRect(x, y, w, 48);
      capitals(g, b.head[0], x + 20, y + 33, 22, "#fffaf0");
      capitals(g, b.head[1], x + 360, y + 33, 22, "#fffaf0");
      y += 48;
    }
    b.rows.forEach(([nr, name, text], i) => {
      const h = Math.max(write(g, text, 0, 0, w - 380, { size: 28, draw: false }), 40) + 30;
      if (i % 2) {
        g.fillStyle = "#efe5d0";
        g.fillRect(x, y, w, h);
      }
      mark(g, nr, x + 38, y + h / 2, 21);
      const nameHigh = write(g, `**${name}**`, 0, 0, 262, { size: 29, leading: 1.1, draw: false });
      write(g, `**${name}**`, x + 78, y + (h - nameHigh) / 2, 262, { size: 29, leading: 1.1 });
      write(g, text, x + 360, y + 15, w - 380, { size: 28 });
      y += h;
    });
    g.fillStyle = GOLD;
    g.fillRect(x, y, w, 3);
    return y + 20;
  },
  map(g, b, x, y, w, images) {
    const h = b.high;
    picture(g, images[b.map], x, y, w, h);
    // A frame like that of an old chart: a scale along the edges and a mark in the middle of each side.
    g.fillStyle = PAPER;
    g.strokeStyle = GOLD;
    g.lineWidth = 3;
    g.strokeRect(x + 14, y + 14, w - 28, h - 28);
    for (let i = 0; i < 24; i += 2) {
      g.fillStyle = GOLD;
      g.fillRect(x + (w * i) / 24, y, w / 24, 7);
      g.fillRect(x + (w * i) / 24, y + h - 7, w / 24, 7);
      g.fillRect(x, y + (h * i) / 24, 7, h / 24);
      g.fillRect(x + w - 7, y + (h * i) / 24, 7, h / 24);
    }
    for (const [dx, dy] of [[0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5]]) {
      diamond(g, x + w * dx, y + h * dy, 19, PAPER);
      diamond(g, x + w * dx, y + h * dy, 13, GOLD);
    }
    for (const { nr, name, at, side = "right", cold } of b.places) {
      const [px, py] = [x + at[0] * w, y + at[1] * h];
      font(g, 25, { bold: true });
      const tw = g.measureText(name).width + 34;
      const gap = nr ? 34 : 0;
      const [lx, ly] = { right: [px + gap, py - 21], left: [px - gap - tw, py - 21], top: [px - tw / 2, py - gap - 42], bottom: [px - tw / 2, py + gap] }[side];
      g.fillStyle = "rgba(247,240,225,.94)";
      roundRect(g, lx, ly, tw, 42, 4);
      g.fill();
      g.strokeStyle = cold ? COLD : EMBER;
      g.lineWidth = 2.5;
      g.stroke();
      font(g, 25, { bold: true });
      g.fillStyle = INK;
      g.textAlign = "center";
      g.fillText(name, lx + tw / 2, ly + 29);
      if (nr) mark(g, nr, px, py, 25, cold);
    }
    return y + h + 24;
  },
  people(g, b, x, y, w, images) {
    for (const p of b.people) {
      const pictured = "picture" in p;
      const [pw, ph] = pictured ? [232, 290] : [0, 0];
      const tx = x + (pictured ? pw + 36 : 0);
      const tw = w - (tx - x);
      if (pictured) picture(g, images[p.picture], x, y, pw, ph, [0.5, 0.1]);
      font(g, 44, { family: TITLE });
      g.fillStyle = p.cold ? COLD : EMBER;
      g.textAlign = "left";
      g.fillText(p.name, tx, y + 40);
      capitals(g, p.role, tx, y + 76, 20, SOFT);
      const end = write(g, p.text, tx, y + 94, tw, { size: 30, leading: 1.28 });
      y = Math.max(end, y + ph) + 34;
    }
    return y;
  },
  chapters(g, b, x, y, w, images) {
    for (const c of b.chapters) {
      picture(g, images[c.picture], x, y, w, 268, c.at ?? [0.5, 0.45]);
      mark(g, c.nr, x + 46, y + 268, 32);
      font(g, 44, { family: TITLE });
      g.fillStyle = EMBER;
      g.textAlign = "left";
      g.fillText(c.title, x + 96, y + 316);
      y = write(g, c.text, x, y + 338, w, { size: 28, leading: 1.26 }) + 22;
    }
    return y;
  },
  steps(g, b, x, y, w, images) {
    const gap = 30;
    const cw = (w - gap) / 2;
    const ph = cw * 0.66;
    for (let i = 0; i < b.steps.length; i += 2) {
      let low = y;
      b.steps.slice(i, i + 2).forEach((s, k) => {
        const sx = x + k * (cw + gap);
        picture(g, images[s.picture], sx, y, cw, ph);
        mark(g, s.nr, sx + 32, y + ph, 25);
        low = Math.max(low, write(g, s.text, sx, y + ph + 34, cw, { size: 27, leading: 1.22 }));
      });
      y = low + 18;
    }
    return y;
  },
  controls(g, b, x, y, w) {
    const columns = [0, 0.27, 0.5, 0.76].map((c) => x + 20 + c * w);
    g.fillStyle = GOLD;
    g.fillRect(x, y, w, 48);
    ["", "Controller", "Keyboard", "Touch"].forEach((t, i) => t && capitals(g, t, columns[i], y + 33, 21, "#fffaf0"));
    y += 48;
    b.controls.forEach((row, r) => {
      if (r % 2) {
        g.fillStyle = "#efe5d0";
        g.fillRect(x, y, w, 58);
      }
      row.forEach((t, i) => write(g, i ? t : `**${t}**`, columns[i], y + 12, w, { size: 28, color: i ? INK : EMBER }));
      y += 58;
    });
    g.fillStyle = GOLD;
    g.fillRect(x, y, w, 3);
    return y + 20;
  },
};

function paper(g) {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);
}

/** The tabs at the outer edge of right pages; the open section stands out. */
function tabs(g, section, spots) {
  const high = 172;
  let y = 150;
  for (const s of SECTIONS) {
    const here = s === section;
    const w = here ? 62 : 50;
    g.fillStyle = here ? EMBER : s.soon ? "#cdd8db" : "#dccba6";
    roundRect(g, W - w, y, w + 20, high - 10, [10, 0, 0, 10]);
    g.fill();
    g.save();
    g.translate(W - w / 2 + 2, y + (high - 10) / 2);
    g.rotate(Math.PI / 2);
    g.textBaseline = "middle";
    capitals(g, s.tab, 2, 0, 18, here ? "#fffaf0" : s.soon ? "#7d929a" : INK, "center");
    g.restore();
    if (s.first !== null && !here) spots.push({ x: (W - 90) / W, y: y / H, w: 90 / W, h: high / H, page: s.first });
    y += high;
  }
}

function footer(g, n, left, x, w) {
  const y = H - 54;
  g.fillStyle = GOLD;
  g.fillRect(x, y - 30, w, 2);
  diamond(g, x + w / 2, y - 29, 10, PAPER);
  diamond(g, x + w / 2, y - 29, 7, GOLD);
  font(g, 25, { bold: true });
  g.fillStyle = SOFT;
  g.textAlign = left ? "left" : "right";
  g.fillText(n, left ? x : x + w, y + 8);
}

function heading(g, page, x, y, w) {
  capitals(g, page.over, x + w / 2, y + 22, 21, SOFT, "center");
  let size = 68;
  do font(g, size--, { family: TITLE });
  while (g.measureText(page.title).width > w - 130);
  g.fillStyle = EMBER;
  g.textAlign = "center";
  g.fillText(page.title, x + w / 2, y + 88);
  const half = g.measureText(page.title).width / 2 + 38;
  for (const s of [-1, 1]) {
    diamond(g, x + w / 2 + s * half, y + 66, 9, GOLD);
    diamond(g, x + w / 2 + s * (half + 20), y + 66, 5, GOLD);
  }
  return y + 122;
}

function contents(g, spots) {
  emblem(g, W / 2, 330, 120, GOLD, "#f0c987");
  capitals(g, "The guide to", W / 2, 560, 26, SOFT, "center");
  font(g, 132, { family: TITLE });
  g.fillStyle = EMBER;
  g.textAlign = "center";
  g.fillText("Ember Isle", W / 2, 690);
  let y = 800;
  const [x, w] = [220, 760];
  for (const s of SECTIONS) {
    font(g, 34, { bold: !s.soon });
    g.fillStyle = s.soon ? "#8fa1a8" : INK;
    g.textAlign = "left";
    const name = s.chapter ? `${s.chapter}   ${s.title}` : s.tab;
    g.fillText(name, x, y + 34);
    const from = x + g.measureText(name).width + 14;
    const right = s.soon ? "under the ice" : String(s.first);
    font(g, 30, { italic: s.soon });
    g.textAlign = "right";
    g.fillText(right, x + w, y + 34);
    const to = x + w - g.measureText(right).width - 14;
    for (let d = from; d < to; d += 12) g.fillRect(d, y + 31, 3, 3);
    if (s.first !== null) spots.push({ x: x / W, y: (y - 12) / H, w: w / W, h: 72 / H, page: s.first });
    y += 76;
  }
  write(g, "Music: Made with ElevenMusic", 100, 1488, W - 200, { size: 23, color: SOFT, align: "center" });
}

function full(g, page, images) {
  picture(g, images[page.full], 0, 0, W, H, page.at, false);
  const dark = g.createLinearGradient(0, H * 0.6, 0, H);
  dark.addColorStop(0, "rgba(16,18,26,0)");
  dark.addColorStop(0.55, "rgba(16,18,26,.62)");
  dark.addColorStop(1, "rgba(16,18,26,.85)");
  g.fillStyle = dark;
  g.fillRect(0, H * 0.6, W, H * 0.4);
  capitals(g, page.over, OUTER, 1290, 28, "#f0c987");
  let size = 118;
  do font(g, size--, { family: TITLE });
  while (g.measureText(page.title).width > W - OUTER - INNER);
  g.fillStyle = "#fff6e4";
  g.textAlign = "left";
  g.fillText(page.title, OUTER - 4, 1400);
  write(g, page.text, OUTER, 1432, W - 2 * OUTER - 60, { size: 35, color: "#f3e8d2", italic: true });
}

const picturesOf = (page) =>
  [page.full, ...(page.blocks ?? []).flatMap((b) => [b.picture, b.map, ...[b.people, b.chapters, b.steps].flatMap((l) => l?.map((p) => p.picture) ?? [])])].filter(Boolean);

function print(g, n, images) {
  const page = PAGES[n];
  const spots = [];
  const left = n % 2 === 0;
  const x = left ? OUTER : INNER;
  const w = W - OUTER - INNER;
  paper(g);
  if (page.full) full(g, page, images);
  else if (page.contents) contents(g, spots);
  else if (page.blocks) {
    let y = heading(g, page, x, TOP - 30, w);
    for (const b of page.blocks) {
      // `head` can be a heading of its own or the top line of a table, `text` belongs to a tip.
      const kind = ["lead", "picture", "map", "rows", "people", "chapters", "steps", "tip", "controls", "gap", "text", "head"].find((k) => k in b);
      y = BLOCKS[kind](g, b, x, y, w, images);
    }
    if (y - 20 > BOTTOM && import.meta.env.DEV) console.warn(`Page ${n} "${page.title}" is ${Math.round(y - 20 - BOTTOM)} units too long`);
    footer(g, n, left, x, w);
  }
  if (!left && !page.full) tabs(g, page.section, spots);
  return spots;
}

/** The words of a page, for screen readers. */
export function wordsOf(n) {
  const page = PAGES[n];
  if (page.contents) return `Ember Isle, the guide. ${SECTIONS.map((s) => (s.chapter ? `Chapter ${s.chapter}: ${s.title}${s.soon ? " (not written yet)" : ""}` : s.tab)).join(". ")}.`;
  const words = [];
  const collect = (v, key) => {
    if (["picture", "map", "full", "side", "section", "nr", "at"].includes(key)) return;
    if (typeof v === "string") words.push(v.replaceAll("**", ""));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) collect(x, k);
  };
  collect({ over: page.over, title: page.title, text: page.text, blocks: page.blocks });
  return words.join(". ").replace(/([.!?])\. /g, "$1 ");
}

// --- pages for the book ----------------------------------------------------------------

export async function createPages(renderer, { width = 1536 } = {}) {
  const faces = [
    new FontFace(BODY, `url(${alegreya})`, { weight: "400" }),
    new FontFace(BODY, `url(${alegreyaItalic})`, { weight: "400", style: "italic" }),
    new FontFace(BODY, `url(${alegreyaBold})`, { weight: "700" }),
    new FontFace(TITLE, `url(${almendra})`, { weight: "700" }),
  ];
  for (const f of await Promise.all(faces.map((f) => f.load()))) document.fonts.add(f);

  const images = {};
  const loading = new Map();
  function fetchPicture(name) {
    if (!loading.has(name))
      loading.set(
        name,
        (async () => {
          const response = await fetch(`./story/${name}.webp`);
          if (!response.ok || !response.headers.get("content-type")?.startsWith("image")) return; // its frame stays empty
          images[name] = await createImageBitmap(await response.blob());
        })().catch((err) => console.warn(`No picture ${name}`, err)),
      );
    return loading.get(name);
  }

  const printed = new Map(); // page -> { texture, spots, complete }, the one used last at the end
  const scale = width / W;

  function make(n) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = Math.round(H * scale);
    const g = canvas.getContext("2d");
    g.scale(scale, scale);
    g.imageSmoothingQuality = "high";
    const spots = print(g, n, images);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
    renderer.initTexture(texture);
    canvas.width = canvas.height = 0; // it is on the graphics card now; phones allow little canvas memory
    return { texture, spots };
  }

  // Pages in the air while many leaves turn at once, before their own is printed.
  const blank = document.createElement("canvas");
  blank.width = blank.height = 4;
  const bg = blank.getContext("2d");
  bg.fillStyle = PAPER;
  bg.fillRect(0, 0, 4, 4);
  const empty = new THREE.CanvasTexture(blank);
  empty.colorSpace = THREE.SRGBColorSpace;

  const queue = [];
  let busy = false;
  async function work() {
    if (busy) return;
    busy = true;
    while (queue.length) {
      const n = queue.shift();
      if (printed.has(n)) continue;
      await Promise.all(picturesOf(PAGES[n]).map(fetchPicture));
      printed.set(n, make(n));
      while (printed.size > KEEP) {
        const [old, { texture }] = printed.entries().next().value;
        printed.delete(old);
        texture.dispose();
      }
      await new Promise((next) => setTimeout(next, 30)); // printing takes a moment; let a frame through
    }
    busy = false;
  }

  return {
    count: PAGES.length,
    texture(n) {
      const page = printed.get(n);
      if (!page) return empty;
      printed.delete(n); // to the end of the line
      printed.set(n, page);
      return page.texture;
    },
    want(list) {
      queue.splice(0, queue.length, ...list.filter((n) => !printed.has(n)));
      work();
    },
    /** Waits until these pages are printed. */
    async ready(list) {
      this.want(list);
      while (list.some((n) => !printed.has(n))) await new Promise((next) => setTimeout(next, 20));
    },
    /** Where a tap leads: a page number or null. */
    link(n, x, y) {
      return printed.get(n)?.spots.find((s) => x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h)?.page ?? null;
    },
  };
}
