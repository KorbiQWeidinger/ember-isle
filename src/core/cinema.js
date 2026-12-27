// Plays a sequence: camera, sounds, spoken lines and everything that happens, all by one clock that follows the music. A sequence is
// nothing but data (docs/cinematics.md), such as src/town/SC001.js. What its events mean is told by the place that plays it.
import { Vector3 } from "./babylon.js";
import { clamp, near, rad, smoothstep } from "./numbers.js";
import { TALL } from "../sky/dives.js";
import "./cinema.css";

const HOLD = 0.7; // s a button is held to skip
const LAST = (keys) => keys[keys.length - 1];

/** A smooth way through points in time: keys [{ t, [name]: [x, y, z] }]. Returns at(t, into). It starts and ends at rest where a key says `rest`. */
export function curve(keys, name = "at") {
  const slopes = keys.map((key, i) => {
    const [a, b] = [keys[i - 1], keys[i + 1]];
    if (key.rest || (!a && !b)) return [0, 0, 0];
    return key[name].map((v, k) => {
      const before = a && (v - a[name][k]) / (key.t - a.t);
      const after = b && (b[name][k] - v) / (b.t - key.t);
      if (!a || !b) return a ? before : after;
      return (before * (b.t - key.t) + after * (key.t - a.t)) / (b.t - a.t);
    });
  });
  return (t, into) => {
    let i = keys.findIndex((key) => key.t > t);
    if (i === 0 || keys.length === 1) return into.set(...keys[0][name]);
    if (i < 0) return into.set(...LAST(keys)[name]);
    const [a, b] = [keys[i - 1], keys[i]];
    const long = b.t - a.t;
    const k = (t - a.t) / long;
    const [k2, k3] = [k * k, k * k * k];
    const [h0, h1, h2, h3] = [2 * k3 - 3 * k2 + 1, k3 - 2 * k2 + k, 3 * k2 - 2 * k3, k3 - k2];
    const value = (n) => h0 * a[name][n] + h1 * long * slopes[i - 1][n] + h2 * b[name][n] + h3 * long * slopes[i][n];
    return into.set(value(0), value(1), value(2));
  };
}

/**
 * One camera move: { from, to, ride, path: [{ t, from, at, fov, tall }] }. ride: the points are told from somebody who moves: to its left, up,
 * ahead; a ride with into(place) turns a place of its own room into one of the world. tall: { from, at, fov }, what of it is different on a screen that stands upright.
 */
function createShot({ ride, path, ...shot }) {
  const waysOf = (keys) => ["from", "at", "fov"].map((name) => curve(keys.map((key) => ({ ...key, fov: [key.fov ?? 46, 0, 0] })), name));
  const [wide, tall] = [waysOf(path), waysOf(path.map((key) => ({ ...key, ...key.tall })))];
  const values = [new Vector3(), new Vector3(), new Vector3()];
  let turn = null; // the camera follows a turn a little later
  return {
    ...shot,
    /** Returns { from, at, fov }. rides: name -> { pos, yaw }. */
    look(t, dt, rides, upright) {
      (upright ? tall : wide).forEach((way, i) => way(t, values[i]));
      const [from, at, fov] = values;
      if (rides[ride]?.into) for (const one of [from, at]) rides[ride].into(one);
      else if (ride) {
        const { pos, yaw } = rides[ride];
        turn = turn === null ? yaw : turn + Math.atan2(Math.sin(yaw - turn), Math.cos(yaw - turn)) * near(shot.lag ?? 2.6, dt);
        const [s, c] = [Math.sin(turn), Math.cos(turn)];
        for (const one of [from, at]) one.set(pos.x + one.x * c + one.z * s, pos.y + one.y, pos.z - one.x * s + one.z * c);
      }
      return { from, at, fov: fov.x };
    },
  };
}

/** What of a sequence is heard belongs to it by name: "SC001/bell". */
const own = (sequence, name) => (name.includes("/") ? name : `${sequence.id}/${name}`);

