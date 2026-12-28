// How everything the game needs comes from the server. The server is now and then too busy for one of our hundreds of files ("503"), and a phone
// loses the net for a moment: so each file is asked for again, a little later each time, before anybody has to do without it.
const AGAIN = [0.4, 1, 2.5, 5]; // s before each further try
const PASSING = (status) => status >= 500 || status === 429 || status === 408; // it may be better in a moment

const pause = (seconds) => new Promise((done) => setTimeout(done, seconds * (0.7 + 0.6 * Math.random()) * 1000)); // not all of them at once

/** The answer of the server for this address. Fails when the file is not there, or does not come however often one asks. */
export async function fetchFile(url) {
  for (let tries = 0; ; tries++) {
    let why;
    try {
      const answer = await fetch(url);
      if (answer.ok) return answer;
      why = new Error(`${answer.status} for ${url}`);
      if (!PASSING(answer.status)) tries = Infinity;
    } catch (error) {
      why = error; // no net
    }
    if (tries >= AGAIN.length) throw why;
    await pause(AGAIN[tries]);
  }
}
