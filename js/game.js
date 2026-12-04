// Game controller (first-person build): loads Floors from the level registry, runs controls + collision +
// room tracking each frame, handles staircase transitions, and runs the five-Level flow: Puzzles, Keys,
// Blueprint, Level exits, the final escape and ending, save/restore (Req 6.5, 6.10, 17.1, 17.2, 19.6, 20.4, 20.6).
import * as THREE from 'three';
import { EYE_HEIGHT, DRAW_CALL_CAP } from './engine/renderer.js';
import { createFirstPersonControls } from './engine/firstPersonControls.js';
import { resolveMove, isWalkable } from './engine/collision.js';
import { buildFloor, disposeFloor } from './engine/buildingGeometry.js';
import { headingToYaw, findRoomAt, staircaseAt, landingFor } from './engine/floorNavigation.js';
import { getLevel, getFloor, WALL_HEIGHT } from './levelRegistry.js';
import {
  createInitialState, useStaircase, markRoomExplored, advanceLevel, completeObjective, MAX_LEVEL,
  applyLockdown, returnToLevel, useHint, markLeft, recordMisled, addFinding, STRIKE_LIMIT, applyCounted, addPlayTime,
} from './progressionManager.js';
import { readTell, surveyRoom, resolveClaim, reshuffleFloor, holdsStill, CLAIM_WINDOW_MS } from './claims.js';
import { CLAIM_TEXT, isCandidate } from './tells.js';
import { factsFor, factText, encodeFact, witnessScore, whoPointsAt, LEAVE_SCORE } from './witness.js';
import { hintFor } from './hints.js';
import { showLockdown, costLine } from './lockdown.js';
import { requiredObjectivesFor, applyRestoredExitLocks } from './levelFlow.js';
import { createInteraction } from './engine/interaction.js';
import { createInteractables } from './engine/interactables.js';
import { createHud } from './ui/hud.js';
import { createExaminationView } from './ui/examinationView.js';
import { createBlueprintView } from './ui/blueprintView.js';
import { createNotebookView } from './ui/notebookView.js';
import { createNotebookHost } from './ui/notebookHost.js';
import { createBriefingView } from './ui/briefingView.js';
import { buildCase, briefingFor, tipFor, planSeenId, briefedId, tipId } from './caseFile.js';
import { createExtraRoomFlow } from './engine/extraRoomFlow.js';
import { createLevelPuzzles, bindProgression, routeInteraction } from './puzzleEngine.js';
import { save, keyCount } from './saveSystem.js';
import { finalExitStatus, openFinalExit, showEndingScreen } from './ending.js';
import { buildExitPassage } from './engine/exitPassage.js';
import { createLightingSystem } from './engine/lighting.js';
import { createEffects } from './engine/effects.js';
import { createAnomalyEngine } from './anomalyEngine.js';
import { createCharacter, updateCharacter } from './characters.js';
import { buildInspectObject } from './engine/objectMeshes.js';
import { createInspectStage } from './engine/inspectStage.js';
import { drawPortrait, drawPerson } from './portraits.js';
import { drawStoryPhoto } from './photo.js';
import { tellCue, musicMood, isQuietAt } from './audioLogic.js';
import { createPatrol, patrolRuleFor, floorInfoFrom } from './patrol.js';
import { createPatrolFigure } from './engine/patrolFigure.js';
import { MOTHER, LEVEL_BEATS } from './data/story.js';
import { showArrival } from './ui/arrivalCard.js';
import { objectKindFor } from './data/objectCatalogue.js';
import { THEMES } from './data/themes.js';
import { OCCUPANTS } from './data/story.js';

/**
 * @param {{renderer: object, canvas: HTMLCanvasElement, savedState?: object|null, storage?: Storage}} opts
 * `renderer` comes from createRenderer(). `savedState` is a parsed ProgressionState to continue from.
 * Emits events on `game.events`:
 *   'floorloaded' { levelId, floorIndex }, 'levelentered' { levelId }, 'roomentered' { roomId },
 *   'staircaserejected' { staircaseId, reason }, 'examine' { kind, id, def, target },
 *   'sound' { name, info }, 'ending' (final exit walked), 'endingchoice' { choice: 'title'|'newGame' }.
 */
export { requiredObjectivesFor, applyRestoredExitLocks };

