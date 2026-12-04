import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVEL_BEATS, ALL_REVEALS, MOTHER, ENDING, PHOTO, PREMISE, PLAYER_NAME } from '../js/data/story.js';
import { PREMISES } from '../js/data/caseText.js';
import { LEVELS } from '../js/levelRegistry.js';

const words = (s) => s.trim().split(/\s+/).length;

test('every level in the registry has a story beat with a matching name', () => {
  assert.equal(LEVELS.length, 5);
  for (const level of LEVELS) {
    const beat = LEVEL_BEATS[level.id];
    assert.ok(beat, `Level ${level.id} has no beat`);
    assert.equal(beat.title, level.name, `Level ${level.id} title differs from the registry name`);
    assert.equal(beat.kicker, `Level ${level.id}`);
    for (const key of ['premise', 'arrival', 'mother']) assert.ok(beat[key] && beat[key].length > 20, `Level ${level.id} ${key} is missing`);
  }
});

test('each level has three reveals and a photograph with a caption', () => {
  for (const [n, beat] of Object.entries(LEVEL_BEATS)) {
    assert.equal(beat.reveals.length, 3, `Level ${n} reveals`);
    assert.ok(beat.photo && beat.photo.id && beat.photo.caption.length > 20, `Level ${n} photo`);
  }
});

test('reveal ids are unique and every reveal fits the 40-word examination view', () => {
  const ids = ALL_REVEALS.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ALL_REVEALS.length, 15);
  for (const r of ALL_REVEALS) {
    assert.ok(words(r.text) <= 40, `${r.id} is ${words(r.text)} words`);
    assert.ok(r.title.length > 2);
  }
});

test('photo ids are unique across levels', () => {
  const ids = Object.values(LEVEL_BEATS).map((b) => b.photo.id);
  assert.equal(new Set(ids).size, 5);
});

test('the briefing premises come from the story and never name a room', () => {
  for (const [n, beat] of Object.entries(LEVEL_BEATS)) assert.equal(PREMISES[n], beat.premise);
  const roomWords = /\b(lounge|kitchen|study|chapel|archive|utility|pharmacy|cloakroom|belfry|pantry)\b/i;
  for (const p of Object.values(PREMISES)) assert.ok(!roomWords.test(p), p);
});

test('no copy from the old rounds and floor-range design survives', () => {
  const everything = JSON.stringify({ LEVEL_BEATS, MOTHER, ENDING, PHOTO, PREMISE });
  assert.ok(!/\bround\b/i.test(everything), 'mentions a "round"');
  assert.ok(!/floors? \d+\s*(to|\u2013|-)\s*\d+/i.test(everything), 'mentions a floor range');
});

test('Mother has lines for every moment, and the ending is a walk out with no choice', () => {
  for (const key of ['strike', 'lockdown', 'patrol', 'slip']) assert.ok(MOTHER[key].length >= 2, key);
  assert.ok(MOTHER.letGo.length > 10);
  assert.ok(ENDING.lines.length >= 4);
  assert.ok(!ENDING.lines.some((l) => /\bchoose|choice|or stay|or leave\b/i.test(l)), 'the ending offers no choice');
  assert.ok(ENDING.lines.some((l) => l.includes(PHOTO.sister)) && ENDING.lines.some((l) => l.includes(PHOTO.brother)));
});

test('the protagonist and the premise are consistent', () => {
  assert.equal(PLAYER_NAME, 'Ari');
  assert.ok(PREMISE.includes('Census'));
});

// ---------------------------------------------------------------- documents and photographs (Task 6)
import { ALL_PHOTOS, DOCUMENTS, FAMILY } from '../js/data/story.js';
import { getStageRule } from '../js/data/clues.js';
import { OBJECT_KINDS } from '../js/data/objectCatalogue.js';
import { applyStory, memoryId, photoId, PHOTO_FOUND } from '../js/ui/examinationView.js';
import { createInitialState } from '../js/progressionManager.js';
import { drawStoryPhoto } from '../js/photo.js';

