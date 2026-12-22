// Everything the gallery at /assets shows, in order: the first one is /assets/1. Add new models at the end,
// so that addresses people have kept stay right.
// kind: how it is brought in, see assets.js. words: what else it is found by when searching.
// play: one can control it at /play/<nr>. fight: it can fight, at /fight/<nr>/vs/<nr>. Both need a body in fighters.js.
export const CATALOGUE = [
  { name: "Emberleaf Wanderer", kind: "hero", group: "characters", play: true, fight: true, words: "elf hero character girl player" },
  { name: "Ember Fox", kind: "fox", group: "characters", play: true, fight: true, words: "fire form character animal player" },
  { name: "Crystal Stone Golem", kind: "golem", group: "enemies", play: true, fight: true, words: "enemy ice character monster boss" },
  { name: "Ember Crystal", kind: "prop", file: "crystal", group: "props", words: "shrine pedestal glow fire rings" },
  { name: "Cottage", kind: "prop", file: "cottage", group: "buildings", words: "house home building village" },
  { name: "Stone Lantern", kind: "prop", file: "lantern", group: "props", words: "light flame fire lamp" },
  { name: "Ember Blade", kind: "blade", group: "props", words: "sword weapon fire hero" },
  { name: "Village Gate", kind: "piece", file: "gate", group: "buildings", words: "door arch building wood" },
  { name: "Stone Wall", kind: "piece", file: "stone_wall", group: "buildings", words: "fence village rock" },
  { name: "Great Oak", kind: "piece", file: "oak_great", group: "trees", words: "tree forest gold leaves" },
  { name: "Split Oak", kind: "piece", file: "oak_split", group: "trees", words: "tree forest gold leaves" },
  { name: "Twisted Oak", kind: "piece", file: "oak_twisted", group: "trees", words: "tree forest gold leaves" },
  { name: "Round Oak", kind: "piece", file: "oak_round", group: "trees", words: "tree forest gold leaves" },
  { name: "Dense Pine", kind: "piece", file: "pine_dense", group: "trees", words: "tree forest conifer fir" },
  { name: "Wide Pine", kind: "piece", file: "pine_wide", group: "trees", words: "tree forest conifer fir" },
  { name: "Open Pine", kind: "piece", file: "pine_open", group: "trees", words: "tree forest conifer fir" },
  { name: "Blue Pine", kind: "piece", file: "pine_blue", group: "trees", words: "tree forest conifer fir" },
  { name: "Old Pine", kind: "piece", file: "pine_old", group: "trees", words: "tree forest conifer fir" },
  { name: "Crooked Pine", kind: "piece", file: "pine_crooked", group: "trees", words: "tree forest conifer fir" },
  { name: "Tree Stump", kind: "piece", file: "stump", group: "trees", words: "wood forest" },
  { name: "Rock Heap", kind: "piece", file: "rock_heap", group: "stones", words: "stone boulder" },
  { name: "Rock Slabs", kind: "piece", file: "rock_slabs", group: "stones", words: "stone boulder" },
  { name: "Standing Stone", kind: "piece", file: "rock_standing", group: "stones", words: "rock boulder ring" },
  { name: "Ice Crown", kind: "piece", file: "ice_crown", group: "stones", words: "winter frost crystal" },
  { name: "Ice Spikes", kind: "piece", file: "ice_spike", group: "stones", words: "winter frost crystal" },
  { name: "Ice Block", kind: "piece", file: "ice_block", group: "stones", words: "winter frost" },
  { name: "Ice Wall", kind: "piece", file: "ice_wall", group: "stones", words: "winter frost cliff glacier" },
  { name: "Frozen Letters", kind: "piece", file: "ice_letters", group: "stones", words: "winter frost text ember isle" },
  { name: "Village Elder", kind: "elder", group: "characters", play: true, words: "character wizard magic staff old man npc" },
  { name: "Fox Staff", kind: "staff", group: "props", words: "elder magic wizard weapon wood ember glow" },
  { name: "Ferenc the Innkeeper", kind: "innkeeper", group: "characters", play: true, fight: true, words: "character friend man cook chef tavern inn hammer spoon ladle beer npc" },
  { name: "Ice Lectern", kind: "lectern", group: "props", words: "altar stand table pedestal winter frost crystal book story guide" },
  { name: "Story Book", kind: "book", group: "props", words: "guide pages chapters leather gold read" },
];

// One page each, at /assets/<id>. cover: the number of the model on the group's card.
export const GROUPS = [
  { id: "characters", name: "Characters", cover: 1 },
  { id: "enemies", name: "Enemies", cover: 3 },
  { id: "buildings", name: "Buildings", cover: 5 },
  { id: "trees", name: "Trees", cover: 10 },
  { id: "stones", name: "Rocks and Ice", cover: 24 },
  { id: "props", name: "Props", cover: 4 },
];

const numbers = (test) => CATALOGUE.flatMap((entry, i) => (test(entry) ? [i + 1] : []));
/** All numbers, group by group: the order in which one leafs through them. */
export const ORDER = GROUPS.flatMap(({ id }) => numbers((entry) => entry.group === id));
export const PLAYABLE = numbers((entry) => entry.play);
export const FIGHTERS = numbers((entry) => entry.fight);

/** Every address of the gallery, for vite.config.js. */
export const ADDRESSES = [
  "assets",
  ...GROUPS.map(({ id }) => `assets/${id}`),
  ...ORDER.map((nr) => `assets/${nr}`),
  ...PLAYABLE.map((nr) => `play/${nr}`),
  ...FIGHTERS.flatMap((nr) => [`fight/${nr}`, ...FIGHTERS.map((other) => `fight/${nr}/vs/${other}`)]),
];
