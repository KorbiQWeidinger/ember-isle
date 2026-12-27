// What keeps a page of the game going in a browser: used by the town and by the final fight.
import { note } from "../core/page/why.js";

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
  canvas.addEventListener("webglcontextlost", () => {
    note("the graphics card is gone");
    const last = Number(sessionStorage.getItem("lost"));
    sessionStorage.setItem("lost", Date.now());
    if (Date.now() - last > 60000) location.reload();
    else document.getElementById("trouble").hidden = false;
  });
}
