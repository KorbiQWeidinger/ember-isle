// The same Meshy pieces feed every fire. Measure the bed of coals in world
// coordinates so lamps on a slope can share the same breeze as the chimneys.
const { sin, cos, PI } = Math;
const fraction = (n) => n - Math.floor(n);
const profiles = {
  bowl: { height: 1.15, radius: 0.39, tongues: 8, sparks: 7, smoke: 2 },
};

/** Rebuild the visible part from elapsed seconds. Return the lamp's relative intensity. */
export function fire(pieces, kind, x, y, z, strength, time) {
  if (strength < 0.03) return 0;
  const { height, radius, tongues, sparks, smoke } = profiles[kind];
  const seed = x * 2.67 + z * 5.13 + y;
  const wind = 0.17 + 0.06 * sin(time * 0.87) + 0.035 * sin(time * 1.93);
  const gust = 0.11 * sin(time * 6.7 + seed) + 0.06 * sin(time * 13.41 - seed);
  const size = height * strength;
  let light = 0;
  for (let i = 0; i < tongues; i++) {
    // Each flame grows in its own patch, then lifts away as it dwindles.
    const phase = seed + i * 2.4;
    const age = fraction(time * (0.82 + 0.43 * sin(phase)) + phase);
    const bloom = sin(PI * age);
    const r = radius * Math.sqrt((i + 0.25) / tongues) * (0.9 + 0.09 * cos(time * 3 + phase));
    const core = i < 2;
    const h = size * (core ? 0.55 + 0.46 * bloom : (0.38 + 0.42 * fraction(phase)) * bloom);
    const lift = core ? 0 : size * age ** 4 * 0.42;
    const flame = core ? "flame-tall" : i % 3 ? "flame-small" : "flame-curl";
    pieces.put(flame, x + r * cos(phase) + lift * wind, y + lift, z + r * sin(phase), h * (1 + gust), {
      turn: phase, roll: -wind * 0.6 + 0.1 * sin(phase + time * 4.6), wide: core ? 0.68 : 0.9, fixed: true,
    });
    light += h;
  }
  for (let i = 0; i < sparks; i++) {
    const phase = seed + 3.71 * i;
    const age = fraction(time * (0.62 + 0.18 * cos(phase)) + phase);
    const rise = size * (0.35 + age * (0.95 + 0.45 * sin(phase)));
    const drift = rise * (wind + 0.11 * sin(time * 5 + phase));
    pieces.put(i % 2 ? "ember-shard-a" : "ember-shard-b", x + radius * sin(phase) + drift, y + rise,
      z + radius * cos(phase), size * 0.044 * sin(PI * age), { fixed: true, turn: phase, lean: time * 4 + phase });
  }
  for (let i = 0; i < smoke; i++) {
    const age = fraction(time * (0.42 + i * 0.031) + seed + i / smoke);
    const rise = size * (0.75 + 1.12 * age);
    pieces.put("smoke", x + rise * wind + radius * 0.24 * sin(seed + time * 2 + i), y + rise, z,
      size * 0.13 * sin(PI * age), { fixed: true, turn: seed + age * 2, wide: 1 + age });
  }
  return light / (height * tongues * 0.47) * (1 + gust);
}
