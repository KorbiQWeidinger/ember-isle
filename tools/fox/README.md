# Ember fox

Rebuild from the repository root with Blender 5.3.1. On macOS, substitute
`/Applications/Blender.app/Contents/MacOS/Blender` for `blender` if needed.

```sh
blender -b --python-exit-code 1 -P tools/fox/build/02_fox.py
```

This overwrites `public/fox.glb`. Append `-- review` to also write the master
`/tmp/fox/fox.blend` and front, side, back and three-quarter PNGs to
`/tmp/fox/`. All geometry and pigments are scripted. The seeded brush texture
uses Blender's bundled NumPy. The rebuild needs no source images or downloads.

## Working on the model

The [brief](asset-brief.md) records the measurements taken from the turnaround.
Edit the elliptical sections in `sweep` calls to adjust masses. Tufts are tapered
sweeps. The amber linework projects onto the surface of each moving part.
Preserve the active vertex colors on export. Three.js multiplies them by the
512 × 512 brush texture, whose UVs follow the coat.

The GLB faces +Z, with +Y up, in metres. The 24 named meshes double as rigid
joint pivots. [character.js](../../src/character.js) poses them at runtime.
The GLB opens in a standing pose with no embedded animation clips. Keep the
pivot names and neutral rotations when remodeling. Check the overlapping
fur around shoulders, hips and tail while sprinting.

## Review

| Reference and model | Silhouette IoU | Largest width difference as a fraction of height |
| --- | ---: | ---: |
| [Side](review/side.jpg) | 0.862 | 0.039 |
| [Front](review/front.jpg) | 0.877 | 0.039 |
| [Back](review/back.jpg) | 0.877 | 0.047 |

The Blender skill's `compose_review.py --measure` compared manually traced
mattes of the illustrated poses with transparent Cycles renders at matched
silhouette height. The outline includes the coat and pendant and excludes
the flame effects. The concept poses have different paw offsets and scales.
The model uses a symmetric stance. The side view shows the largest mismatch
around the tail and legs, and the rear shoulders are broader in the model.
All three pass the 0.85 and 0.05 blockout thresholds. None reaches the
stricter 0.90 and 0.03 form thresholds.

Blender validation with UVs required and a 35,000 triangle budget returned
zero failures and zero warnings. Clean GLB reimport found 28,272 triangles,
one material, an embedded brush image and bounds of 0.694 × 2.203 × 1.417 m
(width × length × height), with paws at ground level. The asset uses one LOD.
A second build produced a byte-identical GLB.
