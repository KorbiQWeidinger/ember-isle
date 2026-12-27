// How the game runs, in numbers: for ?debug, see page/debug.js. Also counts where there is no page, beside it in src/sky/worker.js.
const EVERY = 0.5; // s

/** show({ name: text }): called twice a second. Returns count(real, busy, engine, scene, more): real: s since the picture before, busy: ms this one took the page. */
export function createMeter(show) {
  let [pictures, seconds, work, slowest] = [0, 0, 0, 0];
  let drawn = 0; // the engine only ever adds up
  return (real, busy, engine, scene, more = {}) => {
    pictures++;
    seconds += real;
    work += busy;
    slowest = Math.max(slowest, real);
    if (seconds < EVERY) return;
    const calls = engine._drawCalls.current;
    show({
      fps: Math.round(pictures / seconds),
      slowest: `${Math.round(slowest * 1000)} ms`,
      page: `${(work / pictures).toFixed(1)} ms`,
      size: `${engine.getRenderWidth()} x ${engine.getRenderHeight()}`,
      calls: Math.round((calls - drawn) / pictures),
      triangles: `${Math.round(scene.getActiveIndices() / 3000)}k`,
      ...more,
    });
    drawn = calls;
    [pictures, seconds, work, slowest] = [0, 0, 0, 0];
  };
}
