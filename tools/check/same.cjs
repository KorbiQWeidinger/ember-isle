// node tools/check/same.cjs with Playwright and its Chromium installed.
// CHECK_CHROME=1 selects local Chrome. CHECK_CHROME=software forces SwiftShader.
// Only shared equipment is exercised. Bow, hammer and ring belong to the fight.
// Chapter scenery, ambient loops and dialogue are outside the player comparison.
const { inspect } = require("./inspect.cjs");

// Runs in each real page. Remove the scenery's collisions and scripted actors,
// keeping the chapter's own input, player, effects, hands and camera updates.
async function exercise() {
  const g = window.town ?? window.boss;
  const { player, cast, input, cam, camera, place, story, fx, sound, belt } = g;
  const idle = () => {};
  const advance = story.update.bind(story);
  story.update = idle;
  for (const [key, value] of Object.entries({ watching: false, foe: null, solid: [] })) {
    Object.defineProperty(story, key, { value, configurable: true });
  }
  if (g.can) Object.assign(g.can, { sword: true, fox: true });
  if (g.wolves) {
    g.wolves.update = g.crowd.update = idle;
    g.wolves.nearest = () => null;
    place.houses.enter(null);
    place.houses.shut = true;
  }
  for (const foe of Object.values(g.foes ?? {})) foe.actor.root.visible = false;
  place.keepInside = idle;
  if (place.top) place.top = () => 0;
  // The camera captures floor at creation. Use level ground for both actors
  // throughout the route, including the target just to her right.
  const x = -5, z = 36;
  place.clearView = () => 1;
  place.bowls.length = 0;
  place.update = idle;
  player.reset();
  player.place(x, z, Math.PI);
  cam.show(null);
  cam.place(player, 0);
  belt.find("sword", 2);
  belt.take(belt.slots.indexOf("sword"));
  const result = {};
  let frame, record;
  function watch(obj, key, capture) {
    const run = obj[key];
    obj[key] = function (...args) {
      capture(...args);
      return run.apply(this, args);
    };
  }
  watch(sound, "play", (name) => record.sounds.push([frame, name]));
  watch(fx.pieces, "put", (name) => record.effects[name] = (record.effects[name] ?? 0) + 1);
  const update = player.update.bind(player);
  player.update = (dt, wishes, yaw, options) => update(dt, wishes, yaw, {
    ...options,
    onLand(blow) {
      record.hits.push([frame, blow.damage]);
      options.onLand(blow);
    },
  });
  const direction = player.pos.clone();
  const grips = [];
  cast.hero.actor.root.traverse(o => {
    if (o.isGroup && o.parent?.isBone) grips.push(o);
  });
  function move(name, frames, wish) {
    const start = player.pos.clone();
    record = result[name] = { hits: [], hands: [], animations: [], effects: {}, sounds: [], camera: [] };
    for (frame = 0; frame < frames; frame++) {
      let seed = 41 + frame;
      Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
      input.read = () => ({ x: 0, y: 0, turn: 0, tilt: 0, looking: false, item: null, ...wish?.(frame) });
      g.step(1 / 60);
      const held = grips.filter(group => group.visible && cast.hero.actor.root.visible).map(group => {
        const meshes = [];
        group.traverseVisible(o => { if (o.isMesh) meshes.push(o.geometry.attributes.position.count); });
        // Town lends her the exact lantern she hangs on the post. Only this
        // model may differ, and only while visible in her left hand.
        if (["hold lantern", "lift lantern"].includes(name) && /LeftHand$/.test(group.parent.name)
          && meshes.length && (g.wolves ? group.getObjectById(place.inHand?.id) : belt.hand === "lantern")) {
          return "left hand lantern";
        }
        return group.parent.name.replace("mixamorig", "") + " (" + meshes.join("+") + " vertices)";
      }).sort().join(", ");
      if (record.hands.at(-1)?.[1] !== held) record.hands.push([frame, held]);
      const actor = cast[player.form].actor;
      const clip = actor.move ?? Object.keys(actor.actions).filter(k => actor.actions[k].getEffectiveWeight() > 0 && actor.actions[k].isRunning()).sort().join("+");
      if (record.animations.at(-1)?.[1] !== clip) record.animations.push([frame, clip]);
      const offset = camera.position.clone().sub(player.pos);
      camera.getWorldDirection(direction);
      record.camera.push([offset.length(), offset.y, cam.yaw, Math.asin(direction.y)].map(v => +v.toFixed(5)));
    }
    record.travel = +start.distanceTo(player.pos).toFixed(5);
    record.form = player.form;
    record.blocking = player.blocking;
  }
  // Let the chapter's loading particles and initial camera transition finish.
  move("settle", 480);
  delete result.settle;
  move("stand", 90);
  move("walk", 45, () => ({ y: -0.5 }));
  move("run", 45, () => ({ y: -1 }));
  move("turn", 45, () => ({ turn: 0.02, looking: true }));
  move("jump", 90, f => ({ jump: f === 0 }));
  move("become fox", 90, f => ({ change: f === 0 }));
  move("become human", 90, f => ({ change: f === 0 }));
  move("block", 60, () => ({ shield: true }));
  move("release shield", 30);
  for (const [i, frames] of [18, 18, 75].entries()) {
    move("strike " + (i + 1), frames, f => ({ strike: f === 0 }));
  }
  move("take hit", 100, f => {
    if (f === 1) record.hits.push([f, player.hit({ from: { x: player.pos.x + 1, z: player.pos.z } }), player.cold]);
  });
  const target = { alive: true, pos: player.pos.clone(), high: 1.4, radius: 0.6, solid: () => [], inReach: () => false };
  target.pos.x += 3;
  target.pos.z -= 2;
  if (g.wolves) Object.defineProperty(g.wolves, "alive", { value: [target], configurable: true });
  else Object.defineProperty(story, "foe", { value: target, configurable: true });
  if (player.ground || place.floor?.(target.pos.x, target.pos.z)) throw Error("The camera test requires level ground");
  move("face an enemy", 90);
  // A stationary, unarmoured target in reach. Use the actual town strike
  // dispatcher, and the same contact surface in the fight.
  player.place(x, z, Math.PI);
  target.pos.set(x, 0, z - 1.4);
  target.open = true;
  target.solid = () => [{ x, z: z - 1.4, r: target.radius }];
  target.inReach = () => true;
  function hurt(damage) {
    record.hits.push([frame, "landed", damage]);
    return true;
  }
  target.hurt = hurt;
  if (g.wolves) {
    const [wolf] = g.wolves.come([[x, z - 1.4]]);
    wolf.hurt = hurt;
    g.wolves.nearest = () => target;
  }
  move("land a blow", 65, f => ({ strike: f === 0 }));
  if (g.wolves) {
    delete g.wolves.alive;
    g.wolves.nearest = () => null;
    g.wolves.clear();
    story.begin("feast");
    g.voice.say = idle;
    for (let i = 0; i < 180; i++) advance(1 / 60, { accept: true });
  } else {
    delete story.foe;
    belt.take(belt.slots.indexOf("lantern"));
    move("load lantern", 1);
    await g.stock.working;
    delete result["load lantern"];
  }
  player.reset();
  player.place(x, z, Math.PI);
  cam.show(null);
  cam.place(player, 0);
  move("prepare lantern", 480);
  delete result["prepare lantern"];
  move("hold lantern", 45);
  move("lift lantern", 45, () => ({ shield: true }));
  if (g.wolves) {
    const { HOOKS } = await import("/src/town/plan.js");
    const hook = HOOKS.find(h => h.empty);
    player.place(hook.x, hook.z, 0);
    for (let i = 0; i < 36; i++) advance(1 / 60, { accept: true });
  } else belt.take(belt.slots.indexOf("sword"));
  player.reset();
  player.place(x, z, Math.PI);
  cam.place(player, 0);
  move("put lantern away", 45);
  if (!result["land a blow"].hits.some(hit => hit[1] === "landed") ||
      result["take hit"].hits[0]?.[1] !== "hit" ||
      !result.block.blocking || result["become fox"].form !== "fox" ||
      [1, 2, 3].some(i => !result["strike " + i].hits.length)) {
    throw Error("The scenario did not exercise the required moves");
  }
  return result;
}

