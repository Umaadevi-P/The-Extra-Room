// Compact authoring specs for Levels 2 to 5. Pure data: no imports, no engine code.
// js/levelRegistry.js expands each spec into a full LevelDef (floors, walls, doors, furniture, staircases,
// clues, puzzle, key, storytelling) using the same helpers as Level 1.
//
// Spec shape
//   { id, name, paletteIndex, hallTheme, hallWidth, depth, style, floors, stairs, clues, puzzle, storytelling }
//   floor: { n: RoomSpec[], s: RoomSpec[], loop?: true }   n = rooms north of the corridor, s = rooms south of it.
//          The two sides must have equal total width. The corridor runs along x, rooms touch it.
//   RoomSpec: { id, theme, w, d?, kind?: 'normal'|'optional'|'extra'|'decoy', atm?: true, start?: true,
//               bp?: 'absent' | [dx0, dz0, dx1, dz1] (Blueprint bounds offsets from real bounds),
//               items: Item[], furn: [kind, dx, dz, w, d, h][], ...extra RoomDef fields }
//   Item: [key, type, dx, dz, extra?]  (offsets from room centre; an `observation` makes it examinable)

const X = (key, dx, dz, title, illustration, observation) => [key, 'examinable', dx, dz, { title, illustration, observation }];
const BK = (key, dx, dz, title, observation) => [key, 'book', dx, dz, { title, illustration: 'book', observation }];
const PH = (key, dx, dz, title, observation, extra = {}) => [key, 'photo', dx, dz, { title, illustration: 'photo', observation, ...extra }];
const D = (key, dx, dz) => [key, 'drawer', dx, dz];
const S = (key, dx, dz) => [key, 'switch', dx, dz];
// Confirming examination inside the true Extra_Room (Req 8.6, 8.7).
const CF = (key, dx, dz, title, illustration, observation) =>
  [key, 'examinable', dx, dz, { title, illustration, observation, confirmsExtra: true }];
// Look-alike examination inside a Decoy_Room: the result is inconclusive (Req 8.9).
const DC = (key, dx, dz, title, illustration, observation) =>
  [key, 'examinable', dx, dz, { title, illustration, observation, confirmsExtra: false, decoy: true, result: 'inconclusive' }];
// Key mechanism: a lock or mechanism mounted in the Extra_Room wall or furniture (Req 10.5).
const KM = (key, dx, dz, prompt) =>
  [key, 'keyMechanism', dx, dz, { prompt, requiresConfirmation: true }];

