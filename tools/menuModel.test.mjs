import { test } from 'node:test';
import assert from 'node:assert/strict';
import { menuItems, continueSummary, chapterList, stepFocus } from '../js/ui/menuModel.js';
import { createInitialState } from '../js/progressionManager.js';
import { normalizeSettings, DEFAULT_SETTINGS } from '../js/ui/settings.js';

const ids = (items) => items.map((i) => i.id);

test('with no save the menu offers Begin, Settings and Credits only', () => {
  assert.deepEqual(ids(menuItems({ hasSave: false })), ['new', 'settings', 'credits']);
  assert.equal(menuItems({ hasSave: false })[0].label, 'Begin');
});

test('with a save the menu leads with Continue and relabels the new game', () => {
  const items = menuItems({ hasSave: true, currentLevel: 1 });
  assert.deepEqual(ids(items), ['continue', 'new', 'settings', 'credits']);
  assert.equal(items[1].label, 'New game');
});

test('Chapters appears only once there is an earlier level to return to', () => {
  assert.ok(!ids(menuItems({ hasSave: true, currentLevel: 1 })).includes('chapters'));
  assert.ok(ids(menuItems({ hasSave: true, currentLevel: 2 })).includes('chapters'));
  assert.ok(!ids(menuItems({ hasSave: false, currentLevel: 4 })).includes('chapters'));
});

test('the prologue entry exists only when the prologue is available', () => {
  assert.ok(!ids(menuItems({ hasPrologue: false })).includes('prologue'));
  assert.ok(ids(menuItems({ hasPrologue: true })).includes('prologue'));
});

test('the continue summary names the level and counts keys', () => {
  const s = createInitialState();
  assert.match(continueSummary(s), /^Level 1 · .+ · 0 of 5 keys$/);
  s.currentLevel = 3;
  s.collectedKeys = [true, true, false, false, false];
  assert.match(continueSummary(s), /^Level 3 · .+ · 2 of 5 keys$/);
  assert.equal(continueSummary(null), '');
});

test('chapters: only reached levels open, statuses follow the save', () => {
  const s = createInitialState();
  s.currentLevel = 3;
  s.completedLevels = new Set([1]);
  s.collectedKeys = [true, false, false, false, false];
  const list = chapterList(s);
  assert.equal(list.length, 5);
  assert.deepEqual(list.map((c) => c.status), ['done', 'revisit', 'current', 'locked', 'locked']);
  assert.deepEqual(list.map((c) => c.open), [true, true, true, false, false]);
  assert.equal(list[0].hasKey, true);
  assert.equal(list[1].hasKey, false);
});

test('chapters with no save: Level 1 is current, everything else locked', () => {
  const list = chapterList(null);
  assert.equal(list[0].status, 'current');
  assert.ok(list.slice(1).every((c) => c.status === 'locked' && !c.open));
});

test('focus wraps in both directions', () => {
  assert.equal(stepFocus(0, -1, 4), 3);
  assert.equal(stepFocus(3, 1, 4), 0);
  assert.equal(stepFocus(1, 1, 4), 2);
  assert.equal(stepFocus(5, 1, 0), 0);
});

test('settings gain reduce-motion and sound-caption options with safe defaults', () => {
  assert.equal(DEFAULT_SETTINGS.reduceMotion, false);
  assert.equal(DEFAULT_SETTINGS.subtitles, true);
  assert.equal(normalizeSettings({}).subtitles, true);
  assert.equal(normalizeSettings({ subtitles: false }).subtitles, false);
  assert.equal(normalizeSettings({ reduceMotion: true }).reduceMotion, true);
  assert.equal(normalizeSettings({ reduceMotion: 'yes' }).reduceMotion, false);
  assert.equal(normalizeSettings(null).headBob, true);
});
