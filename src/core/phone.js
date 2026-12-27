// A phone or a tablet gives one page far less memory than a computer: more than that, and the browser throws the page away.
export const PHONE = matchMedia("(pointer: coarse)").matches;