// ============================================================================================
// Level 2: municipal infirmary. Long narrow wards, glazed tile, clinical furniture, cyan palette.
// ============================================================================================
export const LEVEL_2_SPEC = {
  id: 2,
  name: 'The Infirmary Wing',
  paletteIndex: 1,
  hallTheme: 'hall2',
  hallWidth: 4,
  depth: 6,
  style: {
    architecture: 'municipal-infirmary',
    roomShapes: 'long narrow wards and cells',
    materials: ['linoleum tile', 'glazed brick', 'painted steel'],
    furnitureSet: 'clinical-institutional',
    impossibility: 1,
    oddities: ['ward numbers skip from thirteen to fifteen'],
  },
  floors: [
    {
      n: [
        { id: 'reception', theme: 'office', w: 6, start: true,
          items: [
            X('plan', -2, -2.4, 'Evacuation plan', 'note', 'The first-floor plan shows the south side as two long wards and a blank corner, drawn as solid wall. Stairs and corridor are drawn exactly as they are.'),
            X('visitors', 2, -2.4, 'Visitors book', 'book', 'Names, times, signatures. One visitor signed in at half past three and never signed out. The handwriting matches the matron\'s own.'),
            S('lamp', 2.2, 2), D('desk', -2, 1.5),
          ],
          furn: [['desk', 0, -1, 2, 1, 0.8], ['bench', 0, 2, 2.4, 0.6, 0.5]] },
        { id: 'canteen', theme: 'cafeteria', w: 6,
          items: [
            X('trays', -2, -2.4, 'Tray rack', 'note', 'Thirty trays are stacked for the wards. The first floor south side takes twelve, enough for four wards. The plan only has room for three.'),
            X('menu', 2, -2.4, 'Menu board', 'note', 'Every weekday has been crossed out and rewritten as broth, in the same hand, as if someone kept forgetting what day it was.'),
            D('hatch', 1.8, 2.3),
          ],
          furn: [['table', 0, 0, 2.4, 1.2, 0.8], ['counter', 0, -2.4, 4, 0.6, 0.9]] },
        { id: 'pharmacy', theme: 'storage', w: 6, kind: 'optional',
          items: [
            BK('poisons', -2, -2.4, 'Poisons register', 'Every dose is signed for. The last page is signed a day ahead, in a different pen, with a single word: sorry.'),
            D('cabinet', 2, -2.4), X('jar', 2, 1.8, 'Labelled jar', 'note', 'A jar of white powder, labelled in careful capitals: SALT. The lid has been glued shut.'),
          ],
          furn: [['shelf', 2.6, 0, 0.5, 4, 2]] },
        { id: 'laundry', theme: 'utility', w: 6, atm: true,
          items: [
            X('chute', -2, -2.4, 'Linen chute', 'note', 'The chute is stuffed with sheets. Every one is folded, though the opening is far too narrow to fold anything inside it.'),
            S('dryer', 2, -2.2), D('basket', -2, 2.2),
          ],
          furn: [['dryer', 2, -2, 1.2, 1.2, 1.2], ['table', -1, 1, 2, 1, 0.9]] },
      ],
      s: [
        { id: 'ward_a', theme: 'infirmary', w: 12, atm: true,
          items: [
            X('chart', -4, 2, 'Bed chart', 'note', 'Temperatures in a neat hand, one every hour for a week. The last reading is yesterday\'s, and the patient\'s name has been lifted off with tape.'),
            D('locker', 4.5, 2), S('lamp', -5, -2),
          ],
          furn: [['cot', -3, 0, 0.9, 2, 0.5], ['cot', 0, 0, 0.9, 2, 0.5], ['cot', 3, 0, 0.9, 2, 0.5]] },
        { id: 'records', theme: 'records', w: 12,
          items: [
            BK('ledger', -3, 2, 'Ward ledger', 'Four wards are listed for the first floor, numbered eleven to fourteen. The board outside the nurses\' station shows three. Ward fourteen is on the south-east side.'),
            BK('roundbook', 3, 2, 'Round book', 'Night rounds are written as bed numbers: three, one, four, two. In the margin: always this order, or the ward starts over.'),
            D('filing', 0, 2.3),
          ],
          furn: [['shelf', -5, -2, 0.5, 2, 2], ['desk', 0, 0, 2, 1, 0.8]] },
      ],
    },
    {
      n: [
        { id: 'nurses', theme: 'office', w: 12,
          items: [
            X('board', -4, -2.4, 'Ward board', 'note', 'Brass plates for wards eleven, twelve and thirteen are screwed to the board. A fourth plate, fourteen, hangs beside it on a loose nail.'),
            X('rota', 3, -2.4, 'Night rota', 'note', 'Beds are rung in a fixed order: three, then one, then four, then two. A pencilled arrow reads: start over if anyone breaks it.'),
            S('lamp', 5, 2), D('cabinet', -5, 2),
          ],
          furn: [['desk', 0, -1, 3, 1, 0.8], ['cabinet', -4, 2, 1.2, 0.6, 1.4]] },
        { id: 'chapel', theme: 'chapel', w: 12, atm: true, curtains: true,
          items: [
            X('hymns', 0, -2.4, 'Hymn board', 'note', 'Hymn numbers are chalked on a board. The chalk is fresh, but the numbers run past the last page of the hymnal.'),
            S('candles', 4, 2),
          ],
          furn: [['pew', -3, 0, 1.2, 3, 0.9], ['pew', 3, 0, 1.2, 3, 0.9]] },
      ],
      s: [
        { id: 'ward_b', theme: 'infirmary', w: 12,
          items: [
            X('notice', 5.2, -2, 'Ward notice', 'note', 'Beds are numbered one to four starting from the window. Each has a call button that rings at the nurses\' station.'),
            D('locker', -5.2, -2),
          ],
          furn: [['cot', -4, 0.5, 0.9, 2, 0.5], ['cot', -1.5, 0.5, 0.9, 2, 0.5], ['cot', 1.5, 0.5, 0.9, 2, 0.5], ['cot', 4, 0.5, 0.9, 2, 0.5]] },
        { id: 'extra', theme: 'extra', w: 12, kind: 'extra', bp: 'absent', mutable: false,
          anomaly: { kind: 'absent-from-blueprint' },
          items: [
            CF('clock', -4, 2, 'Wall clock', 'clock', 'The second hand runs backwards. The calendar beneath it shows tomorrow\'s date, and the dust on the glass is on the inside.'),
            KM('cabinet', 4.5, 2, 'Turn the key'),
            X('bed', 0, 2.2, 'Made bed', 'note', 'The bed is made tight, but the pillow holds a fresh dent, as though someone has only just risen from it.'),
          ],
          furn: [['cot', 0, 0, 0.9, 2, 0.5], ['cabinet', 4.5, 2, 1, 0.6, 1.4]] },
      ],
    },
    {
      n: [
        { id: 'director', theme: 'study', w: 12, curtains: true,
          items: [
            X('blotter', -4, -2.4, 'Desk blotter', 'note', 'The blotter is covered in doodled doors. One doorway has been drawn over and over until the paper wears through.'),
            PH('staff', 4, -2.4, 'Staff photograph', 'Eleven staff in two rows. The twelfth, a nurse, has been cut out with scissors. Under the gap, in pencil: discharged herself, and her boy, the night of the count.', { lore: true }),
            S('lamp', 5, 2), D('desk', -4, 2.2),
          ],
          furn: [['desk', 0, -1, 2.4, 1.1, 0.8], ['shelf', -5.4, 1, 0.5, 3, 2]] },
        { id: 'solarium', theme: 'gallery', w: 12, kind: 'optional',
          items: [
            X('fern', -4, -2.4, 'Dead fern', 'note', 'A fern in a brass pot, long dead. Someone has still been watering it: the soil is dark and the saucer is full.'),
            S('blinds', 4, -2.4),
          ],
          furn: [['bench', 0, 0, 3, 0.6, 0.5]] },
      ],
      s: [
        { id: 'dormitory', theme: 'bedroom', w: 24,
          items: [
            X('suitcase', -8, 2, 'Open suitcase', 'note', 'A suitcase packed with clothes and a hospital gown on top. The luggage tag is blank, and the clasps are frozen with rust.'),
            PH('frame', 8, -2.2, 'Face-down frame', 'A small frame lying on its face. The back is inscribed, in pencil: the ward was never this quiet when she was well.'),
            S('lamp', 0, 2.2), D('wardrobe', -11, 0),
          ],
          furn: [['bed', -6, -1, 1, 2.2, 0.6], ['bed', -2, -1, 1, 2.2, 0.6], ['bed', 2, -1, 1, 2.2, 0.6], ['bed', 6, -1, 1, 2.2, 0.6]] },
      ],
    },
  ],
  stairs: [{ from: 0, to: 1 }, { from: 1, to: 2 }],
  clues: [
    { id: 'ledger', source: 'records_ledger', text: 'The ward ledger lists four first-floor wards; the board shows three. Ward fourteen is south-east.' },
    { id: 'board', source: 'nurses_board', text: 'A fourth brass plate, ward fourteen, hangs loose beside the ward board.' },
    { id: 'plan', source: 'reception_plan', text: 'The evacuation plan draws the south-east corner of the first floor as blank wall.' },
    { id: 'trays', source: 'canteen_trays', text: 'Twelve trays are needed for the first-floor south side, but the plan has room for three wards.' },
  ],
  puzzle: {
    id: 'night_round', room: 'ward_b', mode: 'sequence', locksStairFrom: 1,
    // Each call button is pressed once. Order matters, and the one correct order is 3, 1, 4, 2.
    inputs: [
      { key: 'bed1', dx: -3.5, dz: 2.4, label: 'Ring bed 1', states: ['idle', 'rung'] },
      { key: 'bed2', dx: -1.2, dz: 2.4, label: 'Ring bed 2', states: ['idle', 'rung'] },
      { key: 'bed3', dx: 1.2, dz: 2.4, label: 'Ring bed 3', states: ['idle', 'rung'] },
      { key: 'bed4', dx: 3.5, dz: 2.4, label: 'Ring bed 4', states: ['idle', 'rung'] },
    ],
    observe: ['records_roundbook', 'nurses_rota'],
    solution: [['bed3', 'rung'], ['bed1', 'rung'], ['bed4', 'rung'], ['bed2', 'rung']],
    onSolve: 'The call panel chimes, and the lock on the stair gate to the second floor releases with a heavy clack.',
    onFail: 'The buzzers die at once and every button springs back out.',
  },
  storytelling: [
    { id: 'abandoned_meal', room: 'canteen', summary: 'A nurse left mid-meal: a full tray, a thrown-back chair, a mug still ringed with lipstick.',
      props: [['tray_full', 0, 0.3], ['chair_pushed_back', -1.2, 0.8], ['mug', 0.5, 0]], uses: ['menu'] },
    { id: 'wet_shoes', room: 'laundry', summary: 'Wet sheets and muddy shoes: someone came in from the garden at night and changed in a hurry.',
      props: [['sheets_pile_wet', -1.5, 1.5], ['shoes_muddy', 0.5, 2]], uses: ['chute'] },
    { id: 'turned_chairs', room: 'chapel', summary: 'Every chair faces the wall, and the candle stubs are still warm.',
      props: [['chair_to_wall', -4, 1], ['chair_to_wall', 0, 1], ['chair_to_wall', 4, 1], ['candle_stub', 4.5, 1.8]], uses: ['hymns'] },
    { id: 'stripped_beds', room: 'ward_a', summary: 'Three stripped beds and one with a folded coat, as if a patient was dressed to leave.',
      props: [['bed_stripped', -3, 0], ['coat_folded', 3, 0], ['slippers', 3.5, 1.4]], uses: ['chart'] },
    { id: 'packed_to_leave', room: 'dormitory', summary: 'A packed case, a framed photograph turned over, and a bed that has been slept in once.',
      props: [['suitcase_open', -8, 0.5], ['bed_rumpled', 6, -1], ['frame_down', 8, -1.4]], uses: ['suitcase', 'frame'] },
    { id: 'unsigned_visitor', room: 'reception', summary: 'An open visitors book, a wet umbrella and a name that was never signed out.',
      props: [['umbrella_wet', -2.4, 0.5], ['visitors_open', 2, -2]], uses: ['visitors'] },
  ],
};

