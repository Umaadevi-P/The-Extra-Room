// Pure rules used by game.js for the five-Level flow (no Three.js, no DOM, runs in Node).
import { completeObjective, extraRoomObjectiveId, exitUnlockedId } from './progressionManager.js';
import { restoreExitLocks } from './saveSystem.js';

/** Objective ids that must be complete before a Level's exit may be walked through (Req 6.5, 6.6). */
export function requiredObjectivesFor(levelDef) {
  const ids = (levelDef.puzzles || []).filter((p) => p.requiredForExit !== false).map((p) => p.id);
  ids.push(extraRoomObjectiveId(levelDef.id));
  return ids;
}

/**
 * Make a loaded ProgressionState consistent with its Key count: exits of exactly Levels 1..k are
 * unlocked (Req 17.7). Collecting a Key already implies its Extra_Room objective.
 */
export function applyRestoredExitLocks(s) {
  let out = s;
  restoreExitLocks(s).forEach((unlocked, i) => {
    if (!unlocked) return;
    out = completeObjective(completeObjective(out, extraRoomObjectiveId(i + 1)), exitUnlockedId(i + 1));
  });
  return out;
}