export function createGame({ renderer, canvas, savedState = null, storage, audio = null, settings = null } = {}) {
  const events = new EventTarget();
  let state = savedState ? applyRestoredExitLocks(savedState) : null;
  let level = getLevel(state ? state.currentLevel : 1);
  if (!level) throw new Error(`unknown level ${state ? state.currentLevel : 1}`);
  if (!state) state = createInitialState(level.startFloor, level.startPosition);

  let floorGroup = null;
  let colliders = null;
  let floorDef = null;
  let lastValid = { x: 0, y: 0, z: 0 };
  let currentRoomId = null;
  let blockedStair = null;          // staircase id whose rejection was already reported while standing in its zone
  let lastStairId = null;           // staircase just used: ignored until the Player leaves its zone
  let examineHandler = null;
  let interactionBlocked = false;   // true while an overlay (Examination_View) is open
  let extraRoomFlow = null;
  let puzzles = new Map();
  let passage = null;               // exit passage geometry on the exit Floor, else null
  let exitDoorDef = null;
  let finalOpened = false;
  let ending = false;
  let exitRejected = false;
  let disposed = false;

  const sound = (name, info) => events.dispatchEvent(new CustomEvent('sound', { detail: { name, info } }));
  const hud = createHud();
  hud.show();

  // ---- polish systems: lighting, effects, audio, anomalies, characters ----
  const lighting = createLightingSystem({ THREE, quality: renderer.getQuality() });
  const effects = createEffects({ THREE, quality: renderer.getQuality() });
  let anomaly = null;
  let characters = [];              // { group, def }
  let floorLights = [];             // PointLights of the current Floor (placeholders added by buildFloor)
  let shadowLight = null;           // the single light allowed to cast shadows (keeps draw calls under the cap)
  let shadowTimer = 0;
  let overCap = 0;                  // consecutive frames above the draw-call cap
  let shadowsDegraded = false;
  let clock = 0;
  const lightOff = new Map();       // light -> { base } for lights an anomaly switched off
  const anomalyBulbs = new Map();   // light -> bulb mesh
  let glitchUntil = 0;
  let lastAnomalyCheck = 0;
  const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const glitchEl = document.createElement('div');
  glitchEl.setAttribute('aria-hidden', 'true');
  glitchEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:4;opacity:0;mix-blend-mode:screen;' +
    'background:repeating-linear-gradient(0deg,rgba(255,255,255,0.08) 0 2px,rgba(0,0,0,0) 2px 4px)';
  (canvas.parentNode || document.body).appendChild(glitchEl);

  // ---- persistence ----
  function syncPlayerPos() {
    const p = renderer.camera.position;
    state.playerPos = { x: p.x, y: 0, z: p.z, heading: controls.state.yaw - Math.PI };
  }
  /** Store the Progression_State (Key collected, Staircase unlocked, Level entered, Puzzle solved). */
  function saveNow() {
    try { syncPlayerPos(); return save(state, storage); } catch { return false; }
  }
  const onPageHide = () => saveNow();
  window.addEventListener('pagehide', onPageHide);

  // ---- overlays ----
  const capitalise = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
  const refreshNotebookDot = () => { if (notebookView) hud.setNotebookDot(notebookView.hasNew()); };

  // The examination view shows the real object, turning on a small 3D stage, or a person's portrait.
  // Returns a cleanup function, or false to keep the line drawing (no WebGL for a second canvas, say).
  let inspectStage = null;
  const inspectFaces = new Map();
  function renderExamArt(def, el) {
    const occ = def.dialogueId && OCCUPANTS[def.dialogueId];
    if (occ) {
      const c = document.createElement('canvas');
      c.width = 520; c.height = 760; c.className = 'ex-portrait';
      try { drawPortrait(c, occ.style, 0, occ.mood || 'neutral', !!occ.ai); } catch { return false; }
      el.textContent = ''; el.appendChild(c);
      return () => c.remove();
    }
    const obj = buildInspectObject(THREE, def, { texCache: inspectFaces });
    if (!obj) return false;
    if (!inspectStage) inspectStage = createInspectStage(THREE, { width: 520, height: 520 });
    if (!inspectStage) return false;
    el.textContent = ''; el.appendChild(inspectStage.canvas);
    inspectStage.show(obj);
    return () => { if (inspectStage) inspectStage.clear(); };
  }

  const examView = createExaminationView(null, {
    getState: () => state,
    setState: (s) => { state = s; refreshNotebookDot(); },
    /** Where and what a pinned notebook entry is about: the Level, the Floor, the room's kind and the Level's own clue text. */
    /** What a person says about the rooms. Each claim is a fact the player can check; it may be wrong or a lie. */
    getWitness: (def, occ) => (state.left && state.left[def.dialogueId] ? [] : factsFor(level, state, def.dialogueId).facts.map((f, k) => ({
      speaker: occ.name, text: factText(level, f), head: 'About the rooms', fact: encodeFact(f), index: 100 + k,
    }))),
    renderArt: (def, el) => renderExamArt(def, el),
    renderPhoto: (def, el) => {
      const c = document.createElement('canvas');
      c.width = 620; c.height = 720; c.className = 'ex-photo';
      let back = false;
      const draw = () => drawStoryPhoto(c, def.storyPhoto, back);
      if (!draw()) return null;
      el.textContent = ''; el.appendChild(c);
      const flip = () => { back = !back; c.classList.add('turning'); setTimeout(() => { draw(); c.classList.remove('turning'); }, 140); sound('paper'); };
      c.addEventListener('click', flip);
      return { cleanup: () => c.remove(), flip };
    },
    getContext: (def) => {
      const room = floorDef && floorDef.rooms.find((r) => (r.interactables || []).some((i) => i.id === def.id));
      const clue = def.clueId ? (level.clues || []).find((c) => c.id === def.clueId) : null;
      return { levelId: level.id, floorIndex: state.currentFloor, title: room ? capitalise(room.theme) : 'Clue', clueText: clue ? clue.text : null };
    },
    onOpen: () => {
      interactionBlocked = true;
      controls.setPaused(true);
      if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    },
    onClose: () => {
      interactionBlocked = false;
      controls.resume();
      extraRoomFlow.onExamineClosed();   // reaction plays in the visible world; the Player is never moved (Req 10.8)
    },
  });

  // Blueprint: movement is paused while it is open; it cannot open over another overlay (Req 12.1, 12.2).
  const blueprint = createBlueprintView(null, {
    getState: () => { syncPlayerPos(); return state; },
    setState: (s) => { state = s; saveNow(); },
    getLevel: () => level,
    renderer,
    sound,
    canOpen: () => !examView.isOpen() && !ending && !controls.state.paused,
    onOpen: () => {
      controls.setPaused(true);
      state = completeObjective(state, planSeenId(level.id));
      if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();   // free the mouse for tabs and marks
      hud.hide();                                   // the plan has the whole screen; the survey must not show the HUD on top
    },
    onClose: () => { hud.show(); if (!ending) controls.resume(); },
  });

  // Notebook (N): the detective's pad. Like the examination view it pauses movement and frees the pointer.
  // `force` lets the pause menu's Notebook button open it while the game is already paused.
  const notebookView = createNotebookView({
    host: createNotebookHost({
      getState: () => state,
      setState: (s) => { state = s; saveNow(); },
      getLevel: () => level,
      audio,
      toast: (text) => hud.showTip(text, 4000),
      onChange: refreshNotebookDot,
      openBriefing: () => { notebookView.close({ silent: true }); briefingView.open({ force: true }); },
    }),
    canOpen: (force) => !examView.isOpen() && !blueprint.isOpen() && !briefingView.isOpen() && !ending && (force || !controls.state.paused),
    onOpen: () => {
      interactionBlocked = true;
      controls.setPaused(true);
      if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    },
    onClose: () => {
      interactionBlocked = false;
      if (!ending) controls.resume();
      refreshNotebookDot();
    },
  });
  hud.onNotebook(() => notebookView.open());
  refreshNotebookDot();

  // Briefing card (B): what this Level is, what is wrong with it, and what helps. Shown once when a Level begins.
  const briefingView = createBriefingView({
    getBriefing: () => briefingFor(level, state),
    canOpen: (force) => !examView.isOpen() && !blueprint.isOpen() && !notebookView.isOpen() && !ending && (force || !controls.state.paused),
    onOpen: () => {
      interactionBlocked = true;
      controls.setPaused(true);
      if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    },
    onClose: () => {
      interactionBlocked = false;
      if (!ending) controls.resume();
      hud.peekCase(9000);                         // the checklist shows itself once the briefing is out of the way
    },
  });

  let arrivalCard = null;
  /** Show the briefing the first time the player is in a Level (later visits use B). */
  function briefIfNew() {
    if (state.completedObjectives.has(briefedId(level.id))) return;
    state = completeObjective(state, briefedId(level.id));
    // the arrival card first (a short title sequence), then the case briefing
    const beat = LEVEL_BEATS[level.id];
    const reduce = !!(settings && settings.get().reduceMotion);
    const openBrief = () => setTimeout(() => { if (!disposed) briefingView.open({ force: true }); }, 60);
    if (!beat) { openBrief(); return; }
    controls.setPaused(true);                         // the briefing that follows hands control back when it closes
    arrivalCard = showArrival({ levelId: level.id, beat, reduceMotion: reduce, onDone: () => { arrivalCard = null; openBrief(); } });
  }

  // The case: checklist, one-line objective and (Level 1) one-off tips, all worked out from the progression state.
  function refreshCase() {
    if (!level) return;
    const strict = !!(settings && settings.get().strict);          // strict mode: no checklist, objective line or tips
    hud.setStrict(strict);
    const c = buildCase(level, state);
    hud.setCase(c.steps);
    hud.setMemories(c.memories);
    hud.setObjective(c.objective);
    if (strict || overlayOpen() || ending || lockdownActive) return;
    const tip = tipFor(level, state, c.current);
    if (tip) { hud.showTip(tip, 8000); state = completeObjective(state, tipId(level.id, c.current.id)); }
  }
  let caseTimer = 0;

  // ---- the deduction game: tells, surveys, claims, strikes, lockdown, hints and witnesses ----
  let pendingClaim = null;            // { id, t }: the first press of E on a claim plaque, waiting for the second
  let lockdownActive = false;
  let lockdownView = null;
  const surveyMem = new Map();        // roomId -> { set, left }: has this room been surveyed, and has the player left since
  const forcedMoves = new Set();      // rooms to rearrange once nobody is looking

  const refreshStrikes = () => hud.setStrikes(state.strikes || 0, STRIKE_LIMIT);
  const say = (text, ms = 7000) => hud.showTip(text, ms);
  /** Play a cue that carries information, and caption it when sound captions are on. */
  const cueSound = (c) => {
    if (!c) return;
    sound('cue', { cue: c.cue });
    if (!settings || settings.get().subtitles !== false) hud.caption(c.caption);
  };

  /** Move up to `per` things in each room, out of the player's sight. Returns how many moved. */
  function moveThings(roomIds, per = 2) {
    let moved = 0;
    updateFrustum();
    for (const id of roomIds) {
      let done = 0;
      for (let attempt = 0; attempt < 6 && done < per; attempt++) {
        const c = getCandidates(id);
        if (!c || !c.props.length) break;
        const prop = c.props[Math.floor(Math.random() * c.props.length)];
        const a = Math.random() * Math.PI * 2;
        if (applyAnomalyChange({ roomId: id, type: 'prop', targetId: prop.id, dx: Math.cos(a) * 0.5, dz: Math.sin(a) * 0.5 })) { done++; moved++; }
      }
    }
    return moved;
  }

  /** The player has stepped out of a room: a room that does not hold still, and was surveyed, will have moved when they return. */
  function onRoomLeft(roomId) {
    const mem = surveyMem.get(roomId);
    if (!mem || !mem.set) return;
    mem.left = true;
    if (!holdsStill(level, state, roomId)) forcedMoves.add(roomId);
  }

  /** Someone whose word keeps being wrong walks away. */
  function checkWitnesses() {
    for (const id of Object.keys(state.journal.met)) {
      if (state.left[id] || witnessScore(state, id) > LEAVE_SCORE) continue;
      state = markLeft(state, id);
      const gone = characters.filter((c) => c.def.dialogueId === id);
      gone.forEach((c) => c.group.removeFromParent());
      characters = characters.filter((c) => c.def.dialogueId !== id);
      const occ = OCCUPANTS[id];
      say(`${occ ? occ.name.split(' ')[0] : 'Someone'} has had enough of you and walks away.`);
    }
  }

  function handleTell(def) {
    const r = readTell(level, state, def);
    if (!r.ok) return;
    state = r.state;
    cueSound(tellCue(def.tell, r.present));
    examView.open({ ...def, observation: r.text });
    refreshCase();
    checkWitnesses();
  }

  function handleClaim(def) {
    const now = performance.now();
    if (!pendingClaim || pendingClaim.id !== def.id || now - pendingClaim.t > CLAIM_WINDOW_MS) {
      pendingClaim = { id: def.id, t: now };
      say(CLAIM_TEXT.warn, 6500);
      return;
    }
    pendingClaim = null;
    const res = resolveClaim(level, state, def.claimRoom);
    if (res.result === 'right') {
      examView.open({ ...def, observation: CLAIM_TEXT.right });
      extraRoomFlow.onExamine(def);
      return;
    }
    wrongClaim(def.claimRoom, res);
  }

  /** A wrong claim: a strike, a rearranged floor, and at the third strike a lockdown. */
  function wrongClaim(roomId, res) {
    const pointedHere = whoPointsAt(level, state, roomId);        // people whose word led here
    state = recordMisled(res.state, pointedHere);
    state = { ...state, stats: { ...(state.stats || {}), wrongClaims: ((state.stats && state.stats.wrongClaims) || 0) + 1 } };
    const rs = reshuffleFloor(level, state, state.currentFloor, currentRoomId);
    state = rs.state;
    const moved = moveThings(rs.shuffle, 2);
    for (const id of rs.forgotten) surveyMem.delete(id);
    triggerGlitch({ durationMs: 900 });
    sound('wrongClaim', { strikes: res.strikes });
    refreshStrikes();
    say(`${CLAIM_TEXT.wrong} Strike ${res.strikes} of ${STRIKE_LIMIT}.${moved ? ' The floor rearranges.' : ''}`, 8000);
    checkWitnesses();
    saveNow();
    if (res.lockdown) startLockdown();
    refreshCase();
  }

  function survey() {
    if (!currentRoomId) return;
    const r = surveyRoom(level, state, currentRoomId, surveyMem.get(currentRoomId));
    if (r.mem) surveyMem.set(currentRoomId, r.mem);
    state = r.state;
    if (r.recorded) cueSound(tellCue('still', !!r.present));
    say(r.message, 8000);
    refreshCase();
    checkWitnesses();
  }

  function askHint() {
    const r = useHint(state, level.id);
    if (!r.ok) { say('You have no hints left.', 4000); return; }
    const text = hintFor(level, r.stage);
    state = addFinding(r.state, { id: `hint:${level.id}:${(r.state.hintsUsed[level.id] || 0)}`, title: `Hint ${r.stage}`, text, type: 'hint' });
    say(`Hint: ${text} (${state.hintsLeft} left)`, 12000);
    refreshNotebookDot();
    saveNow();
  }

  /** The way back down to the Level before: it leads to the Level's exit, which is open. */
  function handlePassage(def) {
    const to = def.passage && def.passage.toLevel, prev = getLevel(to);
    if (!prev) return;
    const door = getFloor(prev, prev.exit.floorIndex).doors.find((d) => d.id === prev.exit.doorId);
    const z = (door.segment.a.z + door.segment.b.z) / 2, x = door.segment.a.x - 3;
    const spawn = { x, z, heading: -Math.PI / 2 };
    const r = returnToLevel(state, to, prev.exit.floorIndex, { x, y: 0, z, heading: spawn.heading });
    if (!r.ok) return;
    state = r.state;
    surveyMem.clear(); forcedMoves.clear(); pendingClaim = null;
    enterLevel(prev, prev.exit.floorIndex, spawn);
    say(`Back on Level ${to}. Its exit is behind you.`, 5000);
  }

  /** Strike three: Mother finds the player, the building takes back the latest key, and its reset puts them back at a start. */
  function startLockdown() {
    if (lockdownActive) return;
    lockdownActive = true;
    const result = applyLockdown(state, getLevel);               // worked out now, applied when the cinematic ends
    interactionBlocked = true;
    controls.setPaused(true);
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    lockdownView = showLockdown({
      info: { lostKey: result.lostKey, hintsLost: result.hintsLost }, audio,
      onDone: () => finishLockdown(result),
    });
  }
  function finishLockdown(result) {
    lockdownView = null;
    if (disposed) return;
    state = result.state;
    surveyMem.clear(); forcedMoves.clear(); pendingClaim = null;
    const target = getLevel(result.toLevel);
    enterLevel(target, target.startFloor, target.startPosition);
    lockdownActive = false;
    interactionBlocked = false;
    refreshStrikes();
    controls.resume();
    say(costLine({ lostKey: result.lostKey, hintsLost: result.hintsLost }), 10000);
  }

  const onGameKey = (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target && e.target.tagName === 'INPUT')) return;
    if (controls.state.paused || overlayOpen() || ending || lockdownActive || interactionBlocked) return;
    if (e.code === 'KeyR') survey();
    else if (e.code === 'KeyH') askHint();
  };
  window.addEventListener('keydown', onGameKey);
  // ---- per-Level wiring (Extra_Room flow and Puzzles) ----
  function setStateSaving(next) {
    const keysBefore = keyCount(state);
    state = next;
    if (keyCount(state) !== keysBefore) saveNow();   // Key collected (Req 17.1)
  }

  function createFlow() {
    return createExtraRoomFlow({
      level,
      getState: () => state,
      setState: setStateSaving,
      getFloorGroup: () => floorGroup,
      getFloorDef: () => floorDef,
      getColliders: () => colliders,
      hud: { ...hud, setObjective: () => refreshCase() },   // the case file owns the objective line
      hooks: { playSound: sound, setLightScale: (f) => { hemi.intensity = HEMI_BASE * f; } },
    });
  }

  /** A puzzle input shows its state on the object: a dial's needle, a clock's hand, a bell pull's tassel. */
  function showInputState(puzzleId, interactableId, value) {
    if (!floorGroup) return;
    const p = (level.puzzles || []).find((x) => x.id === puzzleId);
    const input = p && p.inputs.find((i) => i.interactableId === interactableId);
    if (!input) return;
    floorGroup.traverse((o) => {
      if (o.userData && o.userData.interactableId === interactableId && typeof o.userData.setState === 'function') {
        o.userData.setState(Math.max(0, input.states.indexOf(value)), input.states.length);
      }
    });
  }

  function createPuzzles() {
    const map = createLevelPuzzles(level, {
      listeners: {
        input: ({ puzzleId, interactableId, value }) => { showInputState(puzzleId, interactableId, value); hud.showMessage(`Set to ${value}.`); },
        reset: ({ puzzleId, inputs }) => { for (const [id, v] of Object.entries(inputs || {})) showInputState(puzzleId, id, v); },
        wrong: ({ feedback }) => { sound('puzzleWrong'); if (feedback) hud.showMessage(feedback); },
        solved: ({ puzzleId, feedback }) => { sound('puzzleSolved', { puzzleId }); if (feedback) hud.showMessage(feedback); },
      },
    });
    for (const engine of map.values()) {
      bindProgression(engine, { getState: () => state, setState: (s) => { state = s; }, storage });  // saves on solve
      if (state.completedObjectives.has(engine.def.id)) engine.markSolved();                           // restored from a save
    }
    return map;
  }

  examineHandler = (payload) => {
    const def = payload.def || { id: payload.id, type: payload.kind };
    if (lockdownActive) return;
    if (def.type === 'tell' && def.tell) { handleTell(def); return; }
    if (def.type === 'claim') { handleClaim(def); return; }
    if (def.type === 'passage') { handlePassage(def); return; }
    sound(def.reveal || def.storyPhoto ? 'memory' : 'handle', { kind: objectKindFor(def) });
    if (def.reveal || def.storyPhoto) revealUntil = clock + 12;          // the score swells for a moment
    examView.open(def);
    if (def.reveal || def.storyPhoto) refreshCase();
    // Extra_Room confirmation / Decoy_Room inconclusive result (Req 8.7, 8.9). Ordinary objects are ignored.
    extraRoomFlow.onExamine(def);
  };

  const interactables = createInteractables({
    getColliders: () => colliders,
    getFloorGroup: () => floorGroup,
    getFloorDef: () => floorDef,
    getPlayerPos: () => renderer.camera.position,
    hooks: {
      playSound: sound,
      message: (text) => hud.showMessage(text),
      puzzleInput: (id) => routeInteraction(puzzles, id) !== null,
      examine: (payload) => {
        events.dispatchEvent(new CustomEvent('examine', { detail: payload }));
        if (examineHandler) examineHandler(payload);
      },
    },
  });

  const interaction = createInteraction({
    raycaster: new THREE.Raycaster(),
    camera: renderer.camera,
    isEnabled: () => controls.state.locked && !controls.state.paused && !interactionBlocked && !blueprint.isOpen() && !ending,
  });
  interactables.registerAll(interaction);

  function hudTarget(t) {
    if (!t) return null;
    const prompt = interactables.describe(t);
    return prompt ? { prompt, type: t.userData.type, isProp: t.isProp, object: t.object } : null;
  }
  interaction.on('targetchange', ({ target }) => hud.setTarget(hudTarget(target)));

  const HEMI_BASE = 0.55;
  const hemi = new THREE.HemisphereLight(0xfff1dc, 0x3a2a44, HEMI_BASE);
  renderer.scene.add(hemi);

  const controls = createFirstPersonControls({
    camera: renderer.camera,
    canvas,
    onFrame: renderer.onFrame,
    eyeHeight: EYE_HEIGHT,
    resolveMove: (pos, delta) => {
      const r = resolveMove({ x: pos.x, y: 0, z: pos.z }, delta, colliders, lastValid);
      lastValid = r;
      return { x: r.x, z: r.z };
    },
  });

  // ---- polish helpers ----
  const camPos = () => renderer.camera.position;
  const roomOfId = (id) => (floorDef ? floorDef.rooms.find((r) => r.id === id) : null);

  /** Only the light nearest the Player (in the current room when possible) casts a shadow, so shadow passes
   *  stay within the draw-call cap. Exactly one shadow light at a time, so shaders are not recompiled. */
  function applyShadowBudget(force = false) {
    const on = !shadowsDegraded && lighting.shadowsEnabled() && renderer.getQuality() !== 'low';
    let best = null;
    if (on && floorLights.length) {
      const p = camPos();
      let pool = floorLights.filter((l) => l.userData.roomId === currentRoomId);
      if (!pool.length) pool = floorLights;
      let bd = Infinity;
      for (const l of pool) {
        const d = (l.position.x - p.x) ** 2 + (l.position.z - p.z) ** 2;
        if (d < bd) { bd = d; best = l; }
      }
    }
    if (!force && best === shadowLight) return;
    for (const l of floorLights) {
      const want = l === best;
      if (want) {
        l.shadow.mapSize.set(512, 512);
        l.shadow.bias = -0.002;
        l.shadow.camera.near = 0.2;
        l.shadow.camera.far = 16;
      } else if (l.shadow && l.shadow.map) {
        l.shadow.map.dispose();
        l.shadow.map = null;
      }
      l.castShadow = want;
    }
    shadowLight = best;
  }

  function floorEmitters() {
    const out = [];
    const humRooms = new Set();
    for (const l of floorLights) {
      const id = l.userData.roomId;
      if (humRooms.has(id) || humRooms.size >= 8) continue;
      humRooms.add(id);
      out.push({ id: `hum:${id}`, kind: 'hum', x: l.position.x, y: l.position.y, z: l.position.z });
    }
    for (const f of floorDef.furniture) {
      if (!/clock/.test(f.kind)) continue;
      const r = f.footprint;
      out.push({ id: `clock:${f.id}`, kind: 'clock', x: (r.x0 + r.x1) / 2, y: 1.2, z: (r.z0 + r.z1) / 2 });
    }
    return out;
  }

  function placeCharacters() {
    characters = [];
    for (const room of floorDef.rooms) {
      for (const def of room.interactables || []) {
        if (!def.dialogueId || (state.left && state.left[def.dialogueId])) continue;   // someone who walked away stays gone
        const occ = OCCUPANTS[def.dialogueId];
        const g = createCharacter({ id: def.dialogueId, style: occ ? occ.style : {}, mood: occ && occ.mood, ai: occ && occ.ai }, { drawPerson });
        const b = room.bounds;
        const p = def.position || { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 };
        g.position.set(p.x, 0, p.z);
        g.rotation.y = Math.atan2((b.x0 + b.x1) / 2 - p.x, (b.z0 + b.z1) / 2 - p.z);
        Object.assign(g.userData, { interactableId: def.id, roomId: room.id, type: def.type || 'character', isProp: false });
        floorGroup.traverse((o) => { if (o.isMesh && o.userData && o.userData.interactableId === def.id) o.visible = false; });  // the character replaces the marker
        floorGroup.add(g);
        characters.push({ group: g, def });
      }
    }
  }
  interaction.registerHandler('character', (target) => {
    let def = null;
    for (const room of floorDef.rooms) for (const d of room.interactables || []) if (d.id === target.id) def = { ...d, roomId: room.id };
    const payload = { kind: 'examine', id: target.id, def, target };
    events.dispatchEvent(new CustomEvent('examine', { detail: payload }));
    if (examineHandler) examineHandler(payload);
  });

  /** Free everything the polish systems created for the Floor being released (lights, particles, audio sources). */
  function releaseFloorSystems() {
    effects.dispose();
    lighting.detachFloor();
    if (audio) audio.setEmitters([]);
    for (const c of characters) c.group.removeFromParent();
    characters = [];
    floorLights = [];
    shadowLight = null;
    lightOff.clear();
    anomalyBulbs.clear();
    anomaly = null;
    if (patrolFigure) { patrolFigure.dispose(); patrolFigure = null; }
    if (patrol) { patrolCarry = patrol.state === 'idle' ? null : 20; }   // walking away mid-patrol gives a short breather
    patrol = null;
    hud.setNoticing(0);
  }

  // ---- Mother's patrol (js/patrol.js): announced, fair, never the end of the game ----
  let patrol = null;                // Mother's patrol on this Floor, or null on Levels without one
  let patrolFigure = null;
  let patrolCarry = null;           // seconds left before the next patrol, carried between Floors of one Level
  let patrolLevel = null;
  let patrolDim = 1;                // current light scale applied by the patrol (1 = untouched)
  function setupPatrol() {
    const rule = patrolRuleFor(level.id);
    const info = rule ? floorInfoFrom(floorDef) : null;
    if (!rule || !info) return;
    if (patrolLevel !== level.id) { patrolCarry = null; patrolLevel = level.id; }   // a new Level starts its own clock
    const first = patrolCarry !== null ? patrolCarry : rule.firstAfter;
    patrol = createPatrol({ ...rule, firstAfter: first }, info);
    patrolCarry = null;
    patrolFigure = createPatrolFigure(THREE, { sight: rule.sight });
    floorGroup.add(patrolFigure.group);
    for (const l of floorLights) l.userData.patrolBase = l.intensity;
  }
  /** Where "the start of the Floor" is when she counts you and you have no hint to pay with. */
  function floorStart() {
    if (state.currentFloor === (level.startFloor || 0)) return { ...level.startPosition };
    const s = level.staircases.find((x) => x.destFloor === state.currentFloor) || level.staircases.find((x) => x.sourceFloor === state.currentFloor);
    return s ? { ...(s.destFloor === state.currentFloor ? s.landingB : s.landingA) } : fallbackSpawn(state.currentFloor);
  }
  function updatePatrol(dt) {
    if (!patrol) return;
    const paused = controls.state.paused || overlayOpen() || lockdownActive || !!ending || interactionBlocked;
    const p = camPos();
    for (const ev of patrol.update(dt, { player: { x: p.x, z: p.z }, paused })) {
      if (ev.type === 'warning') {
        say(`MOTHER: ${MOTHER.patrol[0]}`, 5000);
        sound('patrolNear', { position: { x: ev.from.x, y: 1.6, z: ev.from.z } });
        if (!settings || settings.get().subtitles !== false) hud.caption('[slow steps at the end of the corridor, and the lights stutter]', 5000);
      } else if (ev.type === 'enter') {
        if (patrol.blackout) sound('blackout');
      } else if (ev.type === 'notice') {
        if (!settings || settings.get().subtitles !== false) hud.caption('[the lantern swings towards you]', 2500);
      } else if (ev.type === 'caught') {
        const r = applyCounted(state);
        state = r.state;
        sound('patrolCaught');
        triggerGlitch({ durationMs: 1100 });
        if (r.cost === 'moved') { placePlayer(floorStart()); currentRoomId = null; trackRoom(); }
        say(r.cost === 'hint' ? `MOTHER: ${MOTHER.patrol[1]} She counted you. It cost a hint (${state.hintsLeft} left).` : 'She counted you. You wake at the start of the floor. Nothing is lost.', 8000);
        saveNow();
      } else if (ev.type === 'leave') {
        hud.caption('', 1);
      }
    }
    const pos = patrol.position;
    patrolFigure.update(dt, { x: pos.x, z: pos.z, heading: patrol.heading, visible: patrol.state === 'walking' || patrol.state === 'leaving', noticing: patrol.noticing });
    hud.setNoticing(patrol.noticing);
    // the lights: a stutter while she approaches, and on Level 4 the floor goes almost dark while she walks
    let want = 1;
    if (patrol.state === 'warning') want = 0.55 + 0.45 * Math.abs(Math.sin(clock * 9) * Math.sin(clock * 3.1));
    else if (patrol.state === 'walking') want = patrol.blackout ? 0.12 : 0.6;
    if (want !== 1 || patrolDim !== 1) {
      for (const l of floorLights) if (!lightOff.has(l) && l.userData.patrolBase !== undefined) l.intensity = l.userData.patrolBase * want;
      hemi.intensity = HEMI_BASE * (0.35 + 0.65 * want);
      patrolDim = want;
    }
  }

  // anomaly engine wiring
  const frustum = new THREE.Frustum();
  const projView = new THREE.Matrix4();
  const roomBox = new THREE.Box3();
  const tmpV = new THREE.Vector3();
  function updateFrustum() {
    const cam = renderer.camera;
    cam.updateMatrixWorld();
    projView.multiplyMatrices(cam.projectionMatrix, tmpM.copy(cam.matrixWorld).invert());
    frustum.setFromProjectionMatrix(projView);
  }
  const tmpM = new THREE.Matrix4();
  function isRoomInView(id) {
    const r = roomOfId(id);
    if (!r) return false;
    roomBox.min.set(r.bounds.x0, 0, r.bounds.z0);
    roomBox.max.set(r.bounds.x1, WALL_HEIGHT, r.bounds.z1);
    return frustum.intersectsBox(roomBox);
  }
  const overlayOpen = () => examView.isOpen() || blueprint.isOpen() || notebookView.isOpen() || briefingView.isOpen();
  const inView = (x, y, z) => frustum.containsPoint(tmpV.set(x, y, z));
  const doorMid = (d) => ({ x: (d.segment.a.x + d.segment.b.x) / 2, z: (d.segment.a.z + d.segment.b.z) / 2 });
  const lightId = (l, i) => `${l.userData.roomId}:light:${i}`;
  const roomLights = (roomId) => floorLights.filter((l) => l.userData.roomId === roomId);

  function changeableDoors(roomId) {
    const p = camPos();
    return floorDef.doors.filter((d) => {
      if (d.from !== roomId && d.to !== roomId) return false;
      if (d.portal || (level.exit && level.exit.doorId === d.id)) return false;
      const c = colliders.doors.find((x) => x.id === d.id);
      if (!c || c.locked || (c.state !== 'open' && c.state !== 'closed') || interactables.isDoorMoving(d.id)) return false;
      const m = doorMid(d);
      return Math.hypot(m.x - p.x, m.z - p.z) > 3 && !inView(m.x, 1, m.z);
    });
  }

  function getCandidates(roomId) {
    const room = roomOfId(roomId);
    if (!room || !floorGroup) return null;
    const props = [];
    floorGroup.traverse((o) => {
      const u = o.userData;
      if (!u || u.propId === undefined || u.roomId !== roomId || !o.isMesh) return;
      const def = (room.props || []).find((d) => d.id === u.propId);
      if (!def || def.arrangementId || def.clueId) return;           // keep deduction arrangements intact
      if (inView(o.position.x, o.position.y, o.position.z)) return;
      props.push({ id: u.propId });
    });
    const lights = roomLights(roomId)
      .map((l, i) => ({ l, id: lightId(l, i) }))
      .filter(({ l }) => l.intensity > 0 || lightOff.has(l))
      .map(({ id }) => ({ id }));
    return { props, doors: changeableDoors(roomId).map((d) => ({ id: d.id })), lights };
  }

  function applyAnomalyChange(change) {
    const room = roomOfId(change.roomId);
    if (!room || !floorGroup) return false;
    if (change.type === 'prop') {
      let mesh = null;
      floorGroup.traverse((o) => { if (o.isMesh && o.userData && o.userData.propId === change.targetId) mesh = o; });
      if (!mesh) return false;
      const b = room.bounds, m = 0.4;
      const x = Math.min(b.x1 - m, Math.max(b.x0 + m, mesh.position.x + change.dx));
      const z = Math.min(b.z1 - m, Math.max(b.z0 + m, mesh.position.z + change.dz));
      const blocked = floorDef.furniture.some((f) => x > f.footprint.x0 - 0.2 && x < f.footprint.x1 + 0.2 && z > f.footprint.z0 - 0.2 && z < f.footprint.z1 + 0.2);
      if (blocked || (x === mesh.position.x && z === mesh.position.z)) return false;
      mesh.position.x = x; mesh.position.z = z;      // state only: the registry definition is untouched
      return true;
    }
    if (change.type === 'door') {
      const d = changeableDoors(change.roomId).find((x) => x.id === change.targetId);
      if (!d) return false;
      const c = colliders.doors.find((x) => x.id === d.id);
      let pivot = null;
      floorGroup.traverse((o) => { if (o.userData && o.userData.isDoorPivot && o.userData.doorId === d.id) pivot = o; });
      if (!pivot) return false;
      const open = c.state !== 'open';
      c.state = open ? 'open' : 'closed';
      pivot.userData.state = c.state;
      pivot.rotation.y = open ? pivot.userData.openAngle : 0;   // connections (from/to) are never altered
      return true;
    }
    if (change.type === 'light') {
      const lights = roomLights(change.roomId);
      const idx = lights.findIndex((l, i) => lightId(l, i) === change.targetId);
      if (idx < 0) return false;
      const l = lights[idx];
      const bulb = anomalyBulbs.get(l) || null;
      if (lightOff.has(l)) {
        l.intensity = lightOff.get(l).base;
        lightOff.delete(l);
        if (bulb && bulb.userData.baseColor) bulb.material.color.copy(bulb.userData.baseColor);
      } else {
        lightOff.set(l, { base: l.userData.baseIntensity ?? l.intensity });
        l.intensity = 0;
        if (bulb && bulb.material && bulb.material.color) {
          if (!bulb.userData.baseColor) bulb.userData.baseColor = bulb.material.color.clone();
          bulb.material.color.setRGB(0.15, 0.13, 0.1);
        }
      }
      return true;
    }
    return false;
  }

  function triggerGlitch({ durationMs }) {
    glitchUntil = performance.now() + durationMs;
    glitchEl.style.opacity = '1';
    if (audio && audio.ready) { try { audio.glitch(0.6); } catch { /* audio is optional */ } }
  }
  function updateGlitch() {
    if (!glitchUntil) return;
    if (performance.now() < glitchUntil) {
      canvas.style.filter = 'hue-rotate(35deg) saturate(1.8) contrast(1.25)';
      canvas.style.transform = reduceMotion ? '' : `translate(${(Math.random() - 0.5) * 8}px, ${(Math.random() - 0.5) * 3}px)`;
    } else {
      glitchUntil = 0;
      canvas.style.filter = '';
      canvas.style.transform = '';
      glitchEl.style.opacity = '0';
    }
  }

  function createAnomaly() {
    anomaly = createAnomalyEngine({
      // a room that holds still is never moved (it is listed as 'extra', which the engine leaves alone)
      rooms: floorDef.rooms.filter((r) => !r.corridor).map((r) => ({ id: r.id, kind: isCandidate(r) && holdsStill(level, state, r.id) ? 'extra' : r.kind, mutable: r.mutable })),
      isRoomInView, isOverlayOpen: overlayOpen, getCandidates,
      applyChange: applyAnomalyChange, triggerEffect: triggerGlitch,
    });
  }

  const toneFor = (room) => (room.corridor ? 'corridor' : room.kind === 'extra' ? 'extra' : room.theme);

  const onSound = (e) => {
    if (!audio) return;
    const { name, info } = e.detail;
    let i = info;
    const door = info && info.doorId && floorDef ? floorDef.doors.find((d) => d.id === info.doorId) : null;
    if (door) { const m = doorMid(door); i = { ...info, position: { x: m.x, y: 1.2, z: m.z } }; }
    try { audio.playEvent(name, i); } catch { /* a sound failure must never stop the game */ }
  };
  events.addEventListener('sound', onSound);

  const onQuality = (e) => {
    const q = e.detail;
    shadowsDegraded = false;
    overCap = 0;
    lighting.setQuality(q);
    effects.setQuality(q);
    applyShadowBudget(true);
  };
  renderer.events.addEventListener('qualitychange', onQuality);

  // ---- Floors ----
  /** Spawn used when a requested spawn is not walkable (e.g. a stale saved position). */
  function fallbackSpawn(floorIndex) {
    if (floorIndex === level.startFloor) return level.startPosition;
    const s = (level.staircases || []).find((st) => st.sourceFloor === floorIndex || st.destFloor === floorIndex);
    return s ? landingFor(s, floorIndex) : level.startPosition;
  }

  /** Build and show a Floor, replacing (and disposing) the previous one. Places the Player at `spawn`. */
  function loadFloor(floorIndex, spawn) {
    if (!getFloor(level, floorIndex)) throw new Error(`level ${level.id} has no floor ${floorIndex}`);
    if (floorGroup) {
      releaseFloorSystems();                     // particles, lights and audio sources first, then the geometry
      disposeFloor(floorGroup);                  // frees the previous Floor's (or Level's) geometry, textures and lights
    }
    floorGroup = buildFloor(level, floorIndex);
    floorDef = getFloor(level, floorIndex);
    colliders = floorGroup.userData.colliders;

    lighting.attachFloor(floorGroup, floorDef);
    effects.attachFloor(floorGroup, floorDef, { levelId: level.id });
    floorLights = [];
    const bulbs = [];
    floorGroup.traverse((o) => {
      if (o.isLight && o.userData && o.userData.lightPlaceholder) floorLights.push(o);
      else if (o.isMesh && o.userData && o.userData.lightPlaceholder) bulbs.push(o);
    });
    for (const l of floorLights) {
      const b = bulbs.find((m) => m.userData.roomId === l.userData.roomId && Math.abs(m.position.x - l.position.x) < 1e-3);
      if (b) anomalyBulbs.set(l, b);
    }
    shadowLight = null;
    shadowsDegraded = false;
    overCap = 0;
    applyShadowBudget(true);

    passage = null;
    exitDoorDef = null;
    if (level.exit && level.exit.floorIndex === floorIndex) {
      exitDoorDef = floorDef.doors.find((d) => d.id === level.exit.doorId) || null;
      if (exitDoorDef) passage = buildExitPassage(floorGroup, colliders, exitDoorDef, !!exitDoorDef.finalExit);
    }
    exitRejected = false;
    finalOpened = false;

    renderer.scene.add(floorGroup);
    interaction.setScene(floorGroup);
    interactables.onFloorLoaded();
    placeCharacters();
    if (audio) audio.setEmitters(floorEmitters());
    createAnomaly();
    setupPatrol();
    hud.sync(state);
    refreshStrikes();
    refreshCase();

    state.currentFloor = floorIndex;
    if (!spawn || !isWalkable(spawn.x, spawn.z, colliders)) spawn = fallbackSpawn(floorIndex);
    placePlayer(spawn);
    currentRoomId = null;
    trackRoom();
    extraRoomFlow.onFloorLoaded();
    events.dispatchEvent(new CustomEvent('floorloaded', { detail: { levelId: level.id, floorIndex } }));
  }

  function placePlayer(spawn) {
    renderer.camera.position.set(spawn.x, EYE_HEIGHT, spawn.z);
    controls.setHeading(headingToYaw(spawn.heading), 0);
    lastValid = { x: spawn.x, y: 0, z: spawn.z };
    state.playerPos = { x: spawn.x, y: 0, z: spawn.z, heading: spawn.heading };
  }

  /**
   * Enter `levelDef` on `floorIndex` at `spawn`: rebuild the per-Level systems, load the Floor (which disposes the
   * previous Level's geometry, textures and lights) and save (Level entered, Req 17.1).
   */
  function enterLevel(levelDef, floorIndex, spawn) {
    level = levelDef;
    if (extraRoomFlow) extraRoomFlow.dispose();
    hemi.intensity = HEMI_BASE;
    if (audio) { audio.startLevel(level.id); audio.startMusic(level.id, 'explore'); lastMood = null; }
    extraRoomFlow = createFlow();
    puzzles = createPuzzles();
    blueprint.setLevel(level);
    loadFloor(floorIndex, spawn);
    saveNow();
    briefIfNew();
    events.dispatchEvent(new CustomEvent('levelentered', { detail: { levelId: level.id } }));
  }

  function trackRoom() {
    const p = renderer.camera.position;
    const room = findRoomAt(floorDef, p.x, p.z);
    if (!room || room.id === currentRoomId) return;
    const left = currentRoomId;
    currentRoomId = room.id;
    if (left) onRoomLeft(left);
    const firstVisit = !state.exploredRooms.has(room.id);
    state = markRoomExplored(state, room.id);
    // the first time inside a room the plan leaves out, say what to do there (Levels 1 and 2, unless strict)
    if (firstVisit && isCandidate(room) && level.id <= 2 && !(settings && settings.get().strict)) {
      say('This room is not on the plan. Check what is here, and press R to survey it.', 7000);
    }
    if (audio) audio.enterRoom(toneFor(room));
    if (anomaly) anomaly.enterRoom(room.id);
    applyShadowBudget();
    events.dispatchEvent(new CustomEvent('roomentered', { detail: { roomId: room.id } }));
  }

  function checkStaircase() {
    const p = renderer.camera.position;
    const stair = staircaseAt(level, state.currentFloor, colliders, p.x, p.z);
    if (!stair) { blockedStair = null; lastStairId = null; return; }
    if (stair.id === lastStairId || stair.id === blockedStair) return;
    const res = useStaircase(state, stair);
    if (!res.ok) {
      blockedStair = stair.id;
      events.dispatchEvent(new CustomEvent('staircaserejected', { detail: { staircaseId: stair.id, reason: res.reason } }));
      return;
    }
    state = res.state;
    const dest = state.currentFloor;
    loadFloor(dest, landingFor(stair, dest));
    lastStairId = stair.id;
    saveNow();
  }

  // ---- Level exits and the ending ----
  function checkExit() {
    if (!passage || ending) return;
    const x = renderer.camera.position.x;
    if (x < passage.x0 + 0.2) { exitRejected = false; return; }

    if (passage.final) {
      if (!finalOpened && x >= passage.openX) {
        const r = openFinalExit(state, passage.route);   // unlocked only with all five Keys (Req 11.1, 11.2)
        if (r.opened) finalOpened = true; else hud.showMessage(r.status.prompt);
      }
      if (finalOpened && x >= passage.triggerX) showEnding();
      return;
    }

    if (x < passage.triggerX || exitRejected) return;
    const res = advanceLevel(state, {
      requiredObjectives: requiredObjectivesFor(level),
      exitWalked: true,
      startFloor: (getLevel(level.id + 1) || level).startFloor,
    });
    if (!res.ok || level.id >= MAX_LEVEL) {
      exitRejected = true;                           // keep the Player on this Level (Req 6.6)
      hud.showMessage('The way on is not open yet.');
      return;
    }
    state = res.state;
    const next = getLevel(state.currentLevel);
    enterLevel(next, next.startFloor, next.startPosition);
  }

  function showEnding() {
    ending = true;
    controls.setPaused(true);
    hud.setTarget(null);
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    saveNow();
    events.dispatchEvent(new CustomEvent('ending'));
    if (playTimer > 0) { state = addPlayTime(state, playTimer); playTimer = 0; }
    hud.hide();
    if (patrol) { patrol = null; patrolFigure && patrolFigure.update(0, { visible: false }); }
    showEndingScreen({
      storage,
      state,
      audio,
      onTitle: () => events.dispatchEvent(new CustomEvent('endingchoice', { detail: { choice: 'title' } })),
      onNewGame: () => events.dispatchEvent(new CustomEvent('endingchoice', { detail: { choice: 'newGame' } })),
    });
  }

  /** Level 5 final door: its locked Prompt names the Keys still required (Req 11.3). */
  function updateFinalDoorPrompt() {
    if (!exitDoorDef || !exitDoorDef.finalExit || !colliders) return;
    const door = colliders.doors.find((d) => d.id === exitDoorDef.id);
    if (!door || !door.locked) return;
    door.requirement = finalExitStatus(state).prompt.replace(/^Locked\.\s*/, '');
  }

  let musicTimer = 0, lastMood = null, playTimer = 0, revealUntil = 0;
  function updatePolish(dt) {
    clock += dt;
    lighting.update(dt);
    updatePatrol(dt);
    if (!controls.state.paused && !ending) { playTimer += dt; if (playTimer >= 5) { state = addPlayTime(state, playTimer); playTimer = 0; } }
    for (const [l] of lightOff) l.intensity = 0;          // flicker must not relight an anomaly-darkened lamp
    effects.update(dt);
    for (const c of characters) {
      if (Math.hypot(c.group.position.x - camPos().x, c.group.position.z - camPos().z) < 10) updateCharacter(c.group, clock, { lookAt: camPos() });
    }
    if (audio) {
      const v = controls.getVelocity();
      const room = roomOfId(currentRoomId);
      const pattern = room && THEMES[room.theme] ? THEMES[room.theme].floor[0] : undefined;
      audio.update(dt, { position: camPos(), yaw: controls.state.yaw, speed: controls.state.paused ? 0 : Math.hypot(v.x, v.z), material: pattern, running: controls.state.running });
      // the score follows what is happening: an unmarked room, a patrol, the near-silence windows
      musicTimer += dt;
      if (musicTimer > 0.5) {
        musicTimer = 0;
        const mood = musicMood({ patrol: !!(patrol && patrol.alarmed()), reveal: clock < revealUntil, inExtraCandidate: !!(room && isCandidate(room)), quiet: isQuietAt(level.id, audio.levelTime) });
        if (mood !== lastMood) { lastMood = mood; audio.setMusicMood(mood); }
      }
    }
    shadowTimer += dt;
    if (shadowTimer > 0.5) { shadowTimer = 0; applyShadowBudget(); }
    // Draw-call cap (Req 19.1): if shadows push the previous frame over the cap, drop them.
    const calls = renderer.lastDrawCalls ? renderer.lastDrawCalls() : renderer.gl.info.render.calls;
    overCap = calls > DRAW_CALL_CAP ? overCap + 1 : 0;
    if (overCap >= 10 && !shadowsDegraded) { shadowsDegraded = true; applyShadowBudget(true); }
    if (anomaly && (!controls.state.paused || overlayOpen()) && !ending) {
      const now = performance.now();
      if (now - lastAnomalyCheck > 250) {
        lastAnomalyCheck = now;
        updateFrustum();
        anomaly.update();
      }
    }
    // rooms that do not hold still have moved by the time the player comes back, but never in front of their eyes
    if (forcedMoves.size && !ending) {
      updateFrustum();
      for (const id of [...forcedMoves]) { if (isRoomInView(id)) continue; moveThings([id], 1); forcedMoves.delete(id); }
    }
    updateGlitch();
  }

  const offFrame = renderer.onFrame((dt) => {
    if (!floorGroup || disposed) return;
    updatePolish(dt);
    syncPlayerPos();
    interactables.update(dt);
    extraRoomFlow.update(dt);
    interaction.updateTarget();
    hud.setTarget(hudTarget(interaction.getTarget()));
    trackRoom();
    updateFinalDoorPrompt();
    checkStaircase();
    checkExit();
    caseTimer -= dt;
    if (caseTimer <= 0) { caseTimer = 0.3; refreshCase(); }
  });

  // Start: a new game begins at the Level start; a saved game returns to its saved Floor and position (Req 17.2).
  if (audio) { audio.startLevel(level.id); audio.startMusic(level.id, 'explore'); lastMood = null; }
  extraRoomFlow = createFlow();
  puzzles = createPuzzles();
  blueprint.setLevel(level);
  if (savedState) {
    loadFloor(state.currentFloor, { ...state.playerPos });
  } else {
    loadFloor(level.startFloor, level.startPosition);
    saveNow();
  }
  briefIfNew();
  events.dispatchEvent(new CustomEvent('levelentered', { detail: { levelId: level.id } }));

  return {
    events, controls, blueprint, notebook: notebookView,
    /** Open the notebook (the pause menu passes { force: true } because the game is already paused). */
    openNotebook: (opts) => notebookView.open(opts),
    /** Open the case briefing (the pause menu passes { force: true }). */
    openBriefing: (opts) => briefingView.open(opts),
    get level() { return level; },
    getState: () => state,
    /** For tests and the Level set pieces: 'force' starts the next patrol now; 'state' reports it. */
    debugPatrol: (cmd) => {
      if (!patrol) return 'none';
      if (cmd === 'force') patrol.force();
      return { state: patrol.state, at: patrol.position, noticing: Math.round(patrol.noticing * 100) / 100 };
    },
    getColliders: () => colliders,
    getFloorGroup: () => floorGroup,
    interaction, interactables, hud,
    setExamineHandler(fn) { examineHandler = fn; },
    setInteractionBlocked(on) { interactionBlocked = !!on; },
    loadFloor,
    saveNow,
    dispose() {
      disposed = true;
      offFrame();
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('keydown', onGameKey);
      if (lockdownView) { lockdownView.dispose(); lockdownView = null; }
      controls.dispose();
      interaction.dispose();
      hud.dispose();
      examView.dispose();
      blueprint.dispose();
      notebookView.dispose();
      briefingView.dispose();
      extraRoomFlow.dispose();
      renderer.events.removeEventListener('qualitychange', onQuality);
      events.removeEventListener('sound', onSound);
      releaseFloorSystems();
      if (floorGroup) disposeFloor(floorGroup);
      floorGroup = null;
      canvas.style.filter = '';
      canvas.style.transform = '';
      glitchEl.remove();
      if (inspectStage) { inspectStage.dispose(); inspectStage = null; }
      if (arrivalCard) { const a = arrivalCard; arrivalCard = null; a.element.remove(); }
      renderer.scene.remove(hemi);
      hemi.dispose();
    },
  };
}
