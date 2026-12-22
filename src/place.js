// The address of the place in the game that was left for another page, such as the story book. Kept as long as the tab is open.
const NAME = "ember-isle-place";

export function leaveAt(address) {
  try {
    sessionStorage.setItem(NAME, address);
  } catch {} // blocked storage: the way back leads to the start
}

export function placeLeft() {
  try {
    return sessionStorage.getItem(NAME) ?? "/";
  } catch {
    return "/";
  }
}
