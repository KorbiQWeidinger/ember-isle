// The sky above each part of the world: where the bird flies while a page loads, and through what it comes down.
// New places get a line here: forest, coast, desert, ruins or night need nothing but their own colours and, if they have one, their own picture.
const DAWN = {
  sun: 0xffc27a, power: 3.6, above: 0xc9c4f4, below: 0xffc9a4, sky: 2.2, // the light on the bird
  glow: 0xffc266, gleam: 0.5, // around the sun, and how strongly
  tint: 0xffffff, mist: 0xf4c9a8, haze: 0.12, // over the painted sunrise; the haze at the horizon and how thick it is
  cloud: { bright: 0xffe9cf, dark: 0xa596cc }, // the clouds are as painted; elsewhere tinted, and grey: 0 to 1, how much of their own colour is gone
  white: "#fdebd8", // inside the cloud
};
export const REGIONS = {
  dawn: DAWN,
  valley: { ...DAWN, sun: 0xffd3a0, tint: 0xfff4ec, mist: 0xe9c6cf, cloud: { bright: 0xfff4e6, dark: 0xa29ad2, tint: 0xfff2f6, grey: 0.25 } },
  dusk: {
    ...DAWN, sun: 0xffa27c, power: 2.6, above: 0x8f8ae0, below: 0xb08ac0, sky: 1.6, glow: 0xff8c5c, gleam: 0.8, tint: 0xc8b8ea, mist: 0x9a8cd0,
    cloud: { bright: 0xe3c9e4, dark: 0x6a62b4, tint: 0xb79ad8, grey: 0.3 }, white: "#cdbfe6",
  },
  grey: {
    ...DAWN, sun: 0xf2ecea, power: 2.2, above: 0xc6d2e6, below: 0xb8b4c0, sky: 2, glow: 0xffe9d0, gleam: 0.5, tint: 0xdfe4ee, mist: 0xc2cad8,
    cloud: { bright: 0xf2f3f6, dark: 0x99a4bd, tint: 0xe4e9f4, grey: 0.9 }, white: "#e9ecf1",
  },
  peaks: {
    ...DAWN, sun: 0xffab8a, power: 2.6, above: 0x9aa4f0, below: 0xa8a0d8, sky: 1.7, glow: 0xff9a78, gleam: 0.75, tint: 0xe4dcff, mist: 0x9aa4e2,
    cloud: { bright: 0xe9e4fb, dark: 0x747cc8, tint: 0xc9c6fb, grey: 0.6 }, white: "#d9dcf6",
  },
};

/** Where somebody comes back to: the page, and the chapter it is kept at. */
export function regionOf(page, chapter) {
  if (page === "fight") return "peaks";
  if (page !== "town") return "dawn";
  return { feast: "dusk", attack: "dusk", doors: "dusk", ember: "dusk", kol: "dusk", morning: "grey", dawn: "dawn" }[chapter] ?? "valley";
}