// ============================================================================================
// Level 3: grand hotel. Wide halls with alcoves, marble and brass, art-deco furniture, moss palette.
// ============================================================================================
export const LEVEL_3_SPEC = {
  id: 3,
  name: 'The Grand Hotel',
  paletteIndex: 2,
  hallTheme: 'hall3',
  hallWidth: 6,
  depth: 8,
  style: {
    architecture: 'art-deco-grand-hotel',
    roomShapes: 'wide halls with deep alcoves',
    materials: ['veined marble', 'velvet', 'polished brass'],
    furnitureSet: 'art-deco-hotel',
    impossibility: 2,
    oddities: ['the lift indicator shows a floor the stairs do not reach', 'the stairwell is wider than the shaft it climbs'],
  },
  floors: [
    {
      n: [
        { id: 'lobby', theme: 'lounge', w: 8, start: true,
          items: [
            X('board', -2.5, -3.4, 'Key board', 'note', 'Brass hooks for suites three-oh-one to three-oh-nine hang in rows. Nine hooks are screwed to the board. A tenth hole has been drilled and filled with wax.'),
            X('hooks', 2.5, -3.4, 'Empty hooks', 'note', 'Three hooks hold no key, which means three suites are occupied. The guests\' names are written in the margin, but the ink is too faint to read.'),
            PH('portrait', 0, -3.4, 'Founder portrait', 'A man holding the hotel plan. On it one room is a blank square, painted over in a slightly different white. The brass plate says: approved by the Census.', { lore: true }),
            S('lamp', 3, 3), D('desk', -3, 3),
          ],
          furn: [['desk', -2.5, 2.5, 2.4, 1, 1], ['sofa', 2.5, 0, 2.5, 1, 0.9]] },
        { id: 'bar', theme: 'cafeteria', w: 8,
          items: [
            X('tab', -3, -3.4, 'Bar tab', 'note', 'Last night\'s tab lists four glasses of the same green liqueur, ordered one after another. The final entry is crossed out.'),
            X('mirror', 3, -3.4, 'Backbar mirror', 'note', 'The mirror reflects the room perfectly, except that in it the door to the corridor is a little farther from the bar than it should be.'),
            D('till', 0, -3.4), S('lamp', -3.5, 3),
          ],
          furn: [['counter', 0, -3, 5, 0.8, 1.1], ['stool', -1.5, -1.8, 0.5, 0.5, 0.7], ['stool', 1.5, -1.8, 0.5, 0.5, 0.7]] },
        { id: 'ballroom', theme: 'gallery', w: 16, atm: true,
          items: [
            X('gramophone', -6, -3.4, 'Gramophone', 'note', 'A record is on the turntable, needle lifted. The label gives the tune a title, then a second title crossed out, then a third.'),
            X('sheets', 6, 3.4, 'Covered tables', 'note', 'Dust sheets cover every table but one. That table is laid for two, and the napkins are folded into swans.'),
            S('chandelier', 0, 0),
          ],
          furn: [['table', -4, -1.5, 1.4, 1.4, 0.8], ['table', 4, 1.5, 1.4, 1.4, 0.8], ['table', -4, 2, 1.4, 1.4, 0.8]] },
      ],
      s: [
        { id: 'kitchen', theme: 'kitchen', w: 16,
          items: [
            X('ticket', -6, 3.4, 'Room-service ticket', 'note', 'A ticket for three-oh-nine, first floor, south-east: soup for one. The suite number is not on the board by the lobby. The chef has circled it twice.'),
            X('order', 0, 3.4, 'Order spike', 'note', 'The only table laid last night was table two. All the other tickets on the spike are for table two as well.'),
            S('stove', 6, -3), D('larder', -6, -3),
          ],
          furn: [['counter', 0, 0, 7, 1, 0.9], ['stove', 6, -2.5, 1.5, 1, 1]] },
        { id: 'coatroom', theme: 'storage', w: 8, kind: 'optional',
          items: [
            X('tags', -2.5, 3.4, 'Cloakroom tags', 'note', 'Brass tags on a ring. Every tag is numbered, and each number has a coat. The coats are all the same size, as if they belonged to one person.'),
            D('rack', 2.5, -3),
          ],
          furn: [['shelf', 3.4, 0, 0.5, 5, 2]] },
        { id: 'laundry', theme: 'utility', w: 8, atm: true,
          items: [
            X('uniforms', -2.5, 3.4, 'Hung uniforms', 'note', 'Bellhop uniforms hang in a row. One sleeve has the cuff turned up three times, and the brass buttons are missing.'),
            S('press', 2.5, -3),
          ],
          furn: [['press', 2.5, -2.5, 1.5, 1.2, 1.1]] },
      ],
    },
    {
      n: [
        { id: 'suite_a', theme: 'bedroom', w: 8, curtains: true,
          items: [
            BK('guestbook', -3, -3.4, 'Guest register', 'Nine suites are entered for the first floor. The building plan hung beside the stairs shows only eight doors, and the register is the longer of the two.'),
            D('trunk', 2.5, -3), S('lamp', 3, 3),
          ],
          furn: [['bed', 0, -2, 2, 2.2, 0.6], ['wardrobe', 3, 2, 0.8, 1.6, 2]] },
        { id: 'suite_b', theme: 'bedroom', w: 8, atm: true,
          items: [
            X('luggage', -3, 3, 'Luggage by the door', 'note', 'Two cases wait by the door with their labels turned to the wall. The bed is made and has never been slept in.'),
            D('desk', 3, -3),
          ],
          furn: [['bed', 0, -2, 2, 2.2, 0.6]] },
        { id: 'library', theme: 'study', w: 16, curtains: true,
          items: [
            X('survey', -6, -3.4, 'Surveyor\'s drawing', 'note', 'A surveyor\'s sketch of the first floor shows the south-east suite eight metres wide on the building plan. Beside it, in pencil: sixteen measured. Ask the architect.'),
            X('diary', 6, -3.4, 'Guest diary', 'book', 'Someone writes that they never found the suite they were given. They found it only once, by counting strides along the south wall.'),
            S('lamp', 3, 3.3), D('desk', -6, 3),
          ],
          furn: [['shelf', -7.4, 0, 0.5, 6, 2.2], ['shelf', 7.4, 0, 0.5, 6, 2.2], ['table', 0, -1, 2, 1.2, 0.8]] },
      ],
      s: [
        { id: 'manager', theme: 'office', w: 8,
          items: [
            X('plan', -3.5, 0, 'Manager\'s floor plan', 'note', 'The first-floor plan draws the south-east suite as an alcove four metres deep. In the margin is an angry question mark.'),
            X('note', 3.5, 0, 'Concierge note', 'note', 'The dials read, left to right: tables laid, glasses served, suites occupied. Count each from what the house shows you.'),
            D('cabinet', 2.5, -3),
          ],
          furn: [['desk', 0, -1, 2.2, 1.1, 0.8]] },
        { id: 'clockroom', theme: 'clocks', w: 8, kind: 'optional',
          items: [
            X('regulator', 2.5, -3, 'Regulator clock', 'clock', 'A tall clock with a weight that never drops. The time on its face is never quite the time on the lobby clock.'),
            S('lamp', -3, 3),
          ],
          furn: [['grandfather_clock', 3, -2.5, 0.6, 0.5, 2.2]] },
        { id: 'extra', theme: 'extra', w: 16, kind: 'extra', bp: [0, 0, -8, 0], mutable: false,
          anomaly: { kind: 'misdrawn-bounds', drawnWidth: 8, realWidth: 16 },
          items: [
            CF('plaque', -6, 3.4, 'Door plaque', 'note', 'A brass plaque reads three-oh-nine. The bath has no pipework behind its panel, and the window shows a garden from a height that is wrong for this floor.'),
            KM('keybox', 6, -3, 'Turn the key'),
            X('suitcase', 0, 3.3, 'Laid-out suit', 'note', 'A suit is laid on the bed, pressed, with a train ticket in the pocket. The date on the ticket is next week.'),
          ],
          furn: [['bed', -4, -1, 2, 2.2, 0.6], ['table', 3, 1, 1.6, 1, 0.8], ['chair', 4.5, 1, 0.5, 0.5, 0.9]] },
      ],
    },
    {
      n: [
        { id: 'penthouse', theme: 'lounge', w: 32,
          items: [
            X('dinner', -12, -3.4, 'Table for one', 'note', 'A single place is laid with two glasses. One has lipstick, the other has none, and both are half full.'),
            PH('guests', 12, -3.4, 'Guest photograph', 'A dinner party of twelve around a long table. The thirteenth chair is pulled back, though nobody sits there. A single bright smear is on the lens.'),
            S('lamp', 3, 3.3),
          ],
          furn: [['table', -12, 0, 3, 1.2, 0.8], ['sofa', 8, 0, 3, 1, 0.9]] },
      ],
      s: [
        { id: 'roofbar', theme: 'cafeteria', w: 32, kind: 'optional',
          items: [
            X('menu', -12, 3.4, 'Cocktail menu', 'note', 'The menu has a drink for every floor except the first. The first floor entry has been scraped out with a razor.'),
            S('lamp', 12, -3),
          ],
          furn: [['counter', 0, -3, 10, 0.8, 1.1]] },
      ],
    },
  ],
  stairs: [{ from: 0, to: 1 }, { from: 1, to: 2 }],
  clues: [
    { id: 'register', source: 'suite_a_guestbook', text: 'The guest register lists nine first-floor suites; the plan shows eight doors.' },
    { id: 'ticket', source: 'kitchen_ticket', text: 'A room-service ticket is for suite three-oh-nine, first floor south-east, which is not on the plan.' },
    { id: 'survey', source: 'library_survey', text: 'A surveyor measured the south-east suite at sixteen metres, but the plan draws only eight.' },
    { id: 'plan', source: 'manager_plan', text: 'The manager\'s plan draws the south-east suite as a shallow alcove with a question mark.' },
  ],
  puzzle: {
    id: 'concierge_dials', room: 'manager', mode: 'arrangement', locksStairFrom: 1,
    // Three brass dials, each with one correct setting: tables laid = 2, glasses = 4, suites occupied = 3.
    inputs: [
      { key: 'dial_tables', dx: -2.5, dz: 3.4, label: 'Turn tables dial', states: ['1', '2', '3', '4'] },
      { key: 'dial_glasses', dx: 0, dz: 3.4, label: 'Turn glasses dial', states: ['1', '2', '3', '4'] },
      { key: 'dial_suites', dx: 2.5, dz: 3.4, label: 'Turn suites dial', states: ['1', '2', '3', '4'] },
    ],
    observe: ['kitchen_order', 'bar_tab', 'lobby_hooks', 'manager_note'],
    solution: [['dial_tables', '2'], ['dial_glasses', '4'], ['dial_suites', '3']],
    onSolve: 'The brass dials drop into the wall and the shutter over the staircase to the top floor rolls up.',
    onFail: 'The dials spin back to their stops with a sound like a dropped tray.',
  },
  storytelling: [
    { id: 'last_dance', room: 'ballroom', summary: 'Every table is covered except one laid for two, with a record still on the turntable.',
      props: [['table_laid_two', 4, 1.5], ['record_on_deck', -6, -3], ['chair_pulled', 3, 2.5]], uses: ['gramophone', 'sheets'] },
    { id: 'boiled_dry', room: 'kitchen', summary: 'A pan boiled dry and blackened, with the cook\'s apron dropped by the door.',
      props: [['pan_burnt', 6, -2.2], ['apron_dropped', -7, 1.5]], uses: ['ticket'] },
    { id: 'abandoned_bar', room: 'bar', summary: 'Four glasses in a row, one overturned, and the till left open.',
      props: [['glass_row', -1, -2.4], ['glass_overturned', 1.5, -2.4], ['till_open', 0, -3.2]], uses: ['tab'] },
    { id: 'unslept_suite', room: 'suite_b', summary: 'Shoes left outside the door and luggage that was never unpacked.',
      props: [['shoes_pair', 0, 3.4], ['case_closed', -3, 3], ['case_closed', -2.2, 3]], uses: ['luggage'] },
    { id: 'turned_up_cuff', room: 'laundry', summary: 'A single uniform with its cuffs turned up three times, left on the ironing board.',
      props: [['ironing_board', 0, 0], ['uniform_small', 0.4, 0], ['iron_hot', 1.2, 0]], uses: ['uniforms'] },
    { id: 'dinner_for_one', room: 'penthouse', summary: 'A dinner party that ended at the first course, with one chair pulled back.',
      props: [['place_setting', -12, 0.5], ['chair_pulled', -10.5, 0.5], ['candles_burnt', -12, -0.2]], uses: ['dinner', 'guests'] },
  ],
};

