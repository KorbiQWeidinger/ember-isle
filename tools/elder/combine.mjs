// Puts the clips of several Meshy files on one skeleton into one file, with new colours.
// node combine.mjs out.glb colours.jpg name=file.glb name=file.glb ...   (the first file gives the model)
import { readFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { dedup, prune } from "@gltf-transform/functions";

const [, , target, colours, ...clips] = process.argv;
const [[firstName, firstFile], ...rest] = clips.map((c) => c.split("="));
const io = new NodeIO();
const doc = await io.read(firstFile);
const root = doc.getRoot();
root.listAnimations()[0].setName(firstName);
const bones = new Map(root.listNodes().map((n) => [n.getName(), n]));

for (const [name, file] of rest) {
  const animation = doc.createAnimation(name);
  const copies = new Map();
  const copy = (accessor) => {
    if (!copies.has(accessor))
      copies.set(accessor, doc.createAccessor().setType(accessor.getType()).setArray(accessor.getArray().slice()).setBuffer(root.listBuffers()[0]));
    return copies.get(accessor);
  };
  for (const channel of (await io.read(file)).getRoot().listAnimations()[0].listChannels()) {
    const from = channel.getSampler();
    const bone = bones.get(channel.getTargetNode().getName());
    if (!bone) throw new Error(`${file} moves ${channel.getTargetNode().getName()}, which ${firstFile} does not have`);
    const sampler = doc.createAnimationSampler().setInput(copy(from.getInput())).setOutput(copy(from.getOutput())).setInterpolation(from.getInterpolation());
    animation.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(bone).setTargetPath(channel.getTargetPath()).setSampler(sampler));
  }
}
root.listMaterials()[0].getBaseColorTexture().setImage(new Uint8Array(readFileSync(colours))).setMimeType("image/jpeg");
await doc.transform(prune(), dedup());
await io.write(target, doc);
