// /play/<nr>: control someone on the gray pane. /fight/<nr>/vs/<nr>: the same, with an opponent who fights back.
import * as THREE from "three";
import { img, key } from "../controls-screen.js";
import { createDuel } from "../duel.js";
import { createFollowCamera } from "../followCamera.js";
import { createLoading, placeCrystal } from "../loading.js";
import { createPlayer } from "../player.js";
import { createStudio } from "../studio.js";
import { filesOf, warmUp } from "./assets.js";
import { createBar } from "./bar.js";
import { CATALOGUE } from "./catalogue.js";
import { loadBody, loadOpponent } from "./fighters.js";

const START = { x: 0, z: 3.6, heading: Math.PI };
const OPPOSITE = { x: 0, z: -3.6, heading: 0 };
const ARRIVAL = 2.2; // s in which the camera comes down
const NEAREST = 2;
const FURTHEST = 14; // m, for the mouse wheel
const LIGHT = 13; // m around the player in which things throw a shadow
const TWO_FORMS = ["./elf.glb", "./fox.glb"];

const medal = (name) => img(`medal-${name}`, 'class="medal"');
const keys = (...names) => names.map((n) => key(n)).join("");
const LEGEND = {
  keyboard: { walk: keys("W", "A", "S", "D"), run: key("Shift"), look: img("mouse", 'class="mouse"'), jump: key("Space"), attack: key("J"), special: key("F") },
  pad: { walk: key("Left stick"), look: key("Right stick"), jump: key("A"), attack: key("X"), special: key("Y") },
  touch: { walk: medal("move"), look: medal("look"), jump: medal("jump"), attack: medal("strike"), special: medal("hold") },
};

