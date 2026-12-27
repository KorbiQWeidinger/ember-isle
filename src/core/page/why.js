// What this page has done so far, for when it does not start on some phone: open the start screen with ?why and all of it stands on the picture,
// also what the page did before it was thrown away. Nobody else sees it, and nothing is sent anywhere.
const KEY = "aythra-why";
const read = (key) => {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // Then it is only on the picture
  }
};

if (new URLSearchParams(location.search).has("why")) write(`${KEY}-on`, "1");
const on = read(`${KEY}-on`) !== null;
const before = on ? (read(KEY) ?? "") : "";
const lines = [];
let board = null;

/** One more thing that has happened. */
export function note(text) {
  if (!on) return;
  lines.push(`${(performance.now() / 1000).toFixed(1)} ${text}`);
  write(KEY, `${before.split("\n").slice(-14).join("\n")}\n---- ${location.pathname}\n${lines.join("\n")}`.trim());
  if (!board) {
    board = document.createElement("pre");
    board.id = "why";
    document.body.append(board);
  }
  board.textContent = read(KEY) ?? lines.join("\n");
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