test('every document has a paper style and a real object to be drawn as', () => {
  for (const r of ALL_REVEALS) {
    assert.ok(['typed', 'hand', 'crayon', 'chalk', 'ledger'].includes(r.style), `${r.id} style ${r.style}`);
    assert.ok(OBJECT_KINDS[r.object], `${r.id} object ${r.object}`);
  }
  assert.equal(Object.keys(DOCUMENTS).length, ALL_REVEALS.length);
});

test('each photograph shows one of its Level\u2019s required tells, has a back and real people', () => {
  assert.equal(ALL_PHOTOS.length, 5);
  for (const p of ALL_PHOTOS) {
    assert.ok(getStageRule(p.level).required.includes(p.tell), `${p.id} shows ${p.tell}`);
    assert.ok(p.back.length >= 2 && p.detail.length > 20, p.id);
    assert.ok(p.people.length >= 1 && p.people.every((who) => FAMILY[who]), p.id);
  }
});

test('reading a document or photograph files it once and remembers it', () => {
  let s = createInitialState();
  const doc = { reveal: 'l1_card', title: 'Birthday card', observation: 'To Ari...' };
  s = applyStory(s, doc, { levelId: 1, floorIndex: 0 });
  s = applyStory(s, doc, { levelId: 1, floorIndex: 0 });
  assert.ok(s.completedObjectives.has(memoryId('l1_card')));
  assert.equal(s.journal.findings.filter((f) => f.type === 'story').length, 1);
  s = applyStory(s, { storyPhoto: 'photo_step' }, { levelId: 1, floorIndex: 0 });
  assert.ok(s.completedObjectives.has(PHOTO_FOUND) && s.completedObjectives.has(photoId('photo_step')));
  assert.equal(s.journal.findings.filter((f) => f.type === 'photo').length, 1);
  const plain = createInitialState();
  assert.equal(applyStory(plain, { title: 'Lamp' }), plain);
});

test('every photograph can be painted, front and back', () => {
  const grad = { addColorStop() {} };
  let calls = 0;
  const ctx = new Proxy({}, {
    get: (t, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => grad : k === 'measureText' ? (s) => ({ width: String(s).length * 14 }) : (k in t ? t[k] : () => { calls++; })),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  const canvas = { width: 620, height: 720, getContext: () => ctx };
  for (const p of ALL_PHOTOS) { assert.ok(drawStoryPhoto(canvas, p.id, false)); assert.ok(drawStoryPhoto(canvas, p.id, true)); }
  assert.equal(drawStoryPhoto(canvas, 'nope'), false);
  assert.ok(calls > 500);
});

// ---------------------------------------------------------------- Tasks 10 and 12
import { memoriesFor, buildCase } from '../js/caseFile.js';
import { canOffer } from '../js/ui/guidance.js';
import { LEVELS as ALL_LEVELS } from '../js/levelRegistry.js';

test('every Level has four family memories, counted as they are found', () => {
  for (const level of ALL_LEVELS) {
    let s = createInitialState();
    assert.deepEqual(memoriesFor(level, s), { n: 0, of: 4 });
    const doc = level.floors.flatMap((f) => f.rooms.flatMap((r) => r.interactables)).find((i) => i.reveal);
    s = applyStory(s, doc, { levelId: level.id, floorIndex: 0 });
    assert.equal(buildCase(level, s).memories.n, 1);
  }
});

test('the low-graphics offer waits for a quiet moment', () => {
  assert.equal(canOffer({ busy: true, secondsPlaying: 60, quality: 'high' }), false);
  assert.equal(canOffer({ busy: false, secondsPlaying: 5, quality: 'high' }), false);
  assert.equal(canOffer({ busy: false, secondsPlaying: 60, quality: 'low' }), false);
  assert.equal(canOffer({ busy: false, secondsPlaying: 60, quality: 'high' }), true);
});
