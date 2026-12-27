// The flight on a thread of its own: the page may load and unpack as much as it likes, the bird never stutters.
import { createFlight } from "./flight.js";

let flight = null;
let size = null;
let going = true;
const early = []; // what was said before the flight was there

const says = {
  size: ({ width, height }) => (size = { width, height }),
  dive: ({ kind }) => flight.dive(kind),
  unname: () => flight.unname(),
  end() {
    going = false;
    flight.dispose();
    close();
  },
};

const next = self.requestAnimationFrame?.bind(self) ?? ((fn) => setTimeout(() => fn(performance.now()), 16));

async function begin({ canvas, width, height, ...rest }) {
  size = { width, height };
  flight = await createFlight(canvas, rest);
  flight.resize(width, height);
  flight.draw();
  postMessage("there");
  for (const message of early) says[message.say](message);
  let last = performance.now();
  let slow = 0;
  let share = 1; // fewer pixels when the graphics card cannot keep up
  let stroke = false;
  size = { width, height };
  let shown = "";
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
    if (flight.bird.stroke !== stroke && (stroke = !stroke)) postMessage("stroke");
    next(frame);
  })();
}

onmessage = ({ data }) => {
  if (data.say === "begin") begin(data).catch((error) => postMessage({ trouble: String(error?.stack ?? error) }));
  else if (flight || data.say === "size") says[data.say](data);
  else early.push(data);
};
