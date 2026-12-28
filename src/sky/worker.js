// The flight on a thread of its own: the page may load and unpack as much as it likes, the bird never stutters.
import { startFlight } from "./fly.js";

let flight = null;
onmessage = ({ data }) => {
  if (data.say === "begin") flight = startFlight(data, postMessage, (error) => postMessage({ trouble: `${error} ${error?.stack ?? ""}` }));
  else flight.say(data);
  if (data.say === "end") close();
};
postMessage("awake"); // only now: Safari loses what the page says while this file is still loading
