# Ember Isle art direction

**Use the [stone lantern](../tools/lantern/README.md) as the in-game benchmark.** Its flared roof reads across a clearing. A few chips interrupt its outline. Moss settles on ledges, the flame is cut into the stone and warm light catches the inner frame. That order matters. First read the object, then its material, then the mark of its maker.

![The ember crystal, carved fox, stone lantern, campfire and frost crystal at a common scale](references/props.jpg)

[Start an asset with the reusable prompt](prompt.md) · [Inspect the lantern model](../public/props/lantern.glb) · [Study its flame](../src/lantern.js)

## What each reference decides

The sheets in this folder are project concepts. The lantern in the game sets the standard for how to translate them into 3D. A draft model remains a work in progress until its appearance is accepted. Text and interfaces in concept images are illustrative.

| Reference | Use it to decide |
| --- | --- |
| [Props](references/props.jpg) | Relative scale, material contrast and the small area occupied by light. The lantern stands 1.7 m tall. |
| [Autumn clearing](references/autumn.jpg) | Warm daylight, open paths, framing trees and the distance between cottage and tower. |
| [Frost valley](references/frost.jpg) | Blue-grey atmospheric depth, snow on upper planes and silhouettes against pale ground. |
| [Terrain](references/terrain.jpg) | Rock fractures, irregular grass clumps, branch tiers and rope supports. Use scene views for spacing. |
| [Ruins](references/ruins.jpg) | Keystone geometry, chipped edges, vines and where carvings stop at broken faces. |
| [Scout](references/scout.jpg) | Proportions and the overlap of worn leather, woven cloth, scarf, hair and travel gear. |
| [Ember fox](references/ember-fox.jpg) | Face, proportions, coat direction, amber markings and the stretched leap. |
| [Frost wolf](references/frost-wolf.jpg) | Weight over the forelegs, a heavy jaw, dark overlapping plates and crystal growth. |

## One island in two climates

| Autumn | Frost |
| --- | --- |
| ![Autumn clearing](references/autumn.jpg) | ![Frost valley](references/frost.jpg) |
| Muted straw, olive and weathered timber. Reserve the hottest gold for windows, fire and the fox. | Slate shadows, chalky snow and blue ice. Reserve the brightest cyan for crystal edges and magical cores. |

A stone arch keeps its broad blocks and carved keystone in either climate. Change what collects on it. Let ivy hang from a joint in the clearing. In the valley, cap the same upper surface with snow and hang icicles below the lip.

**Use wear to explain construction.** Follow the length of a beam with its grain. Show rings at a cut end. Lighten a handled edge, darken a sheltered joint. Keep wide faces quiet enough for one carving to read. On a campfire, put lichen on the cool outer faces and soot around the coals. Check that the logs actually touch their supports from behind.

**Give light a source.** Keep a pale core inside amber edges. Let nearby metal and stone catch the light while the silhouette stays clear. Check the effect against daylight and with the glow disabled.

## Creature review

![Ember fox turnaround and motion poses](references/ember-fox.jpg)

The fox should look alert even with the fire switched off. Look for an angled brow above an inset eye, a long narrow muzzle, cream cheek planes, a deep chest tapering into the waist and dark slender ankles. Sweep the mane back in overlapping locks of different lengths. Follow the coat with the gold lines so they bend with the shoulder.

[The first playable fox](https://github.com/KorbiQWeidinger/ember-isle/pull/12) is a movement prototype. Its rigid joints, uniform spikes and raised markings are open art issues. For the next pass, test a continuous skinned body at full stride. Compare the face from the front and three-quarter views, then watch the shoulder blades, belly and hips through a complete step. A close silhouette score alone cannot settle those questions.

## What to show in a pull request

1. Show the concept beside a render from the same angle. Identify guessed dimensions or hidden surfaces. Record silhouette measurements where the views align.
2. Put the asset beside the lantern under the same game lighting at real scale. Include a phone-sized view from the normal camera. Check the back as well as the front.
3. For motion, embed a short loop. For creatures include foot contact, the fastest pose and recovery. For fire show the glow changing on nearby surfaces.
4. Link the rebuild instructions. Report triangles, materials, file size, validation, clean reimport, browser checks and visible issues. Keep review media outside `public/`.

When a direction changes, update the relevant reference and the decision it governs in the same PR. Keep the highest quality distinct sheet and leave alternate generations out of the game bundle.