// Frost spots are picked during asynchronous model loading. Give every mesh
// its own repeatable sequence regardless of which chapter loads its props first.
const frostSeed = {
  name: "same-frost-seed",
  enforce: "pre",
  transform(code, id) {
    if (!id.endsWith("/skin.js") || !code.includes("const luck = Math.random()")) return;
    return code.replace("function add(mesh, picture) {", "function add(mesh, picture) { let seed = 41;")
      .replace("const luck = Math.random()", "const luck = ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)");
  },
};

async function run(chapter) {
  const { page, browser, server, errors } = await inspect({ chapter, plugins: [frostSeed], query: chapter === "town" ? "at=town" : "at=golem" });
  try {
    const report = await page.evaluate(exercise);
    if (errors.length) throw Error(errors.join("\n"));
    return report;
  } finally {
    await browser.close();
    await server.close();
  }
}

(async () => {
  const town = await run("town");
  const fight = await run("fight");
  let differences = 0;
  for (const [move, report] of Object.entries(town)) {
    function difference(message) {
      console.log(move + ": " + message);
      differences++;
    }
    const other = fight[move];
    for (const name of new Set([...Object.keys(report.effects), ...Object.keys(other.effects)])) {
      const a = report.effects[name] ?? 0, b = other.effects[name] ?? 0;
      if (a !== b) difference(`the town submits ${a} ${name} pieces across the move, the fight submits ${b}`);
    }
    const dimensions = ["distance (m)", "height (m)", "yaw (rad)", "pitch (rad)"];
    for (const [i, label] of dimensions.entries()) {
      const f = report.camera.findIndex((v, j) => v[i] !== other.camera[j][i]);
      if (f >= 0) difference(`camera ${label} at frame ${f} is ${report.camera[f][i]} in town and ${other.camera[f][i]} in the fight`);
    }
    for (const key of ["hits", "hands", "animations", "sounds"]) {
      const a = report[key], b = other[key];
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        if (JSON.stringify(a[i]) === JSON.stringify(b[i])) continue;
        const show = item => item ? (item.slice(1).join(" ") || "none") + " at frame " + item[0] : "none";
        difference(`${key} in town: ${show(a[i])}, in the fight: ${show(b[i])}`);
        break;
      }
    }
    for (const key of ["form", "blocking", "travel"]) {
      if (report[key] !== other[key]) difference(`${key} is ${report[key]} in town and ${other[key]} in the fight`);
    }
  }
  console.log(Object.keys(town).length, "moves checked,", differences, "differences");
  process.exit(differences ? 1 : 0);
})().catch(error => { console.error(error); process.exit(1); });
