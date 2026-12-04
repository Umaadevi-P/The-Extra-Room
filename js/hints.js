// Hints: the player has three in the whole game. On a Level each one is more specific than the last.
// Pure (no DOM, no three.js).
import { getStageRule, TELLS } from './data/clues.js';
import { describeRoom, floorIndexOf } from './tells.js';

/** The hint text for stage 1 (vague), 2 (narrower) or 3 (the room itself). */
export function hintFor(level, stage) {
  const real = level.extraRoomId;
  const floor = floorIndexOf(level, real) + 1;
  const label = describeRoom(level, real);
  const side = (/(north|south) side/.exec(label) || [])[1];
  const rule = getStageRule(level.id);
  if (stage <= 1) return `The room you want is on Floor ${floor}.`;
  if (stage === 2) return `On Floor ${floor} it is on the ${side} side of the corridor.`;
  return `It is the room at: ${label}. It shows ${rule.required.map((t) => TELLS[t].label.toLowerCase()).join(' and ')}.`;
}
