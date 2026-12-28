// The flight on a thread of its own: the page may load and unpack as much as it likes, the bird never stutters.
// This file only fetches fly.js and has nothing that another file could need. Safari runs a worker's first file a second time as soon as
// another one imports from it, and the second copy, which has no flight, then hears everything the page says (vite.config.js looks after it).
const early = []; // what the page says before fly.js is here
let say = (message) => early.push(message);
onmessage = ({ data }) => say(data);

const wrong = (error) => postMessage({ trouble: `${error} ${error?.stack ?? ""}` });
import("./fly.js").then(({ startFlight }) => {
  let flight = null;
  say = (message) => {
    if (message.say === "begin") flight = startFlight(message, postMessage, wrong);
    else flight.say(message);
    if (message.say === "end") close();
  };
  early.forEach((message) => say(message));
}, wrong);
