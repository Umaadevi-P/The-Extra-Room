import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../js/levelRegistry.js';
import {
  createInitialState, addFinding, recordMet, recordStatement, setTrust, recordClue, JOURNAL_MAX_FINDINGS,
} from '../js/progressionManager.js';
import { serialize, parse, load, save, clear, SAVE_KEY, SAVE_VERSION, LEGACY_SAVE_KEYS, SAVE_REASONS } from '../js/saveSystem.js';
import { createNotebookHost } from '../js/ui/notebookHost.js';
import { applyExamination, applyConversation, STATEMENT_HEADS } from '../js/ui/examinationView.js';

const L1 = LEVELS[0];
const fresh = () => createInitialState(L1.startFloor, { y: 0, ...L1.startPosition });
const memStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
};

test('a new run starts with an empty journal and its own run id', () => {
  const a = fresh(), b = fresh();
  assert.deepEqual(a.journal.findings, []);
  assert.deepEqual(a.journal.met, {});
  assert.ok(a.journal.runId.length >= 8);
  assert.notEqual(a.journal.runId, b.journal.runId);
});

test('addFinding pins a note once and never changes earlier states', () => {
  const s0 = fresh();
  const s1 = addFinding(s0, { id: 'clue:a', title: 'Study', text: 'The ledger lists six doors.', levelId: 1, floorIndex: 0 });
  assert.equal(s0.journal.findings.length, 0);
  assert.equal(s1.journal.findings.length, 1);
  assert.equal(addFinding(s1, { id: 'clue:a', title: 'x', text: 'again' }), s1);
  assert.equal(addFinding(s1, { id: '', text: 'no id' }), s1);
  assert.equal(addFinding(s1, { id: 'clue:b', title: 'x' }), s1);
});

test('the journal is capped', () => {
  let s = fresh();
  for (let i = 0; i < JOURNAL_MAX_FINDINGS + 5; i++) s = addFinding(s, { id: `c${i}`, title: 't', text: 'x' });
  assert.equal(s.journal.findings.length, JOURNAL_MAX_FINDINGS);
});

test('people, statements and trust marks are recorded once', () => {
  let s = recordMet(fresh(), 'ines');
  assert.equal(recordMet(s, 'ines'), s);
  s = recordStatement(s, '1:ines:0', { head: 'First words', text: 'Hello.' });
  assert.equal(recordStatement(s, '1:ines:0', { head: 'x', text: 'Other.' }), s);
  s = setTrust(s, 'ines', 'm');
  assert.equal(s.journal.trust.ines, 'm');
  assert.equal(setTrust(s, 'ines', 'm'), s);
  assert.equal(setTrust(s, 'ines', 'bad'), s);
});

test('the journal survives a save and load', () => {
  let s = fresh();
  s = addFinding(s, { id: 'clue:a', title: 'Study', text: 'The ledger lists six doors.', levelId: 1, floorIndex: 0 });
  s = recordMet(s, 'ines');
  s = recordStatement(s, '1:ines:0', { head: 'First words', text: 'Hello.' });
  s = setTrust(s, 'ines', 'h');
  const r = parse(serialize(s));
  assert.ok(r.ok, r.reason);
  assert.deepEqual(r.state.journal, s.journal);
});

test('saves from older versions are not accepted and are discarded with a flag', () => {
  assert.equal(SAVE_VERSION, 3);
  const old = JSON.stringify({ version: 1, state: {} });
  assert.equal(parse(old).reason, SAVE_REASONS.BAD_VERSION);
  const st = memStorage({ [LEGACY_SAVE_KEYS[0]]: old });
  const r = load(st);
  assert.equal(r.ok, false);
  assert.equal(r.legacyDiscarded, true);
  assert.equal(st.getItem(LEGACY_SAVE_KEYS[0]), null);
  assert.equal(load(st).legacyDiscarded, undefined, 'the notice appears only once');
  const st2 = memStorage({ [LEGACY_SAVE_KEYS[1]]: JSON.stringify({ version: 2, state: {} }) });
  assert.equal(load(st2).legacyDiscarded, true, 'version 2 saves are discarded too');
});

test('a v2 save without a valid journal is rejected', () => {
  const raw = JSON.parse(serialize(fresh()));
  delete raw.state.journal;
  assert.equal(parse(JSON.stringify(raw)).reason, SAVE_REASONS.BAD_SHAPE);
  const bad = JSON.parse(serialize(fresh()));
  bad.state.journal.trust = { ines: 'zzz' };
  assert.equal(parse(JSON.stringify(bad)).reason, SAVE_REASONS.BAD_SHAPE);
});

