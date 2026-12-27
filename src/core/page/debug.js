// What only we see, and only when the address asks for it. Without it nothing of this runs, and nothing is ever sent anywhere.
//   ?debug      how the game runs, in a corner: pictures a second, how long they take, their size, what is drawn, what the pictures take up
//   ?debug=log  and what the page has done so far, also before it was thrown away, for when it does not start on some phone
// It holds from page to page, until the start screen is opened without it.
const [KEY, LOG] = ["aythra-debug", "aythra-log"];
const read = (key) => {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    // Then it is only on the picture
  }
};

const asked = new URLSearchParams(location.search).get("debug");
if (asked !== null) write(KEY, asked || "on");
else if (!/\/(town|fight)\//.test(location.pathname)) for (const key of [KEY, LOG]) write(key, null);
const mode = asked !== null ? asked || "on" : read(KEY);
/** Does anybody want to see the numbers? */
export const debug = mode !== null;
const on = mode === "log";

const boards = {};
function put(id, text) {
  const board = (boards[id] ??= document.body.appendChild(Object.assign(document.createElement("pre"), { id, className: "debug", ariaHidden: "true" })));
  board.textContent = text;
}
/** numbers: { name: text }, from core/meter.js. */
export const readout = (numbers) => put("numbers", Object.entries(numbers).map(([name, value]) => `${name.padEnd(10)}${value}`).join("\n"));

const before = on ? (read(LOG) ?? "") : "";
const lines = [];

/** One more thing that has happened. */
export function note(text) {
  if (!on) return;
  lines.push(`${(performance.now() / 1000).toFixed(1)} ${text}`);
  write(LOG, `${before.split("\n").slice(-14).join("\n")}\n---- ${location.pathname}\n${lines.join("\n")}`.trim());
  put("log", read(LOG) ?? lines.join("\n"));
}

if (on) {
  addEventListener("error", (e) => note(`ERROR ${e.message}`));
  addEventListener("unhandledrejection", (e) => note(`ERROR ${e.reason}`));
  for (const kind of ["error", "warn"]) {
    const say = console[kind];
    console[kind] = (...all) => {
      note(`${kind}: ${all.map(String).join(" ").slice(0, 300)}`);
      say.apply(console, all);
    };
  }
  addEventListener("pagehide", () => note("left"));
  note(`${navigator.userAgent.replace(/^Mozilla\S+ /, "")} | ${innerWidth}x${innerHeight}@${devicePixelRatio}`);
}
