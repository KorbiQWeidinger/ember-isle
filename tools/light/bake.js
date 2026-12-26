// The page behind room.cjs: three.js draws its room into the six sides of a cube, Babylon.js blurs them for every roughness and packs them.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { Constants } from "@babylonjs/core/Engines/constants.js";
import { Engine } from "@babylonjs/core/Engines/engine.js";
import { HDRFiltering } from "@babylonjs/core/Materials/Textures/Filtering/hdrFiltering.js";
import { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture.js";
import { EnvironmentTextureTools } from "@babylonjs/core/Misc/environmentTextureTools.js";
import { Scene } from "@babylonjs/core/scene.js";
import "@babylonjs/core/Materials/Textures/baseTexture.polynomial.js";

// +x, -x, +y, -y, +z, -z: where each side looks and what is up there, as a graphics card lays out a cube
const SIDES = [[[1, 0, 0], [0, -1, 0]], [[-1, 0, 0], [0, -1, 0]], [[0, 1, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, -1]], [[0, 0, 1], [0, -1, 0]], [[0, 0, -1], [0, -1, 0]]];

window.bake = async (size) => {
  const renderer = new THREE.WebGLRenderer();
  const target = new THREE.WebGLRenderTarget(size, size, { type: THREE.FloatType });
  const room = new RoomEnvironment();
  const eye = new THREE.PerspectiveCamera(-90, 1, 0.1, 100);
  const sides = SIDES.map(([to, up]) => {
    eye.up.set(...up);
    eye.lookAt(...to);
    renderer.setRenderTarget(target);
    renderer.render(room, eye);
    const pixels = new Float32Array(size * size * 4);
    renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
    return pixels;
  });
  const engine = new Engine(document.createElement("canvas"), false);
  const scene = new Scene(engine);
  const cube = new RawCubeTexture(scene, sides, size, Constants.TEXTUREFORMAT_RGBA, Constants.TEXTURETYPE_FLOAT, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
  cube.gammaSpace = false;
  await new HDRFiltering(engine, { quality: 1024 }).prefilter(cube);
  const packed = new Uint8Array(await EnvironmentTextureTools.CreateEnvTextureAsync(cube));
  let text = "";
  for (const byte of packed) text += String.fromCharCode(byte);
  return btoa(text);
};
