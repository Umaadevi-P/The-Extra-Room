// Clue model data: the observable "tells" an off-plan room can show, and the per-stage rule that says which
// combination of tells marks the true Extra Room. Pure data, no engine imports.
//
// A tell is a positive, observable feature of a room. The true room shows every tell in the stage's `required` list.
// Every decoy shows only part of that list, so no single tell identifies the true room (it takes a combination).
// Decoys and the true room may also show "noise" tells (in `pool` but not `required`) that carry no information.

export const TELLS = Object.freeze({
  clock: { id: 'clock', label: 'Backwards clock', how: 'Check the clock', evidence: 'The clock in this room runs backwards.' },
  hollow: { id: 'hollow', label: 'Hollow wall', how: 'Knock on the wall', evidence: 'The wall beside this room sounds hollow from the next room.' },
  object: { id: 'object', label: 'Faulty object', how: 'Examine the objects', evidence: 'An object here is joined together wrongly.' },
  still: { id: 'still', label: 'Holds still', how: 'Survey twice', evidence: 'Nothing here moved between two visits.' },
  hum: { id: 'hum', label: 'Low hum', how: 'Listen at the door', evidence: 'A low hum is audible at the door.' },
  plate: { id: 'plate', label: 'Door plate fault', how: 'Read the door plate', evidence: 'The door plate is wrong: a numeral or letter is off.' },
});

export const TELL_IDS = Object.freeze(Object.keys(TELLS));

/**
 * One rule per stage (1-5).
 *  required: tells the true room shows. At least 2, so a single tell never decides it.
 *  pool:     every tell that can appear in this stage (required tells plus noise tells).
 *  decoys:   number of off-plan decoy rooms in the stage (the true room is one more).
 */
export const STAGE_RULES = Object.freeze([
  { stage: 1, required: ['clock', 'hollow'], pool: ['clock', 'hollow', 'object'], decoys: 2 },
  { stage: 2, required: ['clock', 'still'], pool: ['clock', 'hollow', 'object', 'still'], decoys: 2 },
  { stage: 3, required: ['hollow', 'object'], pool: ['clock', 'hollow', 'object', 'still', 'hum'], decoys: 3 },
  { stage: 4, required: ['clock', 'hum', 'object'], pool: ['clock', 'hollow', 'object', 'still', 'hum'], decoys: 3 },
  { stage: 5, required: ['hollow', 'plate', 'still'], pool: ['clock', 'hollow', 'object', 'still', 'hum', 'plate'], decoys: 4 },
]);

/** Pool tells that are read from an object in the room. `still` is read with the survey (R) instead. */
export const OBJECT_TELLS = Object.freeze(['clock', 'hollow', 'object', 'hum', 'plate']);

export const getStageRule = (stage) => STAGE_RULES.find((r) => r.stage === stage) || null;
