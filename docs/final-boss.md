# The final boss fight

The fight at `/fight/`. Dusk before an ice temple: a stone golem guards the gate, and behind it the rival waits on her throne.

1. **Golem.** He wakes when the heroine comes near. Every blow turns more of his crystals and glowing lines orange. Beaten, he kneels and his embers open the gate.
2. **Rival.** Ice shards, spikes and leaps with her staff. Beaten, she becomes the dragon.
3. **Dragon.** Breath, tail, wave and dive. Beaten, the dragon burns away, and morning comes into the hall.

Dodge, then strike: enemies take full damage only while they catch their breath. Every hit the heroine takes turns more
of her red signs and gems to ice; at six she freezes and the chapter starts again, but the
enemy keeps half of his wounds. The shield, raised just before a shard lands, throws it back. A burning bowl in the hall thaws her once. There are no bars
and no text: colour, sound and light tell everything.

| | Controller | Keyboard and mouse |
| --- | --- | --- |
| Jump, again in the air: change form | A | Space |
| Change form | Y | F |
| Strike | X, RB, RT | left button, J |
| Shield (heroine only) | LT, LB | right button, Shift, K |
| Take one of her four things | the cross | 1, 2, 3, 4 |
| Menu | Menu | Esc |

On a touch screen the left thumb runs; the right one looks, taps to strike, flicks up to jump and holds for the shield. A thumb that
rests on the heroine herself for 0.35 s, once she has more than one thing, slows time and lets her four things float around her: slide towards one and let go. A dim ember in the corner opens the menu.

## Items and menu

`src/items/belt.js` knows the four things, where they lie on the cross and how strong they are (kept in the browser), `ring.js` lets them
float around her, `show.js` shows a thing in 3D; one she has not found yet is a lump of ice. `src/menu/menu.js` is the menu: her own body
as it is in the fight, on a stone pedestal, and the four things on rune stones, all from Meshy (`public/boss/items/`). `tools/items/`
holds the scripts that split, level and reduce Meshy's originals: `parts.py`, `straight.py`, `reduce.py`, `pack.py`. Another thing needs an entry in
`ITEMS` with its models. `node tools/boss/menu.cjs <folder>` tries all of it and takes pictures.

What she holds decides what the buttons do (`player.hold`, from the belt). For now she has all four from the beginning (`START` in `belt.js`;
`/fight/?inspect&found` starts with the sword alone).

| | Strike | Shield button held | Good for |
| --- | --- | --- | --- |
| Sword | three blows | shield | close fights, throwing ice back |
| Bow | a quick shot, by itself at the enemy | draws; strike (on touch: lifting the thumb) shoots, fully drawn after 0.75 s | the dragon over the hall |
| Hammer | three slow blows; a little more goes through armour, less in an opening | nothing | enemies that are not open: the last blow staggers them (`foe.stagger`) |
| Lantern | takes the sword back and strikes | no slipping on ice; lights a bowl that has burnt out, each once | getting warm again |

While the dragon is out of reach (`foe.aloft`) and she holds something else, her bow floats beside her with embers (`src/items/reach.js`). A strike
takes it and shoots: that is how one finds it without a word. Once he is down, she has back what she held before.
`src/items/arrows.js` flies the arrows (`node tools/items/arrows.mjs` tries them without a picture). A burning bowl lights an arrow. The string
is part of the bow's mesh and follows the arrow's nock (`createString` in `cast.js`). Hand places and times: `heroine.items` in `clips.json`.
Pictures: only those of the thing in her hand are on the graphics card (`stock.carry`), all four while she chooses.

## Code

What the fight shares with the town and the start screen is in `src/core/`: `play.js` is one moment of the game, `main.js` hands it what only the fight has.
`src/boss/story.js` leads through the chapters; enemies (`golem.js`, `rival.js`, `dragon.js` on `foe.js`) and story are
generators in which each `yield` waits for the next frame. `place.js` builds the temple from
`public/boss/temple/layout.json`, `cast.js` loads the characters, `skin.js` turns only their crystals, glowing lines, gems and signs
to fire or ice; stone, scales, skin and hair stay. The rival fades to a second picture instead. Flames, ice and snow, also of the two
transformations, are 3D models drawn by `pieces.js`; nothing is laid over the characters.

