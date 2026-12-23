# Concept art

`references/` holds the pictures that set the style. The pictures beside this file are concepts made from them.

| Asset | Pictures | State |
| --- | --- | --- |
| Ember belt pouch | `ember-belt-pouch-concept.png`, `ember-belt-pouch-concept-rear.png` | waiting for approval, no 3D yet |

## How a new asset is made

1. Generate one picture of the object with the pictures in `references/` as input. Korbi makes new pictures in
   Meshy's app with GPT Image 2.6 Sunburst; Claude writes the prompt and picks the references. The object stands alone on plain grey, in a three-quarter view.
2. If a side that matters is hidden, such as belt loops, make that view from the approved picture, not from the text alone.
3. Get both pictures approved. Only then let Meshy make the 3D model from them. Models are not built by hand or by
   script; those tools are for fitting and repairs.
4. Export the object as a GLB of its own: no character, skeleton or animation clips in it.
5. Fit it against the character and the clothes it goes with, without changing those files.

The two belt pouch pictures were made with ElevenLabs (gpt-image-2.5-sunburst), before this order was settled.

## Prompts

Ember belt pouch, front, with all five pictures in `references/`:

> One compact Ember clan belt pouch in the same stylized 3D fantasy game art as the supplied references. Warm brown worn
> leather, broad stitched seams, a muted rust flap, and one small amber diamond clasp. Use chunky, readable forms and
> softly worn edges. Show the entire pouch in a three-quarter view on a plain neutral gray background with soft even
> lighting. Single isolated object, no person, belt, stand, text, or other equipment.

Ember belt pouch, rear, with the front picture as the only input:

> Turnaround sheet reference for 3D modelling: show this exact same belt pouch from directly behind, straight-on rear view
> at the same scale and height.
>
> Change: only the camera, now looking at the flat back of the pouch. The back is one plain panel of the same warm brown
> worn leather with the same broad tan stitched seam around its edge. The rust leather of the flap wraps over the top edge
> and is sewn to the upper back with a straight tan-edged seam. Two sturdy vertical leather belt loops sit side by side on
> the upper half of the back, one left and one right, evenly spaced. Each loop is a wide, thick brown strap fixed to the
> back at its top and bottom end with one dull metal rivet each, bowed outward in the middle so there is a clear open gap
> where a belt slides through horizontally.
>
> Preserve: the pouch's outline, width, height, rounded bottom corners, leather colours, chunky forms, softly worn edges,
> rivet style, stitch style, the edges of the side tabs, the plain neutral gray background and the soft even lighting.
>
> Constraints: the front strap, the amber diamond clasp and the spiral emblem are on the front and must not be visible.
> Single isolated object, no belt, no person, no stand, no text, no second view.