// ============================================================================================
// Level 4: gothic schoolhouse. Tall narrow classrooms, slate and dark parquet, school furniture, rose palette.
// Contains a Decoy_Room (Req 8.8).
// ============================================================================================
export const LEVEL_4_SPEC = {
  id: 4,
  name: 'The Schoolhouse',
  paletteIndex: 3,
  hallTheme: 'hall4',
  hallWidth: 3,
  depth: 7,
  style: {
    architecture: 'gothic-schoolhouse',
    roomShapes: 'tall narrow classrooms with deep window bays',
    materials: ['dark parquet', 'slate', 'cracked plaster'],
    furnitureSet: 'school-desks',
    impossibility: 3,
    oddities: ['room numbers repeat on different floors', 'the corridor on the second floor is longer than the one above it should allow'],
  },
  floors: [
    {
      n: [
        { id: 'entrance', theme: 'lounge', w: 6, start: true,
          items: [
            X('plan', -2, -3, 'School plan', 'note', 'The plan lists four rooms on the second floor, two to a side. A bell cord has been tied across the south-east corner.'),
            X('boots', 2.2, 2.6, 'Small boots', 'note', 'A child\'s boots are left by the door, still wet. The laces are tied together, the way you tie them when you plan to come back for them.'),
            S('lamp', 2.2, -3), D('lockers', -2.2, 2.6),
          ],
          furn: [['bench', 0, -2.5, 2.4, 0.6, 0.5]] },
        { id: 'cloakroom', theme: 'storage', w: 5, kind: 'optional',
          items: [
            X('hooks', -1.8, -3, 'Coat hooks', 'note', 'Thirty hooks, thirty small coats. One coat is far too long for a child, and its sleeves have been tucked in.'),
            D('trunk', 1.8, 2.6),
          ],
          furn: [['shelf', 2.2, 0, 0.5, 4, 2]] },
        { id: 'classroom_a', theme: 'office', w: 5,
          items: [
            X('bellrota', -1.8, -3, 'Bell rota', 'note', 'Chalked on the board: the house bells ring in a fixed order, blue then red. The remaining two rings are on the board in the next classroom.'),
            S('lamp', 1.8, -3), D('desk', 1.8, 2.6),
          ],
          furn: [['desk', 0, -2.5, 2, 1, 0.8], ['desk', -1, 0.5, 0.8, 0.6, 0.7], ['desk', 1, 0.5, 0.8, 0.6, 0.7]] },
      ],
      s: [
        { id: 'gym', theme: 'utility', w: 16, atm: true,
          items: [
            X('rope', -6, 3, 'Climbing rope', 'note', 'A climbing rope hangs from the rafters. The lowest knot is a metre off the floor, and its fibres are cut, not worn.'),
            S('lamp', 6, 3), D('crate', -6, -3),
          ],
          furn: [['box', 0, 0, 2, 1, 1], ['mat', 4, 1, 2.4, 1.6, 0.2]] },
      ],
    },
    {
      n: [
        { id: 'classroom_b', theme: 'records', w: 8,
          items: [
            X('assembly', -3, -3, 'Assembly board', 'note', 'The assembly bells finish with yellow, then green. The first two rings are on the board in the room at the foot of the stairs.'),
            X('roll', 3, -3, 'Class roll', 'book', 'Roll call for the second floor lists a south-east room that appears in the margin as F2-S1, period nine. The register gives no teacher\'s name.'),
            S('lamp', 3.4, 3), D('desk', -3, 3),
          ],
          furn: [['desk', 0, -2.5, 2, 1, 0.8], ['desk', -2, 0, 0.8, 0.6, 0.7], ['desk', 2, 0, 0.8, 0.6, 0.7]] },
        { id: 'library', theme: 'archive', w: 8,
          items: [
            BK('register', -3, -3, 'Room register', 'Eight rooms are written for the second floor, in a column. The building plan shows seven. The missing one is the last, south-east, the one nearest the stairs.'),
            X('globe', 3, 2.6, 'Globe', 'note', 'A globe with the same coastline on both sides. When it spins, there is a faint click where the sea meets itself.'),
            D('desk', 0, -3),
          ],
          furn: [['shelf', -3.4, 0, 0.5, 5, 2.2], ['shelf', 3.4, 0, 0.5, 5, 2.2]] },
      ],
      s: [
        { id: 'staffroom', theme: 'study', w: 8,
          items: [
            X('rope_note', -3.4, 0, 'Pinned notice', 'note', 'Four bell pulls hang on the wall, each a different colour. The notice says: the bells must be rung the way the classrooms say, or the house will keep the children.'),
            D('pigeonholes', 3, -3),
          ],
          furn: [['table', 0, 0, 2.4, 1.2, 0.8]] },
        { id: 'decoy', theme: 'extra', w: 8, kind: 'decoy', mutable: true,
          inconsistency: { kind: 'clock-runs-fast', detail: 'The wall clock gains minutes while you watch; the room itself matches its Blueprint exactly.', interactable: 'decoy_clock' },
          items: [
            DC('clock', -3, 3, 'Wall clock', 'clock', 'The clock gains a minute while you watch. The lamp is warm, the calendar is wrong, and the room is exactly as drawn. It is strange, but it proves nothing.'),
            D('cabinet', 3, -3), S('lamp', 3, 3),
          ],
          furn: [['table', 0, 0, 1.6, 1, 0.8], ['chair', 1.4, 0, 0.5, 0.5, 0.9]] },
      ],
    },
    {
      n: [
        { id: 'dorm', theme: 'bedroom', w: 8,
          items: [
            X('beds', -3, -3, 'Numbered beds', 'note', 'Beds are numbered one to eight along the wall, but the iron frame between six and seven is bolted down, painted over and never used.'),
            X('trunk', 3, 2.6, 'Boarders\' trunk', 'note', 'A trunk with a name painted over in white. The sums of the boarders are chalked on the lid, each one carried, never added.'),
            S('lamp', 3.4, -3), D('locker', -3, 3),
          ],
          furn: [['bed', -2.5, -2, 1, 2.2, 0.6], ['bed', 0, -2, 1, 2.2, 0.6], ['bed', 2.5, -2, 1, 2.2, 0.6]] },
        { id: 'infirmary', theme: 'infirmary', w: 8, kind: 'optional',
          items: [
            X('thermometer', 3, -3, 'Thermometer', 'note', 'Glass thermometer in a glass of water. The mercury sits at ninety-nine degrees, though the room is cold enough to see breath.'),
            D('cabinet', -3, 3),
          ],
          furn: [['cot', -2, -2, 0.9, 2, 0.5]] },
      ],
      s: [
        { id: 'extra', theme: 'extra', w: 8, kind: 'extra', bp: 'absent', mutable: false,
          anomaly: { kind: 'absent-from-blueprint' },
          items: [
            CF('slate', -3, 3, 'Chalk slate', 'note', 'Today\'s lesson is written in a child\'s hand, though the room has no desks. The sill dust is untouched, yet the window opens onto the inside of a wall.'),
            KM('cupboard', 3, -3, 'Turn the key'),
            X('inkwell', 2.4, 2.6, 'Inkwell', 'note', 'The ink is wet. A drop has fallen on the sill and is still spreading, one slow blot at a time.'),
          ],
          furn: [['table', 0, 0, 1.6, 1, 0.8], ['chair', 1.4, 0, 0.5, 0.5, 0.9]] },
        { id: 'music', theme: 'chapel', w: 8, atm: true,
          items: [
            X('piano', -3, 3, 'Piano', 'note', 'The lid is raised and a sheet of music is on the stand, turned to the last page. Every key is slightly out of tune, in the same direction.'),
            S('lamp', 3, -3),
          ],
          furn: [['piano', -2, 2, 1.8, 1.2, 1.2]] },
      ],
    },
    {
      n: [
        { id: 'headmaster', theme: 'office', w: 16,
          items: [
            X('desk', -5, -3, 'Headmaster\'s desk', 'note', 'The blotter holds one line, written ten times: the bell is not a clock. Under it is a hand-drawn door.'),
            PH('class', 5, -3, 'Class photograph', 'The Census year. Thirty children, each labelled with a number instead of a name. Three numbers at the end of the back row have been scratched off the print.', { lore: true }),
            S('lamp', 3, 3), D('safe', -6, 3),
          ],
          furn: [['desk', -5, -2, 2.4, 1.1, 0.8], ['shelf', 7.6, 0, 0.5, 5, 2]] },
      ],
      s: [
        { id: 'belfry', theme: 'clocks', w: 16, atm: true,
          items: [
            X('bell', -5, 3, 'Bell rope', 'note', 'The rope is frayed halfway up. Someone has tied it off to the rail with a knot only a child would use.'),
            S('lamp', 5, 3),
          ],
          furn: [['grandfather_clock', 6, -2.5, 0.6, 0.5, 2.2]] },
      ],
    },
  ],
  stairs: [{ from: 0, to: 1 }, { from: 1, to: 2 }, { from: 2, to: 3 }],
  clues: [
    { id: 'plan', source: 'entrance_plan', text: 'The school plan shows four second-floor rooms; a bell cord is tied across the south-east corner.' },
    { id: 'roll', source: 'classroom_b_roll', text: 'The roll call lists room F2-S1, south-east, which the plan does not show.' },
    { id: 'register', source: 'library_register', text: 'The room register has eight second-floor rooms; the plan shows seven. The missing one is south-east, by the stairs.' },
    { id: 'beds', source: 'dorm_beds', text: 'The boarders\' beds are numbered one to eight, but one frame between six and seven is bolted down and painted over.' },
  ],
  puzzle: {
    id: 'house_bells', room: 'staffroom', mode: 'sequence', locksStairFrom: 2,
    // Four bell pulls. The one correct order is blue, red, yellow, green.
    inputs: [
      { key: 'pull_red', dx: -2.4, dz: 3, label: 'Pull red bell', states: ['idle', 'rung'] },
      { key: 'pull_blue', dx: -0.8, dz: 3, label: 'Pull blue bell', states: ['idle', 'rung'] },
      { key: 'pull_green', dx: 0.8, dz: 3, label: 'Pull green bell', states: ['idle', 'rung'] },
      { key: 'pull_yellow', dx: 2.4, dz: 3, label: 'Pull yellow bell', states: ['idle', 'rung'] },
    ],
    observe: ['classroom_a_bellrota', 'classroom_b_assembly', 'staffroom_rope_note'],
    solution: [['pull_blue', 'rung'], ['pull_red', 'rung'], ['pull_yellow', 'rung'], ['pull_green', 'rung']],
    onSolve: 'The four bells ring together, and the iron gate above the second-floor stairs lifts into the ceiling.',
    onFail: 'The bell pulls snap out of reach and the bells ring once, flat and wrong.',
  },
  storytelling: [
    { id: 'tied_boots', room: 'entrance', summary: 'Wet boots with tied laces by the door, as though a child planned to return for them.',
      props: [['boots_small_wet', 2.2, 2], ['puddle', 2.2, 2.4], ['umbrella_closed', -2.4, 2]], uses: ['boots'] },
    { id: 'cut_rope', room: 'gym', summary: 'A cut climbing rope and a single shoe in the middle of the floor.',
      props: [['shoe_single', 0, 1], ['rope_cut_end', -6, 2], ['mat_pulled', 4, 1]], uses: ['rope'] },
    { id: 'tucked_coat', room: 'cloakroom', summary: 'A coat too long for a child hangs on a child\'s hook, sleeves tucked in.',
      props: [['coat_tall', -1.8, -2.4], ['coat_small', -0.6, -2.4], ['coat_small', 0.6, -2.4]], uses: ['hooks'] },
    { id: 'empty_bed', room: 'dorm', summary: 'Eight beds and seven made, with one slept in and the covers pulled to the wall.',
      props: [['bed_made', -2.5, -2], ['bed_rumpled', 2.5, -2], ['slippers', 2.5, -0.6]], uses: ['beds', 'trunk'] },
    { id: 'piano_page', room: 'music', summary: 'A piano with the lid up, the last page turned, and a child\'s hat left on the keys.',
      props: [['hat_small', -2, 1.2], ['sheet_music_open', -2, 2.2]], uses: ['piano'] },
    { id: 'knotted_rope', room: 'belfry', summary: 'The bell rope is frayed and tied off with a child\'s knot, and one candle stands burnt on the rail.',
      props: [['candle_burnt', 5, 2.5], ['rope_knotted', -5, 2.4], ['stool', -4, 2.5]], uses: ['bell'] },
  ],
};