/** cam: from camera.js. sound: from sound.js. say(line): speaks one line and returns nothing; hush(): stops it. */
export function createCinema(camera, cam, { sound, say = () => {}, hush = () => {} }) {
  const gem = Object.assign(document.createElement("div"), { id: "skip", ariaHidden: "true" });
  const words = Object.assign(document.createElement("p"), { id: "subtitle" });
  document.body.append(gem, words);
  const [from, at, focus] = [new Vector3(), new Vector3(), new Vector3()];
  let cued = null; // { sequence, begun, track, heard } since its first second
  let running = null;
  let time = 0; // s of the sequence that runs

  /** Starts the music when it can be heard, at the second it is then, and the sounds that lie ahead of the picture. */
  function hear(one, time) {
    const { sequence } = one;
    if (sequence.music && !one.track) one.track = sound.cue(own(sequence, sequence.music), time, sequence.volume);
    const all = sequence.sounds ?? [];
    while (all[one.heard]?.t <= time) {
      const { t, name, at: place, ...how } = all[one.heard++];
      if (time - t < 0.4) sound.play(own(sequence, name), { gap: 0, vary: 0, ...how, at: place && new Vector3(...place) });
    }
  }
  const begin = (sequence, time) => ({ sequence, begun: performance.now() - time * 1000, track: null, heard: 0, timer: 0 });
  const subtitles = () => {
    try {
      return localStorage.getItem("aythra-subtitles") === "on";
    } catch {
      return false;
    }
  };

  const cinema = {
    /** The sequence that runs, or null. */
    get running() {
      return running;
    },
    get time() {
      return time;
    },
    /** What has the light and the most detail now, or null. */
    get focus() {
      return running?.focus ? focus : null;
    },
    /** Its music and first sounds begin before there is a picture, while the bird still dives: `lead` s ahead of it. */
    cue(sequence, lead = 0) {
      const one = (cued = begin(sequence, sequence.from - lead));
      const listen = () => hear(one, (performance.now() - one.begun) / 1000);
      listen();
      one.timer = setInterval(listen, 50);
    },
    /**
     * Plays it, as a part of a story: yield* cinema.run(...). tell: from telling.js.
     * scene: { rides: { name: { pos, yaw } or { into(place) } }, does: { name(value) }, tracks: { name(k, t) } }: what its events, tracks and rides mean.
     */
    *run(sequence, tell, { rides = {}, does = {}, tracks = {} } = {}) {
      running = sequence;
      const shots = sequence.camera.map(createShot);
      const light = sequence.focus && curve(sequence.focus);
      const events = [...(sequence.events ?? [])].sort((a, b) => a.t - b.t);
      const spoken = [...(sequence.lines ?? [])].sort((a, b) => a.t - b.t);
      const moves = (sequence.tracks ?? []).map((track) => ({ ...track, done: false }));
      time = sequence.from;
      let held = 0;
      let calm = false; // the button that started the game has been let go
      let until = 0; // when the subtitle goes
      const happen = () => {
        while (events[0]?.t <= time) {
          const { do: what, value } = events.shift();
          does[what](value, time);
        }
        for (const move of moves) {
          if (move.done || time < move.from) continue;
          const k = clamp((time - move.from) / (move.to - move.from), 0, 1);
          move.done = k === 1;
          tracks[move.do](move.soft === false ? k : smoothstep(k, 0, 1), time);
        }
      };
      cam.film = (dt) => {
        const seen = shots.filter((shot) => time >= shot.from && time <= shot.to);
        const [first, next] = seen.length ? seen : [LAST(shots)];
        const upright = camera.getEngine().getAspectRatio(camera) < 1;
        const a = first.look(time, dt, rides, upright);
        let fov = a.fov;
        from.copyFrom(a.from);
        at.copyFrom(a.at);
        if (next) { // one move goes over into the other
          const b = next.look(time, dt, rides, upright);
          const k = smoothstep(time, next.from, first.to);
          Vector3.LerpToRef(from, b.from, k, from);
          Vector3.LerpToRef(at, b.at, k, at);
          fov += (b.fov - fov) * k;
        }
        camera.position.copyFrom(from);
        camera.fov = rad(fov * (upright ? TALL : 1));
        camera.setTarget(at);
      };
      // The first moment is set up and drawn while the page still loads. The clock and the music begin with the next one
      happen();
      light?.(time, focus);
      yield;
      const one = cued?.sequence === sequence ? cued : begin(sequence, sequence.from);
      clearInterval(one.timer);
      cued = null;
      time = Math.max(sequence.from, one.track?.time ?? (performance.now() - one.begun) / 1000);
      while (time < sequence.length) {
        hear(one, time);
        happen();
        light?.(time, focus);
        while (spoken[0]?.t <= time) {
          const line = spoken.shift();
          until = time + (say(line) || 0.7 + line.text.length * 0.065);
          if (subtitles()) words.textContent = line.text;
        }
        if (time > until) words.textContent = "";
        yield;
        const { hold = false, pause = false } = tell.input;
        calm ||= !hold;
        held = hold && calm && sequence.skips !== false ? held + tell.dt : 0;
        gem.style.setProperty("--held", held / HOLD);
        gem.classList.toggle("on", held > 0.12);
        if (held >= HOLD || (pause && sequence.skips !== false)) break;
        time += tell.dt;
        // The music does not wait: the picture catches up with it, or gives it time
        const off = one.track ? one.track.time - time : 0;
        time += Math.abs(off) > 0.3 ? off : off * near(2, tell.dt);
      }
      const skipped = time < sequence.length;
      time = sequence.length;
      if (skipped) hush();
      happen(); // whatever it was to leave behind is there now
      gem.classList.remove("on");
      words.textContent = "";
      one.track?.fade(skipped ? 1.2 : (sequence.fade ?? 3));
      return skipped;
    },
    /** The camera is given back. */
    end() {
      cam.film = running = null;
    },
  };
  return cinema;
}
