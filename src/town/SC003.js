// Sequence 003, "The First Morning": the first one that is played. The words are Korbi's and stay as they are; what happens with them is told in first.js.
// Places are metres in the measures of the bedroom, the room "loft" of plan.js. The fields are in docs/cinematics.md.

const [SPOKEN, THOUGHT] = ["SPOKEN_DIALOGUE", "INNER_THOUGHT"]; // see KINDS in src/core/voice.js

export const SC003 = {
  id: "SC003",

  lines: {
    SC003_ORUUN_001: { type: SPOKEN, who: "halvard", text: "Ylvi? Are you awake, little one?" },
    SC003_YLVI_001: { type: SPOKEN, who: "hero", text: "Mmm... I am now." },
    SC003_ORUUN_002: { type: SPOKEN, who: "halvard", text: "Good. Come down when you're ready. I could use another pair of hands." },
    SC003_THOUGHT_001: { type: THOUGHT, who: "hero", text: "Kyran promised he'd teach me how to parry today. Maybe I'll finally get a hit in." },
    SC003_THOUGHT_002: { type: THOUGHT, who: "hero", text: "Yvaeli says there's a waterfall somewhere beyond these hills. She still won't tell me where." },
    SC003_THOUGHT_003: { type: THOUGHT, who: "hero", text: "Grandpa says if I bring home one more stone, I'll have to start building my own house." },
    SC003_THOUGHT_004: { type: THOUGHT, who: "hero", text: "I really need to learn how to draw hands." },
    SC003_THOUGHT_005: { type: THOUGHT, who: "hero", text: "I wish I could remember this day." },
    SC003_THOUGHT_006: { type: THOUGHT, who: "hero", text: "One day, I'm going to see what's on the other side of those mountains." },
    SC003_THOUGHT_007: { type: THOUGHT, who: "hero", text: "Right. Let's see what Grandpa needs." },
    SC003_THOUGHT_008: { type: THOUGHT, who: "hero", text: "I should probably get dressed first." },
  },
  /** The conversation up and down the stairs. */
  call: ["SC003_ORUUN_001", "SC003_YLVI_001", "SC003_ORUUN_002"],
  dressed: "SC003_THOUGHT_007",
  undressed: "SC003_THOUGHT_008",

  /**
   * What she can look at. piece: of the room, see FURNITURE; without it there is nothing to look at. at: where its prompt lies. stand: where she stands for it,
   * if not anywhere around it. look: a closer look while she stands still, and how far the curtains make way for it.
   */
  sights: [
    { piece: "training-sword", at: [0.62, 0.62, -2.2], reach: 1.25, thought: "SC003_THOUGHT_001" },
    { piece: "map", at: [-2.4, 1.6, -0.75], reach: 1.5, thought: "SC003_THOUGHT_002" },
    { piece: "stones", at: [-0.2, 1.3, -2.35], reach: 1.35, thought: "SC003_THOUGHT_003" },
    { piece: "drawing", at: [-2.4, 1.5, -1.6], reach: 1.4, thought: "SC003_THOUGHT_004", look: { from: [-1.35, 1.6, -1.45], at: [-2.4, 1.5, -1.6] } },
    { piece: "portrait", at: [0.75, 0.9, -1.9], reach: 1.2, thought: "SC003_THOUGHT_005" },
    { piece: "view", at: [-1.25, 1.35, -2.45], stand: [-1.25, -1.75], reach: 0.95, thought: "SC003_THOUGHT_006", look: { from: [-0.98, 1.62, -0.62], at: [-1.3, 1.42, -2.65], parts: 0.8 } },
  ],
  /** Her clothes. on: the piece with them; off: the same without, once she wears them. Until Meshy's rack is there they lie in her chest. */
  clothes: { on: ["clothes-rack", "chest"], off: "rack-empty", at: [1.95, 0.75, 0.85], reach: 1.45, word: "Get dressed" },
  stairs: [-2.3, 1.25],

  tasks: { dress: "Get dressed and meet Grandpa downstairs.", go: "Meet Grandpa downstairs." },

  /** Where Oruun works, in the measures of the room downstairs: behind his table. */
  oruun: { at: [-1.7, 0.27], turn: 0, bowl: [-1.7, 0.85], hears: 3.6, smiles: 2.9 },
};
