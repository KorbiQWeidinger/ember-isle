// Keeps a flight going: draws it again and again, with fewer pixels when the graphics card cannot keep up, and does what the page says.
import { createMeter } from "../core/meter.js";
import { createFlight } from "./flight.js";

const next = globalThis.requestAnimationFrame?.bind(globalThis) ?? ((fn) => setTimeout(() => fn(performance.now()), 16));

/**
 * tell(what): { numbers } with debug, "there" when one can see clouds, "full" and "flown", see createFlight(). wrong(error): it does not work.
 * Returns { say(message) }: { say: "size", width, height }, { say: "dive", kind }, "unname", { say: "choose", words }, see title.js, or "end".
 */
export function startFlight({ canvas, width, height, debug, ...rest }, tell, wrong) {
  let flight = null;
  let size = { width, height };
  let going = true;
  const early = []; // what was said before the flight was there
  const says = {
    size: ({ width, height }) => (size = { width, height }),
    dive: ({ kind }) => flight.dive(kind),
    unname: () => flight.unname(),
    choose: ({ words }) => flight.choose(words),
    end() {
      going = false;
      flight?.dispose();
    },
  };
  async function begin() {
    flight = await createFlight(canvas, { ...rest, tell });
    if (!going) return flight.dispose();
    flight.full.catch(wrong);
    flight.resize(size.width, size.height);
    flight.draw();
    tell("there");
    for (const message of early) says[message.say](message);
    let last = performance.now();
    let slow = 0;
    let share = 1;
    let shown = "";
    const count = debug && createMeter((numbers) => tell({ numbers }));
    (function frame() {
      if (!going) return;
      const now = performance.now();
      const real = (now - last) / 1000;
      last = now;
      slow = Math.min(2, Math.max(0, slow + (real > 1 / 40 ? Math.min(real, 0.1) : -real * 0.5)));
      if (slow === 2 && share > 0.5) [share, slow] = [share * 0.8, 0];
      const wanted = `${Math.round(size.width * share)} ${Math.round(size.height * share)}`;
      if (wanted !== shown) flight.resize(...(shown = wanted).split(" ").map(Number));
      flight.step(Math.min(real, 1 / 20));
      flight.draw();
      if (count) count(real, performance.now() - now, flight.engine, flight.scene);
      next(frame);
    })();
  }
  canvas.addEventListener("webglcontextlost", () => going && wrong(new Error("the graphics card is gone")));
  begin().catch(wrong);
  return {
    say(message) {
      if (flight || message.say === "size" || message.say === "end") says[message.say](message);
      else early.push(message);
    },
  };
}
