// What Ferenc says, recorded with ElevenLabs: public/voices/ferenc/<id>.mp3. gesture: the clip he plays with it.
export const LINES = [
  { id: "greeting", name: "“There she is!”", gesture: "talkright" },
  { id: "frost", name: "“You're dripping”", gesture: "talkhands" },
  { id: "soup", name: "“Careful, it's hot”", gesture: "talkright" },
  { id: "turnip", name: "“Confidence, mostly”", gesture: "shrug" },
  { id: "fox", name: "“No foxes!”", gesture: "talkhands" },
  { id: "golem", name: "“You beat the golem?”", gesture: "talkhands" },
  { id: "goodbye", name: "“Come back alive”", gesture: "wave" },
  { id: "joke", name: "“The troll and the ladder”", gesture: "talklong" },
  { id: "ending", name: "“Why is everybody wet?”", gesture: "talklong" },
];

export const lineFile = (id) => `./voices/ferenc/${id}.mp3`;
