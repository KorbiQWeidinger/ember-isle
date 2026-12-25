/** GLSL: true for a share of the pixels in a fine, even pattern, so that something can fade without being see-through. gone: 0 to 1. */
export const FADES = "(gone > 0.0 && gone > fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))))";
