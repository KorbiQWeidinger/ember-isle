// Lets Babylon.js read our models: which parts of the format they use, and how they are packed.
import "@babylonjs/loaders/glTF/2.0/glTFLoader.js";
import "@babylonjs/loaders/glTF/2.0/Extensions/EXT_meshopt_compression.js";
import "@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_specular.js";
import "@babylonjs/loaders/glTF/2.0/Extensions/KHR_mesh_quantization.js";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader.js";
import { MeshoptCompression } from "@babylonjs/core/Meshes/Compression/meshoptCompression.js";
import { MeshoptDecoder } from "meshoptimizer/decoder";
import { fetchFile } from "./files.js";

// Babylon would fetch this from its own server
MeshoptCompression._Default = {
  async decodeGltfBufferAsync(source, count, stride, mode, filter) {
    await MeshoptDecoder.ready;
    const target = new Uint8Array(count * stride);
    MeshoptDecoder.decodeGltfBuffer(target, count, stride, source, mode, filter);
    return target;
  },
};

/** Everything in a model, not yet in the world. None of its movements runs. */
export const loadModel = async (url, scene) => LoadAssetContainerAsync(new Uint8Array(await (await fetchFile(url)).arrayBuffer()), scene, { pluginExtension: ".glb", pluginOptions: { gltf: { animationStartMode: 0 } } });