`/fight/?at=golem`, `/fight/?at=rival` and `/fight/?at=dragon` start at a chapter.

## Check

`node tools/boss/play.cjs <scenario> <folder>` plays a scenario from `tools/boss/scenarios.cjs` by itself, frame by frame,
and saves pictures and a log.

Hits move the colours a step: `skin.js` turns a share of an enemy's ice to fire, the golem's all over his body (`even`). What has frozen on
the heroine grows small crystals (`skin.rime()`), drawn by `player.js`. Attacks on an area push ice up out of the floor (`zones` in `effects.js`);
before that only a few tips break through.

## Memory and loading

Unpacked, all pictures take about 1.2 GB on the graphics card, too much for a phone in one page. `src/boss/stock.js` keeps them packed,
unpacks one at a time and hands it over. Each belongs to a set: `court`, `hall`, `dragon`, or none, then it stays (`SETS` in `main.js`).
`story.js` asks for the sets of a chapter with `stock.want()` and waits with `there()` before they are seen. The most is needed while court and
hall are both in the picture, at the open gate and in the ending, so nothing else may be there then: the hall comes only once the golem is
beaten, the rival once he has gone, her frozen looks go 4 s after she has thawed. `tools/boss/play.cjs memory` plays it all and prints the numbers
(about 1,190 MiB at most on 2026-12-24, 1,036 at the start). `boss.stock.bytes` in the console of `/fight/?inspect` says how much is there. Of the songs only the current and the next one stay unpacked.
Nothing is made smaller for phones. If the browser takes the graphics card away, the page starts over once.

The page waits only for what one sees at the beginning (`stock.expect` in `main.js`): a chapter's own sets without the fox. The set `SOON` (what the cold does to her, ice,
embers, the arrow) comes as soon as somebody plays, then the pictures of all later chapters one after the other. How models and pictures are split: [town.md](town.md), Phones.

While it loads, the Dawnwing flies above the clouds: [start-screen.md](start-screen.md).

In the hall the camera may stand outside the walls. `cut` in `place.js` then leaves out the walls, columns and steps that are nearer to it
than she is, always whole pieces. So it looks down 40 degrees at most in a fight (`calm` measures it, `pillar` looks at the dragon's fall all around).

## Mouths, shield, asset lists

- `src/boss/mouth.js` moves `jaw`, `lipL` and `lipR` to the loudness and brightness of the spoken line (`sound.voiceOf`). The amounts are in clips.json. Teeth and tongue are the material `mouth`, which `skin.js` leaves alone.
- Behind the shield `actor.stance` blends the clips block, blockwalk and blockside; they are the whole body.
- `assets/boss-looks.json` says from which picture and which Meshy order the newer files come.
- `tools/boss/scenarios.cjs`: `mash`, `flicker` and `counted` measure how hard the fight is and what the camera loses (chapter through `AS="at=rival"`); `talk`, `jaws`, `gate` and `plain` are for looking.

## The dragon over the hall, for the bow

From 30 and from 65 percent of its wounds on the dragon takes to the air (`soar` in `src/boss/dragon.js`), but only while `player.bow` is true,
so nobody without a bow ever waits below it. It flies rounds, stops, its crystals flare for 1.7 s, then its breath draws a line of ice
over the floor. An arrow in the flare goes through and stops the breath; one from a fully drawn bow also goes
through head and chest at any other time, but only once in a flight.
Three bring it down for 5.2 s, the longest opening. After five breaths it comes down by itself, after one if she never
draws, and then rests longer (4.2 s). Arrows never kill it.

- `foe.aloft`: out of the sword's reach. (`foe.flying` is also true while it dives.)
- `foe.targets()`: `{ name, x, y, z, r }` for head, chest, wingL and wingR. `foe.shot(target, strong)`: true if it went through.
- Clips `fly`, `airhit` and `crash` come from dragon.glb; `recover` gets it up again.
- Checks: `soar` (every second flare is hit) and `soarlong` (no arrow at all) in `tools/boss/scenarios.cjs`.
