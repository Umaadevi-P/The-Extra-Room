// Home-screen logic with no DOM: which menu items exist, what the chapter list shows, and the "continue" summary.
// Kept pure so Node can test every state (no save, early save, finished game).
import { LEVELS } from '../levelRegistry.js';
import { keyCount } from '../saveSystem.js';
import { MAX_LEVEL } from '../progressionManager.js';

/**
 * Menu items in display order.
 * @param {{ hasSave:boolean, currentLevel?:number, hasPrologue?:boolean }} o
 * @returns {{ id:string, label:string }[]}
 */
export function menuItems({ hasSave = false, currentLevel = 1, hasPrologue = false } = {}) {
  const items = [];
  if (hasSave) items.push({ id: 'continue', label: 'Continue' });
  items.push({ id: 'new', label: hasSave ? 'New game' : 'Begin' });
  // Chapters only matter once there is an earlier level to go back to.
  if (hasSave && currentLevel > 1) items.push({ id: 'chapters', label: 'Chapters' });
  items.push({ id: 'settings', label: 'Settings' });
  if (hasPrologue) items.push({ id: 'prologue', label: 'Watch the prologue' });
  items.push({ id: 'credits', label: 'Credits' });
  return items;
}

/** "Level 3 · The Archive · 2 of 5 keys" for the line under Continue. */
export function continueSummary(state) {
  if (!state) return '';
  const level = LEVELS.find((l) => l.id === state.currentLevel);
  const name = level && level.name ? ` · ${level.name}` : '';
  return `Level ${state.currentLevel}${name} · ${keyCount(state)} of ${MAX_LEVEL} keys`;
}

/**
 * The five chapters for the chapter screen.
 * status: 'done' (completed), 'current' (where the save is), 'revisit' (reached before, not currently there), 'locked'.
 * Only reached chapters can be opened. With no save, only Level 1 is open.
 */
export function chapterList(state) {
  const reached = state ? state.currentLevel : 1;
  const done = state ? state.completedLevels : new Set();
  return LEVELS.map((l) => {
    let status = 'locked';
    if (done.has(l.id)) status = 'done';
    else if (l.id === reached) status = 'current';
    else if (l.id < reached) status = 'revisit';
    return { n: l.id, name: l.name || `Level ${l.id}`, status, open: l.id <= reached, hasKey: !!(state && state.collectedKeys && state.collectedKeys[l.id - 1]) };
  });
}

/** Wrap a focus index inside a list of `count` entries (arrow-key navigation). */
export function stepFocus(index, delta, count) {
  if (count <= 0) return 0;
  return (((index + delta) % count) + count) % count;
}