// ============================================================================================
// Level 5: the impossible house. Mixed scale, white marble and mirror glass, bleach palette.
// Contains impossible geometry: a looping corridor, floors that grow wider as they rise, and a room
// whose ceiling passes through the floor above (Req 7.7). Contains a Decoy_Room (Req 8.8).
// ============================================================================================
export const LEVEL_5_SPEC = {
  id: 5,
  name: 'The Impossible House',
  paletteIndex: 4,
  hallTheme: 'hall5',
  hallWidth: 4,
  depth: 8,
  style: {
    architecture: 'non-euclidean-estate',
    roomShapes: 'shifting proportions, mixed scale',
    materials: ['white marble', 'mirror glass', 'pale plaster'],
    furnitureSet: 'sterile-surreal',
    impossibility: 4,
    oddities: ['the building is larger on each floor than the floor below it'],
  },
  impossibleFeatures: [
    { type: 'looping-corridor', floor: 0, doorId: 'l5_loop', description: 'Walking west out of the ground floor corridor puts the Player back in the same corridor, further east.' },
    { type: 'growing-footprint', floors: [0, 1, 2], description: 'Each floor projects further than the floor beneath it, hanging in empty air.' },
    { type: 'through-floor-void', roomId: 'l5_well', linkedRoomId: 'l5_well_top', ceilingHeight: 9, description: 'The well on floor one has a nine metre ceiling that passes through the room above it.' },
  ],
  floors: [
    {
      loop: true,
      n: [
        { id: 'foyer', theme: 'lounge', w: 12, start: true,
          items: [
            X('plan', -4, -3.4, 'House plan', 'note', 'The plan draws the first floor with room for two rooms on the south side. A third is sketched in the margin, then rubbed out so hard the paper has a hole.'),
            X('cases', 4, -3.4, 'Five suitcases', 'note', 'Five cases stand in a row. Each tag carries a different name, and every name is written in the same hand.'),
            S('lamp', 2.5, 3.4), D('desk', -5, 3),
          ],
          furn: [['desk', -4, 2.5, 2, 1, 0.8], ['sofa', 3, 0, 3, 1, 0.9]] },
        { id: 'mirrorhall', theme: 'gallery', w: 12, atm: true,
          items: [
            X('mirror', -4, -3.4, 'Long mirror', 'note', 'Your reflection waits a moment before it follows. When it finally moves, it is always just a little too eager.'),
            S('lamp', 4, 3.4),
          ],
          furn: [['bench', 0, 0, 3, 0.6, 0.5]] },
      ],
      s: [
        { id: 'clockwork', theme: 'clocks', w: 12,
          items: [
            X('faces', 5, -3, 'Clock faces', 'note', 'Three clocks side by side, hands free to turn. A brass plate underneath reads: the house is entered, never left. Set them as it is entered.'),
            S('lamp', -5, 3),
          ],
          furn: [['grandfather_clock', -5, -3, 0.6, 0.5, 2.2], ['grandfather_clock', 5, -3, 0.6, 0.5, 2.2]] },
        { id: 'pantry', theme: 'storage', w: 12, kind: 'optional',
          items: [
            X('jars', -4, 3.4, 'Preserve jars', 'note', 'Rows of jars, all dated tomorrow. The labels list contents you would not eat: names, mostly, and a few room numbers.'),
            D('shelf', 4, -3),
          ],
          furn: [['shelf', 5.6, 0, 0.5, 6, 2]] },
      ],
    },
    {
      n: [
        { id: 'well', theme: 'chapel', w: 15, ceilingHeight: 9,
          impossible: { type: 'through-floor-void', linkedRoomId: 'l5_well_top' },
          items: [
            X('echo', -5, -3.4, 'Stone rim', 'note', 'A low stone rim around a drop that should hit the floor of the room below, but does not. A coin thrown in never lands.'),
            S('lamp', 6, 3.4),
          ],
          furn: [['pew', -5, 1, 1.2, 4, 0.9], ['pew', 5, 1, 1.2, 4, 0.9]] },
        { id: 'study', theme: 'study', w: 15,
          items: [
            X('diary', -5, -3.4, 'Resident\'s diary', 'book', 'The diary says the house was entered at six, then at three, then at nine, and that the three clocks must be set left to right in exactly that order.'),
            X('survey', 5, -3.4, 'Survey drawing', 'note', 'A surveyor has drawn the first floor and noted that the south-east room is ten metres wide in life, six on paper. Beside it, in red pencil: this is wrong.'),
            S('lamp', 3, 3.4), D('desk', -6, 3),
          ],
          furn: [['desk', -5, -1, 2.4, 1.1, 0.8], ['shelf', 7, 0, 0.5, 6, 2.2]] },
      ],
      s: [
        { id: 'records', theme: 'records', w: 10,
          items: [
            BK('visits', -3, 3.4, 'Visitor log', 'The log records the house being entered at six, then three, then nine, repeated every night. No exits are recorded, and nobody ever signs out.'),
            X('register', 3, 3.4, 'Room register', 'book', 'The first floor lists three south rooms by number. The register adds a fourth, written in the white of the paper itself, readable only at an angle.'),
            D('filing', 3, -3.4),
          ],
          furn: [['shelf', -4.4, 0, 0.5, 5, 2], ['desk', 1, -1, 2, 1, 0.8]] },
        { id: 'decoy', theme: 'extra', w: 10, kind: 'decoy', mutable: true,
          inconsistency: { kind: 'reflection-lags', detail: 'The mirror reflects a beat late; the room otherwise matches its Blueprint exactly.', interactable: 'decoy_mirror' },
          items: [
            DC('mirror', -3, 3.4, 'Wall mirror', 'note', 'Your reflection is half a second late. The bed is made, and the room is drawn exactly as it is built. Odd, but nothing here is out of place on the plan.'),
            D('wardrobe', 3, -3.4), S('lamp', 3, 3.4),
          ],
          furn: [['bed', 0, -1, 2, 2.2, 0.6], ['chair', 2.5, 1, 0.5, 0.5, 0.9]] },
        { id: 'extra', theme: 'extra', w: 10, kind: 'extra', bp: [0, 0, -4, 0], mutable: false,
          anomaly: { kind: 'misdrawn-bounds', drawnWidth: 6, realWidth: 10 },
          items: [
            CF('mirror', -3, 3.4, 'Door mirror', 'note', 'The reflected door opens onto the foyer, not this corridor. The window shows a sky from a different house, and the light on the sill has no source.'),
            KM('lock', 3, -3.4, 'Turn the key'),
            X('dressing_gown', 0, 3.3, 'Dressing gown', 'note', 'A dressing gown hangs from the door with a name stitched in the collar. You know the name. It is yours.'),
          ],
          furn: [['bed', 0, -1, 2, 2.2, 0.6], ['table', 3, 2, 1.4, 0.8, 0.8]] },
      ],
    },
    {
      n: [
        { id: 'archive', theme: 'archive', w: 18,
          items: [
            X('survey', -6, -3.4, 'Archive survey', 'note', 'The survey measures the south-east room of the first floor at ten metres. The house plan gives six. Whoever drew the plan did not walk the room.'),
            PH('family', 6, -3.4, 'Census portrait', 'An official photograph of a woman alone, stamped COUNTED. Behind her, a door left a crack open, and three small shadows on the floor that the stamp did not count.', { lore: true }),
            S('lamp', 3, 3.4), D('cabinet', -8, 3),
          ],
          furn: [['shelf', -8.6, 0, 0.5, 6, 2.2], ['shelf', 8.6, 0, 0.5, 6, 2.2], ['table', 0, -1, 2.4, 1.2, 0.8]] },
        { id: 'gallery_top', theme: 'gallery', w: 18, kind: 'optional',
          items: [
            X('canvases', -6, -3.4, 'Blank canvases', 'note', 'Row after row of canvases, framed and hung, all blank. Underneath each is a small brass plate with a title and no artist.'),
            S('lamp', 6, 3.4),
          ],
          furn: [['plinth', 0, 0, 1, 1, 1.1]] },
      ],
      s: [
        { id: 'bedroom', theme: 'bedroom', w: 18, atm: true,
          items: [
            X('gowns', -6, 3.4, 'Five dressing gowns', 'note', 'Five dressing gowns hang on five hooks. The fifth hook is lower than the others, and the gown on it is small.'),
            D('wardrobe', 7, -3.4), S('lamp', 0, -3.4),
          ],
          furn: [['bed', -4, -1, 2, 2.2, 0.6], ['bed', 0, -1, 2, 2.2, 0.6], ['bed', 4, -1, 2, 2.2, 0.6]] },
        { id: 'well_top', theme: 'infirmary', w: 18, atm: true, openToBelow: true,
          impossible: { type: 'through-floor-void', linkedRoomId: 'l5_well' },
          items: [
            X('rim', -6, -3.4, 'Brink', 'note', 'A ring of shoes stands at the edge of the drop, laces tucked neatly inside each, as if their wearers had stepped out and kept walking.'),
            S('lamp', 6, 3.4),
          ],
          furn: [['bench', 0, 3, 3, 0.6, 0.5]] },
      ],
    },
  ],
  stairs: [{ from: 0, to: 1 }, { from: 1, to: 2 }],
  clues: [
    { id: 'plan', source: 'foyer_plan', text: 'The house plan has a rubbed-out third south room on the first floor.' },
    { id: 'register', source: 'records_register', text: 'The room register adds a fourth south room on the first floor, in the white of the paper.' },
    { id: 'survey_study', source: 'study_survey', text: 'The south-east first-floor room is ten metres wide, but the plan draws it six.' },
    { id: 'survey_archive', source: 'archive_survey', text: 'A second survey measures the south-east room at ten metres against six on the plan.' },
  ],
  puzzle: {
    id: 'clockwork_hours', room: 'clockwork', mode: 'arrangement', locksStairFrom: 1,
    // Three clock faces, left to right: the house is entered at six, then three, then nine.
    inputs: [
      { key: 'clock_left', dx: -4, dz: 3.4, label: 'Turn left clock', states: ['3', '6', '9', '12'] },
      { key: 'clock_middle', dx: 0, dz: 3.4, label: 'Turn middle clock', states: ['3', '6', '9', '12'] },
      { key: 'clock_right', dx: 4, dz: 3.4, label: 'Turn right clock', states: ['3', '6', '9', '12'] },
    ],
    observe: ['study_diary', 'records_visits', 'clockwork_faces'],
    solution: [['clock_left', '6'], ['clock_middle', '3'], ['clock_right', '9']],
    onSolve: 'All three clocks strike at once, and the stair door to the third floor swings out on its own.',
    onFail: 'The clock hands whirl back to twelve and the pendulums stop, all together.',
  },
  storytelling: [
    { id: 'five_names', room: 'foyer', summary: 'Five suitcases lined up with five different name tags, all written by one hand.',
      props: [['suitcase', -1.5, 1], ['suitcase', -0.5, 1], ['suitcase', 0.5, 1], ['suitcase', 1.5, 1], ['suitcase', 2.5, 1]], uses: ['cases'] },
    { id: 'late_reflection', room: 'mirrorhall', summary: 'Chairs set facing the mirror in a row, each with a coat draped over it.',
      props: [['chair_row', -4, 1], ['chair_row', 0, 1], ['chair_row', 4, 1], ['coat_draped', 0, 1.2]], uses: ['mirror'] },
    { id: 'tomorrows_jars', room: 'pantry', summary: 'Jars of preserved names dated tomorrow, with one empty space on the shelf.',
      props: [['jar_row', -2, 3], ['jar_row', 0, 3], ['jar_gap', 2, 3]], uses: ['jars'] },
    { id: 'five_gowns', room: 'bedroom', summary: 'Five dressing gowns on five hooks, with the fifth low and small.',
      props: [['gown_hook', -6, 3], ['gown_hook_low', -5, 3], ['slippers_small', -5, 2.6]], uses: ['gowns'] },
    { id: 'ring_of_shoes', room: 'well_top', summary: 'A ring of shoes at the brink of the drop, with the laces tucked inside.',
      props: [['shoe_ring', -6, -2.6], ['shoe_ring', -5, -2.6], ['shoe_ring', -4, -2.6]], uses: ['rim'] },
    { id: 'blank_gallery', room: 'gallery_top', summary: 'Blank framed canvases, each plated with a title and no artist.',
      props: [['canvas_blank', -6, -3], ['canvas_blank', -2, -3], ['canvas_blank', 2, -3]], uses: ['canvases'] },
  ],
};

export const LEVEL_SPECS = [LEVEL_2_SPEC, LEVEL_3_SPEC, LEVEL_4_SPEC, LEVEL_5_SPEC];
