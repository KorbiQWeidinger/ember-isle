// The painted mountains around the world: a wide round wall that carries Meshy's picture, seen from inside.
import { CreateCylinder, Material, Mesh, Texture } from "./babylon.js";
import { rad } from "./numbers.js";
import { surface } from "./shade.js";

/** radius, height, bottom: m. turn: degrees. around: how often the picture goes round. fades: its upper edge is see-through. */
export function createBackdrop(scene, picture, { radius, height, bottom, turn = 0, around = 2, fades = false }) {
  const ring = CreateCylinder("mountains", { diameter: 2 * radius, height, tessellation: 64, cap: Mesh.NO_CAP }, scene);
  ring.position.y = bottom + height / 2;
  ring.rotation.y = rad(turn - 90);
  picture.uScale = around;
  picture.wrapV = Texture.CLAMP_ADDRESSMODE;
  ring.material = surface("mountains", scene, { picture, unlit: true, backFaceCulling: false, disableDepthWrite: true, fogEnabled: false });
  if (fades) {
    picture.hasAlpha = true;
    Object.assign(ring.material, { useAlphaFromAlbedoTexture: true, transparencyMode: Material.MATERIAL_ALPHABLEND });
  }
  ring.alwaysSelectAsActiveMesh = true;
  return ring;
}
