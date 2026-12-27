// A phone or a tablet gives one page far less memory than a computer: more than that, and the browser throws the page away.
// A worker cannot ask, the page has to tell it.
export const PHONE = globalThis.matchMedia?.("(pointer: coarse)").matches ?? false;
