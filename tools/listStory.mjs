// Prints where every story document and photograph sits, per Level. Handy when rebalancing rooms.
import { LEVELS } from '../js/levelRegistry.js';
for (const L of LEVELS) {
  const out = [];
  for (const f of L.floors) for (const r of f.rooms) for (const i of r.interactables) {
    if (i.reveal || i.storyPhoto) out.push(`F${f.floorIndex + 1} ${r.id.replace(`l${L.id}_`, '')} (${r.atmosphereOnly ? 'side' : r.kind}): ${i.reveal || i.storyPhoto}`);
  }
  console.log(`Level ${L.id}\n  ${out.join('\n  ')}`);
}
