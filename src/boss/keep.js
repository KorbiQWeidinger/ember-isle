// What keeps a page of the game going in a browser: used by the town and by the final fight.
import { note } from "../core/page/debug.js";

/** A browser may keep an old page for ten minutes. If the site has a newer one, take that before anything big is loaded. script: import.meta.url */
export function takeNewest(script) {
  if (!import.meta.env.PROD) return;
  const mine = new URL(script).pathname.split("/").pop();
  if (![...document.scripts].some((one) => one.src.includes(mine))) return; // the start screen took this in and looks after itself
  fetch(location.href, { cache: "no-cache" })
    .then((r) => (r.ok ? r.text() : mine))
    .then((page) => {
      const newer = !page.includes(mine) && sessionStorage.getItem("left") !== mine;
      sessionStorage.setItem("left", newer ? mine : "");
      if (newer) location.reload();
    })
    .catch(() => {});
}

/** A phone may take the graphics card away, and the pictures are not kept unpacked: start over, but not again and again. */
export function startOver(canvas) {
  let left = false;
  canvas.addEventListener("webglcontextlost", () => {
    if (left) return;
    note("the graphics card is gone");
    const last = Number(sessionStorage.getItem("lost"));
    sessionStorage.setItem("lost", Date.now());
    if (Date.now() - last > 60000) location.reload();
    else document.getElementById("trouble").hidden = false;
  });
  onLeave(() => {
    left = true;
    canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
  });
}

/**
 * A phone keeps the page one has left, with all its pictures, beside the next one. So whoever draws hands everything back here,
 * and the page starts over when the browser's back button brings it here again.
 */
export function onLeave(giveBack) {
  addEventListener("pagehide", giveBack);
}
addEventListener("pageshow", (e) => e.persisted && location.reload());