test('save, load and clear round-trip through storage', () => {
  const st = memStorage();
  const s = addFinding(fresh(), { id: 'clue:a', title: 'T', text: 'X', levelId: 1, floorIndex: 0 });
  assert.ok(save(s, st));
  assert.ok(st.getItem(SAVE_KEY));
  const back = load(st);
  assert.ok(back.ok);
  assert.equal(back.state.journal.findings.length, 1);
  clear(st);
  assert.equal(load(st).ok, false);
});

test('examining a clue records it and pins a finding with the Level text', () => {
  const clue = L1.clues[0];
  const def = { id: clue.sourceInteractableId, clueId: clue.id, observation: 'short' };
  const s = applyExamination(fresh(), def, { levelId: 1, floorIndex: 1, title: 'Study', clueText: clue.text });
  assert.ok(s.cluesFound.has(clue.id));
  assert.equal(s.journal.findings.length, 1);
  assert.equal(s.journal.findings[0].text, clue.text);
  assert.equal(s.journal.findings[0].title, 'Study');
  assert.equal(applyExamination(s, def, { levelId: 1, floorIndex: 1 }), s, 'a second look changes nothing');
});

test('an object without a clue leaves the state untouched', () => {
  const s = fresh();
  assert.equal(applyExamination(s, { id: 'lamp' }), s);
});

test('talking to a person records them and what they said', () => {
  const lines = [{ speaker: 'Ines', text: 'Hello.' }, { speaker: 'Ines', text: 'Night nurse.' }];
  const s = applyConversation(fresh(), 'ines', lines, { levelId: 2 });
  assert.deepEqual(Object.keys(s.journal.met), ['ines']);
  assert.equal(s.journal.met.ines.levelId, 2);
  assert.equal(s.journal.answers['2:ines:0'].head, STATEMENT_HEADS[0]);
  assert.equal(s.journal.answers['2:ines:1'].text, 'Night nurse.');
  assert.equal(applyConversation(s, 'ines', lines, { levelId: 2 }), s, 'repeating the conversation changes nothing');
  const more = applyConversation(s, 'ines', [...lines, { speaker: 'Ines', text: 'I saw you.' }], { levelId: 2 });
  assert.equal(Object.keys(more.journal.answers).length, 3, 'a new line is added when more is said');
});

test('the notebook host reads findings, people and statements from the state', () => {
  let state = fresh();
  const host = createNotebookHost({ getState: () => state, setState: (s) => { state = s; }, getLevel: () => L1 });
  assert.deepEqual(host.findings(), []);
  assert.deepEqual(host.met(), []);
  state = addFinding(state, { id: 'clue:a', title: 'Study', text: 'Six doors.', levelId: 1, floorIndex: 1 });
  state = applyConversation(state, 'ines', [{ speaker: 'Ines', text: 'B' }, { speaker: 'Ines', text: 'A' }], { levelId: 1 });
  assert.deepEqual(host.findings(), [{ title: 'Study', text: 'Six doors.', type: 'find', meta: 'Level 1 \u00b7 Floor 2' }]);
  assert.deepEqual(host.met(), ['ines']);
  assert.deepEqual(host.statements('ines').map((x) => x.text), ['B', 'A'], 'statements keep the order they were said');
  assert.deepEqual(host.statements('nobody'), []);
  host.setTrust('ines', 'm');
  assert.equal(host.trust('ines'), 'm');
  assert.equal(host.inkKey(), state.journal.runId);
  assert.equal(host.photoUnlocked(), false);
});

test('the notebook host offers a traceable plan for every floor', () => {
  const state = fresh();
  const host = createNotebookHost({ getState: () => state, setState: () => {}, getLevel: () => L1 });
  assert.equal(host.planCount(), L1.floors.length);
  for (let i = 0; i < host.planCount(); i++) {
    const p = host.plan(i);
    assert.ok(p && p.lines.length > 0, `floor ${i} has lines`);
    assert.equal(p.label, `Floor ${i + 1}`);
    assert.ok(p.width > 0 && p.height > 0);
    for (const l of p.lines) assert.ok([l.x1, l.y1, l.x2, l.y2].every(Number.isFinite));
  }
  assert.equal(host.plan(99), null);
});

test('a traced plan never reveals a room the blueprint leaves out', () => {
  const state = fresh();
  const host = createNotebookHost({ getState: () => state, setState: () => {}, getLevel: () => L1 });
  assert.ok(L1.floors.flatMap((f) => f.rooms).some((r) => !r.onBlueprint), 'Level 1 omits its extra room from the plan');
  L1.floors.forEach((fl, i) => {
    const drawn = fl.rooms.filter((r) => r.onBlueprint).length;
    const walls = host.plan(i).lines.filter((l) => l.kind === 'wall').length;
    assert.equal(walls, drawn * 4, `floor ${i}: four wall lines per room drawn on the blueprint, none for omitted rooms`);
  });
});

test('recordClue is still idempotent', () => {
  const s = recordClue(fresh(), 'c1');
  assert.equal(recordClue(s, 'c1'), s);
});
