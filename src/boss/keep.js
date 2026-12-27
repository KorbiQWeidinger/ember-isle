// What keeps a page of the game going in a browser: used by the town and by the final fight.

/** A browser may keep an old page for ten minutes. If the site has a newer one, take that before anything big is loaded. script: import.meta.url */
export function takeNewest(script) {
  if (!import.meta.env.PROD) return;
  const mine = new URL(script).pathname.split("/").pop();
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
    const last = Number(sessionStorage.getItem("lost"));
    sessionStorage.setItem("lost", Date.now());
    if (Date.now() - last > 60000) location.reload();
    else document.getElementById("trouble").hidden = false;
  });
  // A phone keeps the page one has left, with all its pictures, beside the next one. So it hands everything back when it goes,
  // and starts over when the browser's back button brings it here again
  addEventListener("pagehide", () => {
    left = true;
    canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
  });
  addEventListener("pageshow", (e) => e.persisted && location.reload());
}
