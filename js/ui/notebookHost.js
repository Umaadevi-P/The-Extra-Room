// Data adapter between the live game and the notebook (js/notebook.js). Pure: no DOM, no three.js, so it runs in Node.
// The notebook reads everything it shows through this object (the interface is documented at the top of notebook.js).
import { deriveBlueprint, layoutBlueprint, areaLedger } from './blueprintData.js';
import { setTrust, STRIKE_LIMIT } from '../progressionManager.js';
import { decodeFact, verdict } from '../witness.js';
import { caseBoard, tellProgress, describeRoom } from '../tells.js';
import { ALL_PHOTOS } from '../data/story.js';

export const PLAN_VIEW = Object.freeze({ width: 900, height: 520, pad: 12 });

const where = (finding) => `Level ${finding.levelId} \u00b7 Floor ${finding.floorIndex + 1}`;

/**
 * @param {{
 *   getState: () => object, setState: (s: object) => void, getLevel: () => object,
 *   audio?: object|null, toast?: (text: string) => void, onChange?: () => void, openBriefing?: () => void
 * }} opts
 */
export function createNotebookHost({ getState, setState, getLevel, audio = null, toast, onChange, openBriefing }) {
  return {
    audio,
    toast: (text) => { if (toast) toast(text); },
    onChange: () => { if (onChange) onChange(); },
    openBriefing: () => { if (openBriefing) openBriefing(); },

    /** Ink is stored per run: the journal's run id changes whenever a new game starts. */
    inkKey: () => getState().journal.runId,

    findings: () => getState().journal.findings.map((f) => ({
      title: f.title, text: f.text, type: f.type, meta: where(f),
    })),

    met: () => Object.keys(getState().journal.met),

    /** What `id` said, oldest first. Keys look like `${levelId}:${id}:${index}`. */
    statements: (id) => Object.entries(getState().journal.answers)
      .map(([key, v]) => { const [lv, who, i] = key.split(':'); return { who, lv: +lv, i: +i, v }; })
      .filter((e) => e.who === id)
      .sort((a, b) => a.lv - b.lv || a.i - b.i)
      .map((e) => {
        // a claim about the rooms is marked with what the player has found out since
        const f = decodeFact(e.v.fact);
        const mark = f ? { verified: ' \u00b7 checked, true', contradicted: ' \u00b7 checked, FALSE', unchecked: ' \u00b7 not checked' }[verdict(getState(), f)] : '';
        return { head: e.v.head, text: e.v.text, meta: `Level ${e.v.levelId}${mark}` };
      }),

    trust: (id) => getState().journal.trust[id],
    setTrust: (id, mark) => setState(setTrust(getState(), id, mark)),

    /** The Case page: every unmarked room against every tell, with what the player has checked so far. */
    caseBoard() {
      const level = getLevel(), s = getState();
      return { ...caseBoard(level, s), progress: tellProgress(level, s), strikes: s.strikes || 0, strikeLimit: STRIKE_LIMIT, levelName: level.name };
    },

    /** The area ledger for the current Level (see blueprintData.areaLedger). */
    ledger: () => { const level = getLevel(); return areaLedger(level, getState(), (id) => describeRoom(level, id)); },

    photoUnlocked: () => getState().completedObjectives.has('photo_found'),
    /** Story photographs found so far, in story order. */
    photos: () => ALL_PHOTOS.filter((p) => getState().completedObjectives.has(`photo:${p.id}`)).map((p) => p.id),
    watchText: () => null,

    /** One traceable plan per floor of the current level: the same drawing as the blueprint, without the player marker. */
    planCount: () => getLevel().floors.length,
    plan(i) {
      const level = getLevel(), fl = level.floors[i];
      if (!fl) return null;
      const bp = deriveBlueprint(level, getState());
      const floor = bp.floors.find((f) => f.floorIndex === fl.floorIndex);
      if (!floor) return null;
      const one = { ...bp, floors: [floor], staircases: bp.staircases.filter((s) => s.sourceFloor === fl.floorIndex || s.destFloor === fl.floorIndex) };
      const lay = layoutBlueprint(one, PLAN_VIEW.width, PLAN_VIEW.height, PLAN_VIEW.pad);
      return { label: `Floor ${fl.floorIndex + 1}`, lines: lay.lines, width: lay.width, height: lay.height };
    },
  };
}
