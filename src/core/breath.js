// A breath between two portions of heavy work. All pictures of a phone's browser go through one queue to the graphics card, also those of the bird,
// which flies on a thread of its own while a page loads (src/sky/). Whoever fills that queue for a second stops the bird for a second.

const LONGEST = 1500; // ms; a graphics card that never answers must not stop the game
const LONG = 40; // ms of work after which it is time for the next one
const HIDDEN = 100; // ms; a page nobody looks at gets no pictures

const picture = () => new Promise((done) => {
  const late = setTimeout(done, HIDDEN);
  requestAnimationFrame(() => (clearTimeout(late), done()));
});

/**
 * Returns { breathe, rest }. breathe(): kept when the graphics card has done all it was told so far, and somebody else has had a turn.
 * rest(): the same, but only if the page has worked for a while since the last one. For long loops: a browser may not show the bird while the page works.
 */
export function createBreath(engine) {
  const gl = engine._gl;
  let last = 0; // when the last one was over
  async function breathe() {
    const from = performance.now();
    const all = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    do await picture();
    while (all && gl.getSyncParameter(all, gl.SYNC_STATUS) === gl.UNSIGNALED && performance.now() - from < LONGEST);
    gl.deleteSync(all);
    last = performance.now();
  }
  return { breathe, rest: async () => performance.now() - last > LONG && breathe() };
}
