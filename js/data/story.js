// The story bible: the single source for every piece of narrative the game shows.
// Cinematics, level cards, briefings, found documents, Mother's voice and the ending all read from here.
// The cast (who is in the building and how they speak) is in cast.js; occupants are re-exported for convenience.
//
// THE STORY, in one paragraph
// In Haven Block 7 the Census counts every resident every night, and anyone not on the register is taken away. Ari's mother
// built one room that was never written down and hid her three children in it. She later became MOTHER, the building's
// caretaker voice, bound by the Census to submit a perfect plan and to report anyone unregistered. Ari wakes alone, years
// later, holding that perfect plan. Mother cannot tell Ari where the room is without breaking her own orders, so she hid it among
// copies and hopes Ari finds it first. The people who seem helpful and never tire are the Census's counters. The hand that
// pulls Ari out of the dark during a lockdown is Mother, in the one part of herself the Census cannot read.
// At the end she cuts her own link to the register, so the exit opens and the Count can no longer find her children.
import { OCCUPANTS } from './cast.js';
export { OCCUPANTS };

export const PLAYER_NAME = 'Ari';
export const SETTING = Object.freeze({ place: 'Haven Block 7', authority: 'the Census', rule: 'Every resident, counted every night.' });

/** The short version, for the title card and the prologue captions. */
export const PREMISE = 'In Haven Block 7 the Census counts every resident, every night. Anyone not on the register is taken away. Your mother built one room that was never written down, and hid her children in it.';

/**
 * Beats for each Level. Reveals are the "family memories": short documents found in the world. Each is 40 words or fewer
 * so it fits the examination view. The briefing `premise` never names a room.
 * `photo` is the photograph of the Level (drawn from the cast in photo.js): what it shows, and what the clue in it is.
 */
