// Which rooms of each Level are candidates for "the room that does not belong".
// The real room is the Level's own extra room. Every id listed here becomes a decoy: it is left off the plan,
// gets the same kinds of things to check as the real room, and shows only part of the real room's tells.
// Chosen so that candidates spread over the floors, and so that no clue, puzzle input or key lives in a decoy.
// The number of decoys per Level must equal STAGE_RULES[level - 1].decoys (checked by npm test).

export const DECOYS = Object.freeze({
  1: ['l1_utility', 'l1_chapel'],
  2: ['l2_pharmacy', 'l2_director'],
  3: ['l3_coatroom', 'l3_clockroom', 'l3_roofbar'],
  4: ['l4_decoy', 'l4_cloakroom', 'l4_belfry'],
  5: ['l5_decoy', 'l5_pantry', 'l5_mirrorhall', 'l5_gallery_top'],
});

/** The thing in a room that shows each tell. `still` has none: it is read by surveying the room twice (R). */
export const TELL_ITEMS = Object.freeze({
  clock: { title: 'Wall clock', illustration: 'clock', prompt: 'Check the clock' },
  hollow: { title: 'Wall panel', illustration: 'generic', prompt: 'Knock on the wall' },
  object: { title: 'Keepsake', illustration: 'note', prompt: 'Examine the keepsake' },
  hum: { title: 'Air vent', illustration: 'generic', prompt: 'Listen at the vent' },
  plate: { title: 'Door plate', illustration: 'door', prompt: 'Read the door plate' },
});

/**
 * The people on each Level (ids from cast.js, who already list that Level among their rounds). Two per Level from
 * Level 2; Level 1 is the tutorial and has nobody. They stand in rooms that are on the plan.
 */
export const WITNESSES = Object.freeze({
  2: [{ id: 'ines', room: 'l2_nurses' }, { id: 'calder', room: 'l2_canteen' }],
  3: [{ id: 'priya', room: 'l3_bar' }, { id: 'lior', room: 'l3_suite_a' }],
  4: [{ id: 'silas', room: 'l4_classroom_a' }, { id: 'odette', room: 'l4_library' }],
  5: [{ id: 'tobias', room: 'l5_study' }, { id: 'hollis', room: 'l5_clockwork' }],
});

export const CLAIM_ITEM = Object.freeze({
  title: 'Claim plaque', illustration: 'door', prompt: 'Claim this room',
  observation: 'A small brass plaque, blank except for a notch. Whatever you decide about this room, you decide here.',
});
