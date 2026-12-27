// Adds a few lines of GLSL to one of Babylon's own materials, which keeps its light, shadows, haze and bones.
import { MaterialPluginBase, PBRMaterial, SerializationHelper } from "./babylon.js";

const SIZE = { float: 1, vec2: 2, vec3: 3, vec4: 4, mat4: 16 };

/** Each point at which a shader can be changed, by the name the game uses. */
const PLACES = {
  vertex: { pars: "CUSTOM_VERTEX_DEFINITIONS", position: "CUSTOM_VERTEX_UPDATE_POSITION", normal: "CUSTOM_VERTEX_UPDATE_NORMAL", world: "CUSTOM_VERTEX_UPDATE_WORLDPOS", end: "CUSTOM_VERTEX_MAIN_END" },
  fragment: {
    pars: "CUSTOM_FRAGMENT_DEFINITIONS", begin: "CUSTOM_FRAGMENT_MAIN_BEGIN",
    albedo: "CUSTOM_FRAGMENT_UPDATE_ALBEDO", // may change surfaceAlbedo; with a picture, albedoTexture and vAlbedoUV are there
    alpha: "CUSTOM_FRAGMENT_UPDATE_ALPHA", // the same, and alpha
    facing: "CUSTOM_FRAGMENT_BEFORE_LIGHTS", // the same, a little later: normalW and viewDirectionW are there too
    rough: "CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS", // may change metallicRoughness.g; sees only what pars declares
    light: "CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION", // may change finalEmissive
  },
};

class Shade extends MaterialPluginBase {
  constructor(material, name, { uniforms = {}, pictures = {}, attributes = [], defines = {}, vertex = {}, fragment = {} }) {
    super(material, name, 200, Object.fromEntries(Object.keys(defines).map((key) => [key, false])), false, false, true);
    Object.assign(this, { uniforms, pictures, attributes, flags: defines, code: { vertex, fragment } });
    this.registerForExtraEvents = true; // to hand over its numbers in every picture
    this._pluginManager._addPlugin(this); // not before it knows its own lines
    this._enable(true);
  }
  getClassName() {
    return `Shade ${this.name}`; // Babylon keeps one shader for each class and set of defines
  }
  prepareDefines(defines) {
    Object.assign(defines, this.flags);
  }
  getAttributes(list) {
    list.push(...this.attributes);
  }
  getSamplers(list) {
    list.push(...Object.keys(this.pictures));
  }
  /** In Chrome on a Mac Babylon.js sends numbers one by one instead of in a block, and then the shaders have to name them themselves. */
  getUniforms() {
    const all = Object.entries(this.uniforms);
    const plain = all.map(([name, { type, count }]) => `uniform ${type} ${name}${count ? `[${count}]` : ""};`).join("\n");
    return { ubo: all.map(([name, { type, count }]) => ({ name, size: SIZE[type], type, arraySize: count ?? 0 })), vertex: plain, fragment: plain };
  }
  hardBindForSubMesh(buffer) {
    for (const [name, { type, value, count }] of Object.entries(this.uniforms)) {
      if (count) buffer.updateFloatArray(name, value);
      else if (type === "float") buffer.updateFloat(name, value);
      else if (type === "vec2") buffer.updateFloat2(name, value.x, value.y);
      else if (type === "vec3") buffer.updateFloat3(name, value.x ?? value.r, value.y ?? value.g, value.z ?? value.b);
      else if (type === "mat4") value && buffer.updateMatrix(name, value);
      else buffer.updateFloat4(name, value.x, value.y, value.z, value.w);
    }
  }
  bindForSubMesh(buffer, scene, engine, part) {
    for (const [name, { value, depth }] of Object.entries(this.pictures)) {
      if (depth && value) part.effect.setDepthStencilTexture(name, value); // to be compared with, not looked at
      else if (value) buffer.setTexture(name, value);
    }
  }
  getCustomCode(kind) {
    return Object.fromEntries(Object.entries(this.code[kind] ?? {}).map(([place, glsl]) => [PLACES[kind][place] ?? place, glsl]));
  }
}

/** A number the shader reads anew in every picture. type: float, vec2, vec3, vec4 or mat4. */
export const uniform = (value, type = typeof value === "number" ? "float" : "vec3", count = 0) => ({ value, type, count });

/**
 * how: { uniforms: { name: uniform() }, pictures: { name: { value: texture } }, attributes: names, defines: { NAME: true },
 *        vertex: { pars, position, normal, world, end }, fragment: { pars, begin, albedo, alpha, facing, rough, light } }
 * Instead of a name, a place may be "!" and a pattern: what it finds in Babylon's own lines is replaced.
 * Materials that get the same name have to get the same lines.
 */
export function shade(material, name, how) {
  new Shade(material, name, how);
  return material;
}

/** How every material takes the light: from up to eight lamps. That a dent of the normal map cannot mirror what lies below it is left out, nobody sees it. */
export const lit = (material) => Object.assign(material, { maxSimultaneousLights: 8, useHorizonOcclusion: false });

/** A plain material for a surface that carries Meshy's pictures. more: what else is special about it. */
export function surface(name, scene, { picture = null, normal = null, rough = 1, ...more } = {}) {
  const material = Object.assign(lit(new PBRMaterial(name, scene)), { albedoTexture: picture, bumpTexture: normal, metallic: 0, roughness: rough }, more);
  material.invertNormalMapX = material.invertNormalMapY = false; // the pictures are turned over, see stage.surface
  return material;
}

/** One more material like this one, with the same pictures but without what shade() has added. */
export function twin(material, name) {
  const copy = lit(SerializationHelper.Instanciate(() => new PBRMaterial(name, material.getScene()), material));
  copy.name = copy.id = name;
  for (const key of ["albedoColor", "emissiveColor"]) copy[key] = material[key].clone();
  return copy;
}
