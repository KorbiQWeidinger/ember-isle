// Pictures of keys, buttons and gestures, for everything that explains the controls. Made by tools/controls-screen/.
import "./keys.css";

const ui = import.meta.glob("./ui/*.webp", { eager: true, query: "?url", import: "default" });
export const img = (name, attrs = "") => `<img src="${ui[`./ui/${name}.webp`]}" alt="" draggable="false" ${attrs}>`;
/** code: the key it stands for, as in KeyboardEvent.code. It then sinks in while that key is held, see press(). */
export const key = (text, lit = true, code = "") => `<span class="key ${lit ? "lit" : ""}"${code && ` data-code="${code}"`}>${text}</span>`;
const svg = (d) => `<svg viewBox="-8 -8 16 16" aria-hidden="true"><path d="${d}"/></svg>`;
export const ARROW = { left: svg("M2.5 -5.5L-3 0L2.5 5.5"), right: svg("M-2.5 -5.5L3 0L-2.5 5.5") };
export const GRID = svg("M-6 -6h4.6v4.6h-4.6zM1.4 -6h4.6v4.6h-4.6zM-6 1.4h4.6v4.6h-4.6zM1.4 1.4h4.6v4.6h-4.6z");
