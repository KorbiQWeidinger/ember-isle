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
  { name: "Autumn Oak", kind: "piece", file: "oak_great", group: "trees", words: "tree forest orange leaves" },
  { name: "Golden Oak", kind: "piece", file: "oak_golden", group: "trees", words: "tree forest gold leaves" },
  { name: "Red Oak", kind: "piece", file: "oak_red", group: "trees", words: "tree forest leaves" },
  { name: "Fallen Log", kind: "piece", file: "log", group: "trees", words: "wood forest trunk hollow moss" },
  { name: "Spire Pine", kind: "piece", file: "pine_spire", group: "trees", words: "tree forest conifer fir" },
  { name: "Tall Pine", kind: "piece", file: "pine_tall", group: "trees", words: "tree forest conifer fir" },
  { name: "Old Cedar", kind: "piece", file: "pine_cedar", group: "trees", words: "tree forest conifer pine" },
  { name: "Forest Fir", kind: "piece", file: "pine_fir", group: "trees", words: "tree forest conifer pine" },
  { name: "Golden Fern", kind: "plant", file: "fern", group: "trees", words: "plant forest ground" },
  { name: "Mushrooms", kind: "plant", file: "mushrooms", group: "trees", words: "plant forest ground" },
  { name: "Tree Stump", kind: "piece", file: "stump", group: "trees", words: "wood forest" },
  { name: "Rock Heap", kind: "piece", file: "rock_heap", group: "stones", words: "stone boulder" },
  { name: "Mossy Boulder", kind: "piece", file: "rock_mossy", group: "stones", words: "stone rock" },
  { name: "Standing Stone", kind: "piece", file: "rock_standing", group: "stones", words: "rock boulder ring" },
  { name: "Ice Crown", kind: "piece", file: "ice_crown", group: "stones", words: "winter frost crystal" },
  { name: "Ice Spikes", kind: "piece", file: "ice_spike", group: "stones", words: "winter frost crystal" },
  { name: "Ice Block", kind: "piece", file: "ice_block", group: "stones", words: "winter frost" },
  { name: "Ice Wall", kind: "piece", file: "ice_wall", group: "stones", words: "winter frost cliff glacier" },
  { name: "Frozen Waterfall", kind: "piece", file: "ice_fall", group: "stones", words: "ice snow winter cliff" },
  { name: "Village Elder", kind: "elder", group: "characters", play: true, words: "character wizard magic staff old man npc" },
  { name: "Fox Staff", kind: "staff", group: "props", words: "elder magic wizard weapon wood ember glow" },
  { name: "Ferenc the Innkeeper", kind: "innkeeper", group: "characters", play: true, fight: true, words: "character friend man cook chef tavern inn hammer spoon ladle beer npc" },
  { name: "Ice Lectern", kind: "lectern", group: "props", words: "altar stand table pedestal winter frost crystal book story guide" },
  { name: "Story Book", kind: "book", group: "props", words: "guide pages chapters leather gold read" },
  { name: "Dry Grass", kind: "plant", file: "grass", group: "trees", words: "plant forest ground meadow" },
  { name: "Slam Shard", kind: "shard", file: "slam_spike", group: "stones", words: "ice spike golem attack" },
  { name: "Slam Needles", kind: "shard", file: "slam_needles", group: "stones", words: "ice spike golem attack" },
];

// One page each, at /assets/<id>. cover: the number of the model on the group's card.
export const GROUPS = [
  { id: "characters", name: "Characters", cover: 1 },
  { id: "enemies", name: "Enemies", cover: 3 },
  { id: "buildings", name: "Buildings", cover: 5 },
  { id: "trees", name: "Trees and Plants", cover: 10 },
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
