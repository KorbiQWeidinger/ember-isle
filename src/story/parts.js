// The found models of the story guide: the altar that carries the book, and the book's boards and spine.
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

let loaded;

/** { altar, cover, spine }: meshes; their matrixWorld brings them to their size in metres. */
export function loadGuide() {
  loaded ??= new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .loadAsync("./props/guide.glb")
    .then(({ scene }) => {
      scene.updateMatrixWorld(true);
      const [altar, cover, spine] = ["altar_0", "tome_cover_0", "tome_spine_0"].map((n) => scene.getObjectByName(n));
      for (const { material } of [altar, cover, spine]) material.map.anisotropy = 8;
      return { altar, cover, spine };
    })
    .catch((err) => {
      loaded = null;
      throw err;
    });
  return loaded;
}
