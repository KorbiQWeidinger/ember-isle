// How far the player has come. Only the chapter is kept, in the browser; "Continue" on the start screen goes back to its beginning.
const KEY = "ember-isle-progress";
/** The chapters one can begin with, by page. Waking up is not among them: that is what "Start" is for. */
const CHAPTERS = {
  town: ["town", "feast", "attack", "doors", "ember", "morning"],
  fight: ["golem", "rival", "dragon"],
};

/** { page, chapter }, or null for somebody who has not begun or has seen the end. */
export function progress() {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY));
    return CHAPTERS[kept?.page]?.includes(kept.chapter) ? kept : null;
  } catch {
    return null; // a private window keeps nothing
  }
}

function forget() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // See above
  }
}

let chosen = null;
/** The start screen says where to begin, before it takes that page in. other: the chapter of the same page that may still be chosen instead. */
export function choose(page, chapter, other = null) {
  chosen = { page, chapter, other };
}

/** The chapter this page may have to begin with after all, once somebody has chosen, or null. */
export const otherOf = (page) => (chosen?.page === page ? chosen.other : null);

/** Where this page begins: the address says so, or else what was kept. */
export function firstOf(page) {
  if (chosen) return chosen.page === page ? chosen.chapter : null;
  const params = new URLSearchParams(location.search);
  if (params.has("at")) return params.get("at");
  const kept = params.has("inspect") ? null : progress();
  return kept?.page === page ? kept.chapter : null;
}

/** Returns a function that is told the chapter in every step and keeps each new one. */
export function keeper(page) {
  let last = null;
  return (chapter) => {
    if (chapter === last) return;
    last = chapter;
    if (chapter === "end") return forget();
    if (!CHAPTERS[page].includes(chapter)) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ page, chapter }));
    } catch {
      return; // a private window keeps nothing, so the address must go on saying where she is
    }
    // Loading the page again now leads to where she is, not to where the address once began
    if (location.search) history.replaceState(null, "", location.pathname);
  };
}