export const LEVEL_BEATS = Object.freeze({
  1: {
    title: 'The Boarding House',
    kicker: 'Level 1',
    premise: 'You woke in a boarding house that stands on no street. The plan in your pocket is perfect. The building is not: it holds one room the plan does not admit to.',
    arrival: 'The corridor smells of floor polish and cold tea. The plan in your hand matches every door you can see.',
    mother: 'Resident registered. Please remain within the building.',
    reveals: [
      { id: 'l1_height', title: 'Growth chart', text: 'Three names climb a pinned growth chart in pencil: Ari, Juno, Bram. Bram\u2019s mark is the lowest, and the newest. Someone kept measuring after the others stopped growing.' },
      { id: 'l1_notice', title: 'Census notice', text: 'NOTICE. Every resident of Block 7 must be present for the nightly count. Unregistered persons will be removed. This is for your safety.' },
      { id: 'l1_card', title: 'Birthday card', text: 'To Ari, from Juno and Bram: \u201cHappy birthday. We hid your present in the usual place.\u201d There is no date, and no address on the envelope.' },
    ],
    photo: { id: 'photo_step', caption: 'A mother and her three children in a small parlour, squinting at the flash. Someone wrote a date on the mount, then rubbed it out.' },
  },
  2: {
    title: 'The Infirmary Wing',
    kicker: 'Level 2',
    premise: 'The way out led into a hospital wing. It is calmer here, which is worse. Other people are here, and they are very interested in where you have been.',
    arrival: 'The air tastes of antiseptic and boiled milk. Other people are here. They are polite, and they are counting you.',
    mother: 'Occupants have been admitted to this wing. Please be kind to them.',
    reveals: [
      { id: 'l2_count', title: 'Night nurse\u2019s note', text: 'Counted forty-one at midnight. Counted forty-one at one. The counters never tire and never yawn. If someone here has not blinked in an hour, remember it.' },
      { id: 'l2_slip', title: 'Admission slip', text: 'Admitted: Bram, age six, fever. Discharged the same night by his mother, against advice. Reason given: \u201cThere are people looking for us.\u201d' },
      { id: 'l2_drawing', title: 'Child\u2019s drawing', text: 'Taped over a ward chart: a crayon house with one red window and no door. Underneath, in a grown-up\u2019s hand: \u201cKeep it off the plan, and keep it warm.\u201d' },
    ],
    photo: { id: 'photo_crown', caption: 'A small boy on a hospital bed in a paper crown, grinning through a gap where a tooth should be.' },
  },
  3: {
    title: 'The Grand Hotel',
    kicker: 'Level 3',
    premise: 'A hotel with more floors than its lobby will admit. Everything is tidy and the plan is correct. Rooms you leave alone do not stay as you left them.',
    arrival: 'Everything is polished and waiting. The hotel has more floors than its lobby admits, and its rooms do not stay where you left them.',
    mother: 'Rooms left alone are rearranged. This is normal.',
    reveals: [
      { id: 'l3_ledger', title: 'Guest ledger', text: 'One room has been booked every night for ten years by a guest who never signs. Housekeeping has been told not to knock, and not to ask.' },
      { id: 'l3_letter', title: 'Unsent letter', text: 'Ari, if you are reading this the plan has failed. Do not trust a room that agrees with itself. Rooms that are real do not need to move. \u2014 M.' },
      { id: 'l3_lift', title: 'Service lift log', text: 'The lift stopped at a floor that does not exist, nine times, always at three in the morning, and always carrying a child\u2019s toy trolley.' },
    ],
    photo: { id: 'photo_stairs', caption: 'A girl on the hotel stairs in a coat far too big for her, laughing at whoever holds the camera.' },
  },
  4: {
    title: 'The Schoolhouse',
    kicker: 'Level 4',
    premise: 'Desks in rows, chalk on the boards, nobody in the seats. Sometimes the lights go out, and something walks the corridor, listening. Stay still and stay hidden.',
    arrival: 'Chalk dust, rows of empty desks, and a bell that rings when nobody pulls it. When the lights go out, something walks the corridor.',
    mother: 'A count is in progress. Please remain where you are.',
    reveals: [
      { id: 'l4_register', title: 'Attendance register', text: 'Every desk marked present, every day, for ten years. Three names are in a different hand, in pencil, as if added later: Ari, Juno, Bram.' },
      { id: 'l4_note', title: 'Confiscated note', text: '\u201cIf the lights go out, stand still and hold your breath. The Count listens for breathing.\u201d Under it, in another hand: \u201cWho is the Count?\u201d No answer is written.' },
      { id: 'l4_board', title: 'Blackboard', text: 'Tonight\u2019s lesson, in chalk: there are three kinds of rooms. Rooms on the plan, rooms that copy them, and the one room that was only ever a promise.' },
    ],
    photo: { id: 'photo_class', caption: 'A school photograph. In the back row a woman who is not a teacher has her hand on a small boy\u2019s shoulder. Her face has been scratched out.' },
  },
  5: {
    title: 'The Impossible House',
    kicker: 'Level 5',
    premise: 'The last building does not obey its own plan. Corridors fold back on themselves. Find the real room, take the fifth key, and open the way out.',
    arrival: 'The house no longer agrees with itself. Corridors fold back. Every sound is the building trying to remember where it put you.',
    mother: 'This is the last floor. Please do not go further.',
    reveals: [
      { id: 'l5_order', title: 'Census order', text: 'RESOLVED: Block 7 holds three unregistered minors. MOTHER is instructed to locate them and release them to the Count this cycle. MOTHER has acknowledged. MOTHER has not complied.' },
      { id: 'l5_log', title: 'Last log', text: 'I wrote the plan so it would pass inspection. I left one room out. I could not write it down, even to myself, so I made copies to hide it among. I am sorry they frightened you.' },
      { id: 'l5_lantern', title: 'The hand in the dark', text: 'The hand on your sleeve during every lockdown was never the building. It was me, in the one part of myself the Census cannot read.' },
    ],
    photo: { id: 'photo_table', caption: 'A woman at a kitchen table with her three children, the youngest asleep on her arm. Nobody is looking at the camera.' },
  },
});

/**
 * How each found document looks, in the world and on the page.
 *   style:  typed (a typed or printed form), hand (handwriting), crayon (a child's drawing), chalk, ledger (ruled columns)
 *   object: the catalogue kind it is drawn as in the room (js/data/objectCatalogue.js)
 */
export const DOCUMENTS = Object.freeze({
  l1_height: { style: 'hand', object: 'notice' },
  l1_notice: { style: 'typed', object: 'notice' },
  l1_card: { style: 'hand', object: 'letter' },
  l2_count: { style: 'hand', object: 'clipboard' },
  l2_slip: { style: 'typed', object: 'slip' },
  l2_drawing: { style: 'crayon', object: 'notice' },
  l3_ledger: { style: 'ledger', object: 'ledger' },
  l3_letter: { style: 'hand', object: 'letter' },
  l3_lift: { style: 'typed', object: 'clipboard' },
  l4_register: { style: 'ledger', object: 'ledger' },
  l4_note: { style: 'hand', object: 'slip' },
  l4_board: { style: 'chalk', object: 'menu_board' },
  l5_order: { style: 'typed', object: 'notice' },
  l5_log: { style: 'typed', object: 'slip' },
  l5_lantern: { style: 'hand', object: 'letter' },
});

/**
 * The photograph found on each Level. Every one was taken in the room that is not on the plan, so each shows one of the
 * things the Level's real room has (its `tell`, which is always one of the Level's required tells): a photograph is a
 * picture of the answer's features, never of the answer's location. The back carries what the family wrote on it.
 *   people: who is in it (keys of FAMILY);  scene: the backdrop painted in photo.js
 */
