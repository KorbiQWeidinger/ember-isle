// Everything written in the guide. Change a word or add a page here and the book follows:
// page numbers, the contents page, the tabs at the edge and the addresses are worked out from this list.
//
// A section starts on a left page. A section with `chapter: n` is shown at /story/n, the first one at /story.
// `soon: true` lists a chapter in the contents without pages of its own.
//
// A page is either { full: picture, over, title, text } (a picture to the edges) or { title, over, blocks: [...] }.
// Blocks, from top to bottom (drawn by src/story/pages.js):
//   { lead }                          a larger first paragraph
//   { head } { text } { gap }         a small heading, a paragraph, space in units (a page is 1200 x 1600)
//   { picture, high, at, caption }    at: [x, y] from 0 to 1, the part that stays in view when it is cut
//   { map, high, places }             places: { nr, name, at: [x, y], side: "left" | "right" | "top" | "bottom", cold }
//   { rows: [[nr, name, text]] }      a table with numbered marks; head: [left, right] for its top line
//   { people: [{ picture, name, role, text, cold }] }   add a character here
//   { chapters: [{ nr, title, picture, at, text }] }
//   { steps: [{ nr, picture, text }] }   two in a row
//   { tip, text, cold }               a box
//   { controls: [[action, controller, keyboard, touch]] }
// **Two stars** make words bold. Pictures are in public/story/<name>.webp; one that is missing leaves an empty frame.

