// The four things she carries: which of them take room on the graphics card, choosing one, and shooting with the bow.
import { createArrows } from "../items/arrows.js";
import { createReach } from "../items/reach.js";
import { createRing } from "../items/ring.js";

const BIG = ["bow", "hammer", "lantern"];

/** onHit(through, at): an arrow has landed. */
export function createThings({ stage, belt, models, fx, sound, place, onHit }) {
  const { stock, scene, camera, over } = stage;
  // Only what she holds takes room on the graphics card, and what she has found while she chooses
  const here = (id) => !BIG.includes(id) || stock.has(id);
  const ring = createRing({ belt, models, ready: here });
  over.scene = ring.scene;
  over.camera = ring.camera;
  const arrows = createArrows({ scene, model: models("items/arrow"), fx, sound, place, onHit });
  const reach = createReach({ scene, camera, belt, models, ready: here, fx, sound });
  let carried = "";
  const things = {
    here, ring, arrows,
    /** all: she looks at them. flies: against such an enemy the bow is always there, see reach.js */
    carry(all, flies = false) {
      const sets = BIG.filter((id) => (all ? belt.strength(id) : belt.hand === id || (id === "bow" && flies)));
      if (sets.join() !== carried) stock.carry(sets);
      carried = sets.join();
    },
    /** The player has the bow and arrows, and holds what the belt says. */
    give(player, input) {
      const takeUp = () => {
        player.hold(belt.hand, belt.strength(belt.hand));
        player.bow = belt.slots.includes("bow") && belt.strength("bow") > 0;
        input.aims = belt.hand === "bow";
      };
      belt.watch(takeUp);
      takeUp();
    },
    /** able(): she is herself and can move. */
    update(real, wishes, { player, foe, able }) {
      reach.update(real, { player, foe, strike: wishes.strike, able: able() && !ring.open });
      if (wishes.item !== null && able()) belt.take(wishes.item);
      // Nothing to strike with: she takes the sword and strikes with it
      if (wishes.strike && belt.hand === "lantern" && able() && !ring.open && belt.slots.includes("sword")) belt.take(belt.slots.indexOf("sword"));
      if (ring.open && !able()) ring.cancel();
      ring.update(real);
      ring.frame(camera);
    },
  };
  things.carry(false);
  return things;
}
