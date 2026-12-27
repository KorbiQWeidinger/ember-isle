// The words, keys and places to touch of the menu, and the small ember that opens it. One version for every part of the game.
import "./menu.css";

const PAGE = `
<button type="button" id="ember" aria-label="Menu"><img src="/loading/crystal-lit.webp" alt="" /></button>
<div id="menu" role="dialog" aria-modal="true" aria-label="Menu" hidden>
  <nav>
    <span class="pad"><kbd>LB</kbd></span><span class="keys"><kbd>Q</kbd></span>
    <button type="button" data-tab="items">Items</button>
    <button type="button" data-tab="clothes">Clothes</button>
    <button type="button" data-tab="controls">Controls</button>
    <span class="keys"><kbd>E</kbd></span><span class="pad"><kbd>RB</kbd></span>
  </nav>
  <button type="button" class="back" aria-label="Back to the game"></button>
  <button type="button" data-slot="up"></button>
  <button type="button" data-slot="right"></button>
  <button type="button" data-slot="down"></button>
  <button type="button" data-slot="left"></button>
  <div class="what" aria-live="polite"><h2 class="name"></h2><div class="gems" role="img"></div><p class="use"></p></div>
  <button type="button" class="wear" hidden><span class="pad"><kbd>A</kbd></span><span class="keys"><kbd>Enter</kbd></span> Get dressed</button>
  <p class="help">
    <span class="pad"><span class="belt"><kbd>A</kbd> Take</span><span class="belt"><kbd>X</kbd> Move</span><span><kbd>B</kbd> Back</span></span>
    <span class="keys"><span class="belt"><kbd>Enter</kbd> Take</span><span class="belt"><kbd>R</kbd> Move</span><span><kbd>Esc</kbd> Back</span></span>
  </p>
  <table>
    <tbody>
      <tr><th>Run</th><td class="pad">Left stick</td><td class="keys">W A S D</td><td class="thumbs">Left thumb</td></tr>
      <tr><th>Look</th><td class="pad">Right stick</td><td class="keys">Mouse</td><td class="thumbs">Right thumb</td></tr>
      <tr><th>Strike</th><td class="pad"><kbd>X</kbd></td><td class="keys">Left button or <kbd>J</kbd></td><td class="thumbs">Tap right</td></tr>
      <tr><th>Shield</th><td class="pad"><kbd>LT</kbd></td><td class="keys">Right button or <kbd>Shift</kbd></td><td class="thumbs">Hold right</td></tr>
      <tr><th>Jump</th><td class="pad"><kbd>A</kbd></td><td class="keys"><kbd>Space</kbd></td><td class="thumbs">Flick up right</td></tr>
      <tr><th>Fox</th><td class="pad"><kbd>A</kbd> in the air, or <kbd>Y</kbd></td><td class="keys"><kbd>Space</kbd> in the air, or <kbd>F</kbd></td><td class="thumbs">Flick up in the air</td></tr>
      <tr><th>Items</th><td class="pad">The cross</td><td class="keys"><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> <kbd>4</kbd></td><td class="thumbs">Hold her and slide</td></tr>
      <tr><th>Subtitles</th><td colspan="3"><button type="button" class="subtitles"><span class="pad"><kbd>A</kbd></span><span class="keys"><kbd>Enter</kbd></span> <b></b></button></td></tr>
    </tbody>
  </table>
  <small>Music: Made with ElevenMusic</small>
</div>
`;

/** Puts the menu into the page. Returns its ember. */
export function layMenu() {
  document.body.insertAdjacentHTML("beforeend", PAGE);
  return document.getElementById("ember");
}