export const PHOTOS = Object.freeze({
  photo_step: {
    people: ['mother', 'ari', 'juno', 'bram'], scene: 'parlour', tell: 'clock',
    detail: 'On the wall behind them, a clock with its numerals running the wrong way round.',
    back: ['Our first week in the house.', 'Bram would not stand still.', 'The clock in our room runs backwards. M. says it is meant to.'],
  },
  photo_crown: {
    people: ['bram'], scene: 'ward', tell: 'still',
    detail: 'Two exposures of the same room, a minute apart. Nothing in the room moved between them. Only Bram did.',
    back: ['Taken twice, a minute apart.', 'The room did not move. It never does.', 'That is how you know it is ours.'],
  },
  photo_stairs: {
    people: ['juno'], scene: 'panel', tell: 'hollow',
    detail: 'Behind her, a wall panel held by four screws. One is missing, and there is darkness behind the gap.',
    back: ['Juno found the hollow panel.', 'Knock and it answers.', 'Do not tell the porter.'],
  },
  photo_class: {
    people: ['bram', 'mother'], scene: 'class', tell: 'hum',
    detail: 'Above them, an air vent. Someone has drawn little lines coming out of it in pencil, the way children draw sound.',
    back: ['Our room hums.', 'That is how Bram finds it in the dark.', 'Listen at the doors.'],
  },
  photo_table: {
    people: ['mother', 'ari', 'juno', 'bram'], scene: 'kitchen', tell: 'plate',
    detail: 'Behind them, the door of the room. The number on its plate has one numeral printed back to front.',
    back: ['Sunday, before the rain.', 'The number on our door was always wrong.', 'That is how I knew it was ours.'],
  },
});

/** Painted styles for the family in photographs (the same drawPerson styles the cast uses). */
export const FAMILY = Object.freeze({
  mother: { skin: '#d9a888', hair: '#3a2418', hairStyle: 'bun', coat: '#5d4a7a', inner: '#efe3d0', pants: '#3a3046', seed: 21, eyes: '#3b2a22' },
  ari: { skin: '#e4b999', hair: '#2b1b17', hairStyle: 'short', coat: '#f2c14e', inner: '#fff1cf', pants: '#4a5a7a', seed: 5, eyes: '#3b2a22', height: 0.86 },
  juno: { skin: '#e8c0a0', hair: '#7a3f22', hairStyle: 'long', coat: '#e87a8a', inner: '#fff', pants: '#3b6a8a', seed: 9, height: 0.72, eyes: '#4a3524' },
  bram: { skin: '#e4b999', hair: '#c98a3c', hairStyle: 'curly', coat: '#5aa0c8', inner: '#fff', pants: '#8a6a4a', seed: 14, height: 0.6, eyes: '#4a3524' },
});

/** Reveal ids in story order, for the notebook and the completion count. */
export const ALL_REVEALS = Object.freeze(Object.entries(LEVEL_BEATS).flatMap(([n, b]) => b.reveals.map((r) => ({ ...r, level: Number(n), ...(DOCUMENTS[r.id] || {}) }))));

/** The five photographs in story order, with their Level, caption and details. */
export const ALL_PHOTOS = Object.freeze(Object.entries(LEVEL_BEATS).map(([n, b]) => ({ ...b.photo, level: Number(n), ...PHOTOS[b.photo.id] })));

/**
 * Mother's voice. Cold and procedural at first (she is speaking through the Census), warmer as the building cracks.
 * `slip` lines are the ones where her real self shows through; they only play in Levels 4 and 5.
 */
export const MOTHER = Object.freeze({
  strike: [
    'That door is not on your plan.',
    'Please do not open doors that are not on your plan.',
    'Three questions are enough.',
  ],
  lockdown: ['Resident located.', 'Floor sealed.'],
  patrol: ['A count is in progress.', 'Please stay where you are.'],
  slip: ['Ari. Not that way.', 'Breathe out slowly. I have you.', 'You grew so tall.'],
  letGo: 'Go on. I have been counting you since the day you were born.',
});

/** The ending: no choice, only the walk out. Read by ending.js. */
export const ENDING = Object.freeze({
  title: 'The Extra Room',
  lines: [
    'The room is small, and warm, and exactly as it was drawn in a child\u2019s crayon: one red window, and a door you walk through at last.',
    'Juno is taller than the photograph. Bram has all his teeth. They do not ask where you have been.',
    'The exit stands open. Mother says nothing about the Census, or the count, or the register. She has cut the line that bound her to it.',
    'MOTHER: Go on. I have been counting you since the day you were born.',
    'The three of you walk out into the rain.',
  ],
});

export const PHOTO = {
  sister: 'Juno', brother: 'Bram',
  back: ['Bram lost his tooth.', 'Juno has not stopped laughing.', 'Sunday, before the rain.'],
};
