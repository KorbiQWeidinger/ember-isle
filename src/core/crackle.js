// The loudest audible fire drives one loop. sound.loop smooths its gain in audio
// time, so moving between fires needs no second fade tied to the frame rate.
export function crackle(_dt, her, fires) {
  let volume = 0;
  for (const { x, z, fire, strength, reach = 7 } of fires) {
    // Existing fight bowls switch on at 0.3 and then burn at full volume.
    const level = strength ?? (fire > 0.3 ? 1 : 0);
    if (level <= 0) continue;
    const distance = Math.hypot(x - her.x, z - her.z);
    if (distance < reach) volume = Math.max(volume, 0.35 * level * (1 - distance / reach));
  }
  return volume;
}