export const BOOK = [
  {
    tab: "The story",
    pages: [
      { full: "winter", over: "The story of", title: "Ember Isle", text: "Winter has marched across the island for a hundred years. One girl carries the last living fire." },
      {
        over: "How it began",
        title: "Fire against ice",
        blocks: [
          { lead: "A great fire once burned in the heart of the mountain. Seven ember crystals carried its warmth to every corner of the island." },
          { text: "The islanders called it the **Great Ember**. Its spirit was a fox, and a dragon of living flame guarded it. Among its keepers was **Isveig**, who longed to be the one it chose. The fire never chose her." },
          { text: "So she put it out. She froze its dragon and made it hers. Her winter has moved forward every year since, and it has never once turned back." },
          { picture: "ember", high: 470, at: [0.5, 0.5], caption: "The basin of the Great Ember, as it was before the winter." },
          { text: "One crystal still burns. It keeps a single village golden, in one long autumn. **Brenna** grew up there, in the cottage by the gate. Now the ice has reached that gate." },
          { tip: "What has to be done", text: "Wake the seven crystals. Defeat the witch and her dragon. Bring back the spring." },
        ],
      },
      {
        over: "The island",
        title: "Seven crystals to wake",
        blocks: [
          {
            map: "island",
            high: 1130,
            places: [
              { nr: 1, name: "The village", at: [0.5, 0.86], side: "right" },
              { nr: 2, name: "The Pinewood", at: [0.26, 0.66], side: "right", cold: true },
              { nr: 3, name: "The fire caves", at: [0.74, 0.62], side: "left", cold: true },
              { nr: 4, name: "The sunken temple", at: [0.315, 0.45], side: "right", cold: true },
              { nr: 5, name: "The frozen sea", at: [0.13, 0.22], side: "right", cold: true },
              { nr: 6, name: "The white peak", at: [0.74, 0.28], side: "left", cold: true },
              { nr: 7, name: "The witch’s hall", at: [0.54, 0.16], side: "right", cold: true },
            ],
          },
          { text: "Each crystal she wakes throws winter back from the land around it. Snow melts, colour returns, and she grows stronger." },
        ],
      },
      {
        over: "Where they are",
        title: "The way across",
        blocks: [
          {
            rows: [
              [1, "The village", "The last one still burning. A stone golem has kept it for a hundred years."],
              [2, "The Pinewood", "White already. Ice wolves hunt between the trees."],
              [3, "The fire caves", "Behind the forge, where lava and ice fight for the same rock."],
              [4, "The sunken temple", "Sealed since the first war. Its walls show what happened."],
              [5, "The frozen sea", "Far out, under ice that breaks and drifts."],
              [6, "The white peak", "Above the last rope bridge, in a storm that never ends."],
              [7, "The dragon", "It swallowed the seventh, to keep it from the witch. She never found out."],
            ],
            head: ["Crystal", "Where it is kept"],
          },
          { gap: 18 },
          { picture: "icewall", high: 420, at: [0.5, 0.5], caption: "The wall of ice. Every year it stands a little further south." },
        ],
      },
      {
        over: "The people",
        title: "Who carries the fire",
        blocks: [
          {
            people: [
              { picture: "brenna", name: "Brenna", role: "The hero", text: "Stubborn, quick, and tired of being told to wait. Then she is the one everybody waits for. The Great Ember’s fire lives in her, and with it the fox." },
              { picture: "halvard", name: "Halvard", role: "The elder", text: "He raised her. He has known since she was small what she is, and hoped he would never have to tell her." },
              { picture: "kol", name: "Kol", role: "The smith", text: "Few words, big heart. He gives her the ember blade, thinks the prophecy is nonsense, and is glad to be wrong." },
              { picture: "golem", name: "The golem", role: "The guardian", text: "He kept the village crystal for a hundred years, until the ice took him. When it matters most he remembers whose side he is on.", cold: true },
            ],
          },
        ],
      },
      {
        over: "The enemy",
        title: "Who brings the winter",
        blocks: [
          { picture: "dragon", high: 720, at: [0.5, 0.35], caption: "Under the ice, deep in its throat, something still glows." },
          {
            people: [
              { picture: "witch", name: "Isveig, the ice witch", role: "Once a keeper of the fire", text: "Calm, proud, never in a hurry. The fire refused her, and she decided that no one would ever be warm again. She is what Brenna could become if being chosen were all that mattered.", cold: true },
              { name: "Jokul, her dragon", role: "Fire under the ice", text: "The most frightening thing on the island for four chapters, and the most beautiful thing in the last one.", cold: true },
            ],
          },
        ],
      },
      {
        over: "The way of the story",
        title: "Chapter by chapter",
        blocks: [
          {
            chapters: [
              { nr: 1, title: "Frost at the gate", picture: "golem-fight", at: [0.5, 0.52], text: "The last crystal goes dark and the golem turns on her. She gets up as a fox, beats him, and he kneels." },
              { nr: 2, title: "Wolves and fire", picture: "caves", at: [0.5, 0.35], text: "Through the Pinewood on paths only a fox can take, and into the caves behind the forge. The forest turns green again." },
              { nr: 3, title: "The sunken temple", picture: "temple", at: [0.5, 0.75], text: "The walls show the first war. Then the witch comes herself. One breath of the dragon freezes the village, and Halvard with it." },
            ],
          },
        ],
      },
      {
        over: "The way of the story",
        title: "To the first spring",
        blocks: [
          {
            chapters: [
              { nr: 4, title: "The white climb", picture: "climb", at: [0.5, 0.75], text: "Across the frozen sea, up the white peak, hunted all the way. When the dragon has her at last, it sees her fire and hesitates." },
              { nr: 5, title: "The witch’s hall", picture: "hall", text: "The seventh crystal glows deep in the dragon’s throat. She wakes it, and the dragon burns again. The witch stands alone." },
              { nr: 6, title: "The first spring", picture: "spring", at: [0.5, 0.6], text: "The Great Ember is lit. The village thaws, and Halvard finishes the sentence he was in the middle of." },
            ],
          },
        ],
      },
    ],
  },
  {
    tab: "Chapter 1",
    chapter: 1,
    title: "Frost at the gate",
    pages: [
      { full: "gate", over: "Chapter one", title: "Frost at the gate", text: "One evening the last crystal goes dark." },
      {
        over: "Chapter one",
        title: "The last golden evening",
        blocks: [
          { lead: "Brenna lives at the edge of the village. Beyond the gate, in a ring of old stones, burns the crystal that keeps the winter out." },
          { text: "Tonight its light looks thin. She walks up the path to see, and the golem who has guarded it all her life stands beside it as always. Then the fire dies." },
          {
            head: ["Step", "What happens"],
            rows: [
              [1, "The path", "Leave the cottage and walk north through the gate."],
              [3, "The crystal", "Come close. Its fire flickers and goes out."],
              [5, "The frost", "Ice breaks from the ground and the golem wakes."],
              [7, "The fight", "Dodge, then strike. She finds the fox in her."],
              [11, "The thaw", "The golem kneels and the crystal burns again."],
            ],
          },
          { gap: 14 },
          { picture: "evening", high: 480, at: [0.5, 0.5] },
          { tip: "You will need", text: "Nothing but a steady hand. The **ember blade** is with her from the start, and she finds the **fox** on the way." },
        ],
      },
      {
        over: "Chapter one",
        title: "The village edge",
        blocks: [
          {
            map: "village",
            high: 1290,
            places: [
              { nr: 1, name: "Brenna’s cottage", at: [0.62, 0.79], side: "left" },
              { nr: 2, name: "The gate", at: [0.478, 0.611], side: "right" },
              { nr: 3, name: "The last crystal", at: [0.444, 0.264], side: "left" },
              { nr: 6, name: "The golem", at: [0.533, 0.328], side: "right", cold: true },
              { name: "The wall of ice", at: [0.5, 0.05], side: "right", cold: true },
            ],
          },
        ],
      },
      {
        over: "Walkthrough",
        title: "From the gate to the frost",
        blocks: [
          {
            steps: [
              { nr: 1, picture: "step-01", text: "You start in front of the **cottage**. Follow the trodden path north." },
              { nr: 2, picture: "step-02", text: "Walk through the **village gate**. The beam of light beyond it shows the way." },
              { nr: 3, picture: "step-03", text: "In the clearing the **last crystal** burns on its stone. Go right up to it." },
              { nr: 4, picture: "step-04", text: "Its fire flares, sinks, flares once more. Then it is **gone**." },
              { nr: 5, picture: "step-05", text: "**Ice** breaks out of the ground around it and frost races over the grass. Step back." },
              { nr: 6, picture: "step-06", text: "The **golem** opens his eyes, and they are blue. He roars. Get ready to move." },
            ],
          },
        ],
      },
      {
        over: "Walkthrough",
        title: "From the fight to the thaw",
        blocks: [
          {
            steps: [
              { nr: 7, picture: "step-07", text: "He raises his fist and **frost creeps** over the ground. Run off it, or jump." },
              { nr: 8, picture: "step-08", text: "If the wave catches her, she falls. The **first time**, that is no defeat." },
              { nr: 9, picture: "step-09", text: "She gets up in flames, as a **fox**. From now on you can change whenever you like." },
              { nr: 10, picture: "step-10", text: "Strike while he **catches his breath**. Every good blow opens ember cracks in him." },
              { nr: 11, picture: "step-11", text: "Beaten, he **kneels**. The crystal answers, and warmth drives the snow back." },
              { nr: 12, picture: "step-12", text: "Look up. **Something with wings** passes over the clearing. This was only the first." },
            ],
          },
        ],
      },
      {
        over: "Enemy",
        title: "The stone golem",
        blocks: [
          { picture: "golem-fight", high: 540, at: [0.5, 0.4] },
          { lead: "Dodge, then strike. He is slow to stop and slow to start again, and that is all you need." },
          {
            head: ["Sign", "What to do"],
            rows: [
              ["a", "His fist goes up", "Frost shows where the wave will reach. Leave it."],
              ["b", "The fist lands", "Be in the air, or far away. Right under it, jumping does not help."],
              ["c", "He stands still", "This is your moment. Strike four times; the fourth blow hits hardest."],
              ["d", "His ice glows", "His stone turns most of every blow. Keep away and wait."],
            ],
          },
          { gap: 10 },
          { tip: "Read the bodies", text: "The more cracks glow in him, the weaker he is. The more frost lies on her, the weaker she is: the **fifth** hit is too many. Keep away for a while and it melts.", cold: true },
        ],
      },
      {
        over: "Brenna",
        title: "Two forms, one fire",
        blocks: [
          {
            people: [
              { picture: "hero", name: "The elf", role: "Ember blade", text: "Four strikes in a row, and long enough arms to stay out of trouble. The last strike of the four hits twice as hard." },
              { picture: "fox", name: "The fox", role: "Quick and low", text: "She changes in one burning leap. Nothing can touch her while she is in the flames." },
            ],
          },
          {
            controls: [
              ["Walk and run", "Left stick", "W A S D, Shift", "Drag left"],
              ["Look around", "Right stick", "Right drag", "Drag right"],
              ["Jump", "A", "Space", "Flick up"],
              ["Strike", "X", "J or click", "Tap"],
              ["Change form", "Y", "F", "Hold still"],
              ["Controls", "Menu", "Esc", "Three fingers"],
            ],
          },
        ],
      },
      {
        over: "Chapter one",
        title: "One awake, six to go",
        blocks: [
          { picture: "after", high: 700, at: [0.5, 0.5] },
          { lead: "The village is safe for now. The golem kneels, amber where he was blue, and the snow has gone from the clearing." },
          { text: "But the wall of ice still stands behind the stones, and whatever flew over her came from there. The Pinewood lies on the way, and it is white already." },
          { tip: "Under the ice", text: "The pages of chapter two are still frozen. They thaw when the chapter can be played.", cold: true },
        ],
      },
    ],
  },
  { tab: "Chapter 2", chapter: 2, title: "Wolves and fire", soon: true },
  { tab: "Chapter 3", chapter: 3, title: "The sunken temple", soon: true },
  { tab: "Chapter 4", chapter: 4, title: "The white climb", soon: true },
  { tab: "Chapter 5", chapter: 5, title: "The witch’s hall", soon: true },
  { tab: "Chapter 6", chapter: 6, title: "The first spring", soon: true },
];

/** How many chapters have pages: /story/1 up to /story/<this>. */
export const CHAPTERS = Math.max(...BOOK.filter((s) => s.pages && s.chapter).map((s) => s.chapter));
