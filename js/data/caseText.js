// Words for the case thread: what each level is about, and one-line tips that appear in Level 1 the first time a
// step matters. Kept apart from caseFile.js so the writing can change without touching the logic.

import { LEVEL_BEATS } from './story.js';

/** One short paragraph per Level, shown on the briefing card. No room is ever named here. Written in data/story.js. */
export const PREMISES = Object.freeze(Object.fromEntries(Object.entries(LEVEL_BEATS).map(([n, b]) => [n, b.premise])));

/** Tips for Level 1 only, keyed by step id. Each is shown once, when its step becomes the current one. */
export const TIPS = Object.freeze({
  plan: 'Press Tab for the blueprint. Hatched areas are space the plan leaves out: that is where to look.',
  rooms: 'Walk the rooms. In the blueprint, V shows the real floor from above, to compare with the plan.',
  clues: 'Look at an object and press E to examine it. Clues are pinned in your notebook (N).',
  tells: 'In a room that is not on the plan, check the clock, knock on the panel, examine the keepsake. Notebook Case page keeps score.',
  puzzle: 'A puzzle holds the stairs shut. Clues elsewhere say how to solve it.',
  extra: 'Press E on the plaque in the room you think is real, twice. A wrong claim is a strike.',
  key: 'The key sits in the room that does not belong. Examine what is mounted there.',
  exit: 'The exit is unlocked. Follow the corridor to its far end.',
});

export const TOOLS = Object.freeze([
  ['Tab', 'Blueprint: the plan, floor by floor. Inside it, V shows the real floor from above'],
  ['E', 'Examine an object. Clues are kept for you'],
  ['R', 'Survey the room you are in, to see if it holds still'],
  ['H', 'Ask for a hint. You have three in the whole game'],
  ['N', 'Notebook: clues, people and the Case page, and you can draw on it'],
  ['B', 'This briefing again'],
]);
