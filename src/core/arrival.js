// Coming back to a saved game: out of the same clouds in which the flight has ended (src/sky/), the camera falls with the Dawnwing for a
// moment, lets it fly on and sinks to where she stands. The world wakes on the way down. Rooms have no sky: there only the clouds open.
import { Vector3 } from "./babylon.js";
import { curve } from "./cinema.js";
import { createDawnwing } from "./dawnwing.js";
import { clamp, rad, smoothstep } from "./numbers.js";
import { FALL, TALL } from "../sky/dives.js";

const SET = "arrival"; // of pictures, see stock.js
const SIZE = 1.6; // of the bird, as in the opening
const [LEAVES, STANDS, GONE] = [0.7, 3.2, 5.6]; // s: the camera lets the bird go, stands behind her, and nobody sees the bird any more
/** The way of the bird: m ahead of where the camera will stand, and above it. */
const WAY = [[-2, -26, 74], [0, -8, 37], [0.7, -1.5, 25.5], [1.4, 10, 19], [2.2, 28, 19], [3.4, 60, 29], [4.6, 96, 45], [GONE, 128, 62]].map(([t, ahead, up]) => ({ t, at: [0, up, ahead] }));

/** high: how high above her it begins, 1 = 37 m. */
export async function loadArrival(stage, high = 1) {
  const model = await stage.load(`${import.meta.env.BASE_URL}sky/dawnwing.glb`, SET);
  await stage.stock.borrow(SET);
  const bird = createDawnwing(model.put());
  bird.root.scaling.setAll(SIZE);
  stage.light.shade(model.meshes);
  for (const mesh of model.meshes) mesh.alwaysSelectAsActiveMesh = true;
  const { camera } = stage;
  const way = curve(WAY);
  const [home, ahead, here, from, at, end] = Array.from({ length: 6 }, () => new Vector3());
  let time = null; // s since the clouds open
  let yaw = 0;

  const fly = (dt) => {
    way(time, here);
    here.set(home.x + here.z * Math.sin(yaw), home.y + here.y * high, home.z + here.z * Math.cos(yaw));
    bird.fall = bird.fold = 1 - smoothstep(time, 0.6, 1.5);
    bird.effort = smoothstep(time, 1, 1.6) * (1 - 0.5 * smoothstep(time, 3, 4));
    bird.go(here, dt, yaw);
    bird.update(dt);
  };
  /** As the flight sees the bird, see FALL. */
  const beside = ([x, y, z], into) => into.set(here.x + SIZE * (x * Math.cos(yaw) + z * Math.sin(yaw)), here.y + SIZE * y, here.z + SIZE * (z * Math.cos(yaw) - x * Math.sin(yaw)));

  const leave = () => {
    bird.root.dispose(false, true);
    model.container.dispose();
    stage.stock.giveBack(SET);
    stage.stock.forget(SET);
  };
  return {
    leave,
    /** How fast the world goes: she is not attacked while nobody sees her. */
    get pace() {
      return clamp(smoothstep(time ?? 0, 1.6, STANDS), 0.02, 1);
    },
    /** After the camera has found its own place. Returns false when it is over and everything of it is gone. */
    update(dt) {
      camera.getDirectionToRef(new Vector3(0, 0, camera.getScene().useRightHandedSystem ? -1 : 1), ahead);
      if (time === null) {
        home.copyFrom(camera.position);
        yaw = Math.atan2(ahead.x, ahead.z);
        for (time = -1.5; time < 0; time += 1 / 30) fly(1 / 30); // it is falling already
        time = 0;
      }
      time += dt;
      if (time > GONE) {
        leave();
        return false;
      }
      fly(dt);
      const k = smoothstep(time, LEAVES, STANDS);
      if (k >= 1) return true;
      const wide = camera.fov;
      const tall = camera.getEngine().getAspectRatio(camera) < 1 ? TALL : 1;
      camera.position.addToRef(ahead.scaleInPlace(8), end);
      Vector3.LerpToRef(beside(FALL.from, from), camera.position, k, camera.position);
      Vector3.LerpToRef(beside(FALL.at, at), end, k, at);
      camera.fov = rad(FALL.fov * tall) + (wide - rad(FALL.fov * tall)) * k;
      camera.setTarget(at);
      return true;
    },
  };
}