export function createArena(renderer, controls, { onBack, onOther }) {
  const root = document.createElement("div");
  root.id = "arena";
  root.className = "stage";
  root.hidden = true;
  const bar = createBar(root, { back: { label: "Back", act: onBack }, next: { label: "Opponent", act: () => onOther() } });
  const other = root.querySelector(".next");
  const legend = document.createElement("ul");
  root.append(legend);
  document.body.append(root);

  const studio = createStudio();
  const { scene } = studio;
  scene.fog.near = 18;
  scene.fog.far = 60;
  const camera = new THREE.PerspectiveCamera(40, 1, 0.15, 200);
  let body = null;
  let foe = null;
  let arrival = 1;
  let visit = 0;
  let device = null;

  function leave() {
    visit++;
    root.querySelector(".loading")?.remove();
    body?.duel.reset();
    foe?.enemy.reset();
    if (body) scene.remove(body.group);
    if (foe) scene.remove(foe.group);
    body = foe = null;
  }

  /** Someone to control, and the opponent's number or 0. */
  async function open(nr, against = 0) {
    leave();
    const mine = visit;
    const entry = CATALOGUE[nr - 1];
    const rival = CATALOGUE[against - 1];
    root.hidden = false;
    other.hidden = !rival;
    bar.title.textContent = rival ? `${entry.name} against ${rival.name}` : entry.name;
    document.title = `${bar.title.textContent} · Ember Isle`;
    legend.replaceChildren();
    device = null;
    resize();
    const crystal = placeCrystal(root);
    const loading = createLoading(crystal);
    try {
      const mineToo = entry.kind === "hero" || entry.kind === "fox" ? TWO_FORMS : filesOf(nr);
      await loading.fetch([...new Set([...mineToo, ...(rival ? filesOf(against) : [])])]);
      const [me, them] = await Promise.all([loadBody(entry.kind), rival ? loadOpponent(rival.kind, entry.kind === "fox" ? "hero" : entry.kind, OPPOSITE) : null]);
      if (mine !== visit) return;
      loading.step(0.4);
      if (!me.duel) prepare(me);
      // Both of its forms have to be ready for the change.
      const hidden = [];
      me.group.traverse((o) => o.visible || (hidden.push(o), (o.visible = true)));
      scene.add(me.group);
      if (them) scene.add(them.group);
      await warmUp(renderer, scene, camera, scene);
      for (const o of hidden) o.visible = false;
      if (mine !== visit) {
        if (me !== body) scene.remove(me.group);
        if (them && them !== foe) scene.remove(them.group);
        return;
      }
      enter(me, them, entry.kind);
      loading.finish({ keep: true });
    } catch (err) {
      if (mine !== visit) return;
      console.error(`Could not open the arena for ${nr}`, err);
      crystal.style.setProperty("--fire", "0%");
    }
  }

  function prepare(me) {
    me.player = createPlayer(me.shifter, START);
    me.cam = createFollowCamera(camera, START);
    me.duel = createDuel({ player: me.player, shifter: me.shifter, cam: me.cam, controls, restartAt: () => START });
    me.onShake = me.duel.shake;
  }

  function enter(me, them, kind) {
    body = me;
    foe = them;
    const { shifter, player, cam, duel } = me;
    shifter.settle(kind);
    duel.reset();
    duel.enemy = foe?.enemy ?? null;
    if (foe) {
      foe.enemy.reset();
      foe.arena.onHit = (dx, dz) => duel.knockDown(dx, dz);
      foe.arena.onShake = duel.shake;
    }
    duel.place(START);
    player.pos.y = 0;
    // In a fight it looks past the player, over the golem's shoulder, or they would hide the opponent.
    cam.pitch = foe && kind === "golem" ? 0.36 : 0.16;
    if (foe) cam.yaw += camera.aspect < 1 ? 0.2 : 0.35;
    cam.dist = camera.aspect < 1 ? 3.6 : 4;
    arrival = 0;
  }

  function resize() {
    camera.aspect = innerWidth / innerHeight;
    camera.fov = camera.aspect < 1 ? 46 : 40; // as in the game
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  }
  renderer.domElement.addEventListener("wheel", (e) => {
    if (body) body.cam.dist = THREE.MathUtils.clamp(body.cam.dist * Math.exp(e.deltaY * 0.001), NEAREST, FURTHEST);
  }, { passive: true });

  addEventListener("keydown", (e) => {
    if (e.code === "KeyE" && !e.repeat && !root.hidden && !other.hidden) onOther();
  });

  function explain(input) {
    if (input.device === device) return;
    device = input.device;
    bar.device(device);
    const { names, jumps, slow } = body;
    const labels = { walk: "Walk", run: slow ? null : "Run", look: "Look", jump: jumps ? "Jump" : null, attack: names.attack, special: names.special };
    if (device !== "keyboard" && !slow) labels.walk = "Walk, further to run";
    legend.innerHTML = Object.entries(LEGEND[device])
      .filter(([what]) => labels[what])
      .map(([what, cap]) => `<li>${cap}<span>${labels[what]}</span></li>`)
      .join("");
  }

  return {
    open,
    resize,
    root,
    close() {
      if (root.hidden) return;
      leave();
      root.hidden = true;
    },
    update(realDt, now, input) {
      if (input.menu || input.back) return onBack();
      if (input.device === "pad" && input.tab > 0 && !other.hidden) return onOther();
      if (!body) return bar.device(input.device);
      explain(input);
      const { shifter, player, cam, duel } = body;
      const enemy = foe?.enemy;
      const dt = duel.tick(realDt, input);
      let attack = input.attack;
      if (input.transform && !player.airborne && !duel.fight.busy) {
        if (body.transforms) shifter.toggle();
        else if (body.special) body.special();
        else attack = "special";
      }
      cam.turn(input);
      player.walk(dt, input, cam.yaw, { lunge: duel.strike(dt, attack) });
      duel.slide(dt);
      enemy?.pushOut(player.pos, player.radius);
      player.jumpOrFall(dt, input.jump, !shifter.busy && !duel.fight.busy, 0);
      enemy?.update(dt, player.pos, player.pos.y, duel.vulnerable, !duel.down && arrival >= 1, { slam: body.slam, swinging: duel.fight.swinging });
      shifter.update(dt, player.pos, player.heading, player.speed, player.turnRate, 0);

      cam.frame(dt, shifter.form, enemy ? 1 : 0);
      arrival = Math.min(1, arrival + realDt / ARRIVAL);
      cam.follow(dt, player, {
        ground: 0,
        drift: !input.looking,
        far: 1 - THREE.MathUtils.smootherstep(arrival, 0, 1),
        clearView: (from, to) => enemy?.clearView(from, to) ?? 1,
      });
      duel.shakeCamera(camera, realDt, now);
      studio.light(player.pos.x, player.pos.z, LIGHT);
      renderer.render(scene, camera);
    },
  };
}
