// The page behind pieces.cjs: shows models one by one, in the light of the game, and lays the pictures out in rows.
import "@babylonjs/loaders/glTF/2.0/Extensions/EXT_texture_webp.js"; // in the game src/boss/stock.js reads the pictures
import { Color3, Color4, CubeTexture, DirectionalLight, Engine, ImageProcessingConfiguration, Scene, TargetCamera, Vector3 } from "/src/core/babylon.js";
import { loadModel } from "/src/core/models.js";
import { rad } from "/src/core/numbers.js";
import { meshesOf } from "/src/core/space.js";

function createViewer(size) {
  const engine = new Engine(document.createElement("canvas"), true, { preserveDrawingBuffer: true });
  engine.setSize(size, size);
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  scene.clearColor = Color4.FromHexString("#33333dff");
  scene.environmentTexture = CubeTexture.CreateFromPrefilteredData("/light/room.env", scene);
  scene.environmentIntensity = 0.5;
  Object.assign(scene.imageProcessingConfiguration, { toneMappingEnabled: true, toneMappingType: ImageProcessingConfiguration.TONEMAPPING_KHR_PBR_NEUTRAL });
  const sun = new DirectionalLight("sun", Vector3.Down(), scene);
  sun.diffuse = Color3.FromHexString("#ffe2bf").toLinearSpace();
  sun.intensity = 2.6;
  const camera = new TargetCamera("eye", Vector3.Zero(), scene);
  Object.assign(camera, { minZ: 0.01, maxZ: 1000 });
  const sheet = document.createElement("canvas").getContext("2d");

  return {
    async load(url) {
      const container = await loadModel(url, scene);
      container.addAllToScene();
      return container;
    },
    /** How many pictures lie beside and below each other. */
    lay: (columns, rows) => Object.assign(sheet.canvas, { width: columns * size, height: rows * size }),
    /** Where these meshes are, and how big they are together. */
    size(meshes) {
      const boxes = meshes.map((mesh) => {
        mesh.computeWorldMatrix(true);
        mesh.refreshBoundingInfo({ applySkeleton: true });
        return mesh.getBoundingInfo().boundingBox;
      });
      const min = boxes.map((box) => box.minimumWorld).reduce((x, y) => Vector3.Minimize(x, y));
      const max = boxes.map((box) => box.maximumWorld).reduce((x, y) => Vector3.Maximize(x, y));
      return { middle: Vector3.Center(min, max), long: Vector3.Distance(min, max) };
    },
    /** One picture of these meshes and nothing else. from: where one looks from, 1 long. view: rad. far: in lengths of the thing. */
    async take(meshes, { middle, long }, column, row, { from, view, far }) {
      for (const mesh of scene.meshes) mesh.setEnabled(meshes.includes(mesh) || !mesh.getTotalVertices());
      camera.fov = view;
      camera.position = middle.add(from.scale(long * far));
      camera.setTarget(middle);
      await scene.whenReadyAsync();
      scene.render();
      sheet.drawImage(engine.getRenderingCanvas(), column * size, row * size);
    },
    light: (x, y, z) => sun.direction.set(-x, -y, -z).normalize(),
    picture: () => sheet.canvas.toDataURL("image/jpeg", 0.9),
  };
}

/** Every piece of these files, every level of detail, six in a row. */
export async function pieces(urls, { back, far }) {
  const viewer = createViewer(320);
  const side = back ? -1 : 1;
  viewer.light(4 * side, 6, 5 * side);
  const list = [];
  for (const url of urls) list.push(...meshesOf((await viewer.load(url)).rootNodes[0]).sort((a, b) => a.name.localeCompare(b.name)));
  viewer.lay(6, Math.ceil(list.length / 6));
  for (const [i, mesh] of list.entries()) {
    await viewer.take([mesh], viewer.size([mesh]), i % 6, Math.floor(i / 6), { from: new Vector3(0.45, 0.35, side).normalize(), view: rad(30), far: far ? 6 : 2 });
  }
  return { said: list.map((mesh) => `${mesh.name} ${mesh.getTotalIndices() / 3}`).join(" | "), picture: viewer.picture() };
}

/** Everybody in every movement, one row for each. Movements named who|move belong to the skeleton called who; with other names all of them belong to everything. */
export async function moves(url, { moments, size, turn }) {
  const viewer = createViewer(size);
  viewer.light(4, 6, 5);
  const { rootNodes: [root], animationGroups } = await viewer.load(url);
  const rows = Map.groupBy(animationGroups, ({ name }) => (name.includes("|") ? name.split("|")[0] : ""));
  viewer.lay(Math.max(...[...rows.values()].map((clips) => clips.length)) * moments.length, rows.size);
  const from = new Vector3(Math.sin(rad(turn)), 0.12, Math.cos(rad(turn)));
  const said = [];
  for (const [row, [who, clips]] of [...rows].entries()) {
    const own = root.getDescendants(false).find(({ name }) => who && name === who);
    const mine = meshesOf(root).filter((mesh) => !own || mesh.isDescendantOf(own) || mesh.skeleton?.bones[0].getTransformNode().isDescendantOf(own));
    const all = viewer.size(mine);
    for (const [i, clip] of clips.entries()) {
      for (const [j, moment] of moments.entries()) {
        for (const other of animationGroups) other.stop();
        clip.start(false).pause();
        clip.goToFrame(clip.from + (clip.to - clip.from) * moment, true);
        await viewer.take(mine, all, i * moments.length + j, row, { from, view: rad(28), far: 2.1 });
      }
    }
    said.push(`${who}: ${clips.map((clip) => `${clip.name.split("|").pop()} ${clip.getLength().toFixed(1)}`).join(", ")}`);
  }
  return { said: said.join("\n"), picture: viewer.picture() };
}
