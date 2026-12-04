// Extra_Room flow (Req 8.4, 8.5, 8.7, 8.9, 8.10, 10.3-10.8): wires the pure rules in progressionManager.js to the
// world. Confirming examination -> 2 to 6 s environmental reaction (lights, sound, architecture) -> Key added as
// a mounted mechanism opening -> exit unlocked and objective updated.
//
// Deliberate omissions: no message, glow, marker or colour cue when entering the Extra_Room (8.4, 8.5), no
// dependency on the Blueprint (8.10), and the Player is never moved or locked into place (10.8).
//
// createExtraRoomFlow({ level, getState, setState, getFloorGroup, getFloorDef, getColliders, hud, hooks })
//   hooks.playSound(name, info)   'extraReaction' | 'keyTurn' | 'exitUnlocked'
//   hooks.setLightScale(factor)   optional: scale for lights not in the floor group (e.g. ambient)
import * as THREE from 'three';
import {
  completeExtraRoom, collectKey, isExtraRoomComplete, isKeyCollected, isExitUnlocked, objectiveText,
} from '../progressionManager.js';
import { allRooms } from '../levelRegistry.js';

export const REACTION_MIN_SECONDS = 2;
export const REACTION_MAX_SECONDS = 6;
export const REACTION_SECONDS = 4;

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);

/** Pure: reaction duration clamped to the 2 to 6 second window (Req 10.3). */
export function reactionDuration(seconds = REACTION_SECONDS) {
  return Math.min(REACTION_MAX_SECONDS, Math.max(REACTION_MIN_SECONDS, Number.isFinite(seconds) ? seconds : REACTION_SECONDS));
}

/**
 * Pure: reaction state at elapsed time `t` of `duration` seconds.
 * light: multiplier for room lights (dips and flickers, ends at 1); mechanism: 0..1 opening of the key mount.
 */
export function reactionAt(t, duration = REACTION_SECONDS) {
  const p = clamp01(t / duration);
  const dip = Math.sin(Math.PI * p);                       // 0 -> 1 -> 0
  const flicker = p > 0.1 && p < 0.9 ? 0.12 * Math.sin(t * 38) * dip : 0;
  return {
    progress: p,
    light: 1 - 0.65 * dip + flicker,
    mechanism: smooth(clamp01((p - 0.35) / 0.5)),
    done: p >= 1,
  };
}

/** Pure: find the Level room that holds an Interactable id, or null. */
export function roomOfInteractable(level, interactableId) {
  for (const r of allRooms(level)) if ((r.interactables || []).some((i) => i.id === interactableId)) return r;
  return null;
}

export function createExtraRoomFlow({ level, getState, setState, getFloorGroup, getFloorDef, getColliders, hud, hooks = {} }) {
  const levelId = level.id;
  let pendingStart = false;      // confirmed; reaction starts once the Examination_View closes
  let reaction = null;           // { t, duration }
  let keyMesh = null;

  const sound = (name, info) => { if (hooks.playSound) hooks.playSound(name, info); };
  const group = () => (getFloorGroup ? getFloorGroup() : null);

  function mountMesh() {
    const g = group();
    let found = null;
    if (g && level.key) g.traverse((o) => { if (o.userData && o.userData.interactableId === level.key.mountInteractableId) found = o; });
    return found;
  }

  function setObjective() {
    if (hud && hud.setObjective) hud.setObjective(objectiveText(getState(), levelId, level));
  }

  function scaleLights(f) {
    const g = group();
    if (g) g.traverse((o) => {
      if (!o.isLight) return;
      if (o.userData.erBase === undefined) o.userData.erBase = o.intensity;
      o.intensity = o.userData.erBase * f;
    });
    if (hooks.setLightScale) hooks.setLightScale(f);
  }

  function ensureKeyMesh(open) {
    const m = mountMesh();
    if (!m) return;
    if (!keyMesh) {
      keyMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 0.18, 8),
        new THREE.MeshStandardMaterial({ color: 0xb8923a, metalness: 0.6, roughness: 0.4 }),
      );
      keyMesh.rotation.z = Math.PI / 2;
      keyMesh.userData = { isProp: true, extraRoomKey: true };
    }
    if (keyMesh.parent !== m.parent) m.parent.add(keyMesh);
    keyMesh.position.set(m.position.x, m.position.y + 0.05, m.position.z);
    keyMesh.visible = open > 0;
    if (m.userData.swingPart) m.userData.swingPart.rotation.x = -open * 1.9;   // the box lid lifts on its hinge
    else m.rotation.y = open * Math.PI / 3;                                     // older markers swing as a whole
    keyMesh.position.y = m.position.y + 0.12 + 0.12 * open; // key rises out of the opening mechanism
  }

  function releaseKeyMesh() {
    if (!keyMesh) return;
    if (keyMesh.parent) keyMesh.parent.remove(keyMesh);
    keyMesh.geometry.dispose();
    keyMesh.material.dispose();
    keyMesh = null;
  }

  /** Open the Level exit door(s) in the loaded Floor once the Key is collected (Req 10.6, 10.7). */
  function applyExit() {
    const s = getState();
    if (!isExitUnlocked(s, levelId)) return;
    const fd = getFloorDef();
    const colliders = getColliders();
    if (!fd || !colliders) return;
    const allKeys = s.collectedKeys.every(Boolean);
    for (const d of fd.doors) {
      if (!d.isLevelExit || (d.requiresAllKeys && !allKeys)) continue;
      const c = colliders.doors.find((x) => x.id === d.id);
      if (c) c.locked = false;
      const g = group();
      if (g) g.traverse((o) => { if (o.userData && o.userData.doorId === d.id) o.userData.locked = false; });
    }
  }

  function finish() {
    scaleLights(1);
    const res = collectKey(getState(), levelId);
    if (res.ok) setState(res.state);
    ensureKeyMesh(1);
    if (hud && hud.setKeys) hud.setKeys(getState().collectedKeys);
    sound('keyTurn', { levelId });
    applyExit();
    sound('exitUnlocked', { levelId });
    setObjective();
    reaction = null;
  }

  function start() {
    pendingStart = false;
    if (reaction || isKeyCollected(getState(), levelId)) return;
    reaction = { t: 0, duration: reactionDuration() };
    sound('extraReaction', { levelId, seconds: reaction.duration });
  }

  return {
    /**
     * Call with every examine payload's def. Returns { result: 'confirmed' | 'inconclusive' | null }.
     * Does nothing for ordinary Interactables.
     */
    onExamine(def) {
      if (!def || typeof def.confirmsExtra !== 'boolean') return { result: null };
      const room = roomOfInteractable(level, def.id);
      if (!room) return { result: null };
      const res = completeExtraRoom(getState(), levelId, room);
      if (res.result === 'inconclusive') {
        if (hud && hud.showMessage) hud.showMessage('Inconclusive.');
        return { result: 'inconclusive' };
      }
      if (res.result !== 'confirmed') return { result: null };
      const first = res.state !== getState();
      if (first) setState(res.state);
      if (!isKeyCollected(getState(), levelId)) pendingStart = true;
      setObjective();
      return { result: 'confirmed' };
    },

    /** Call when the Examination_View closes: the reaction plays in the visible world. */
    onExamineClosed() { if (pendingStart) start(); },

    /** Per-frame update. */
    update(dt) {
      if (!reaction) return;
      reaction.t += dt;
      const r = reactionAt(reaction.t, reaction.duration);
      scaleLights(r.light);
      ensureKeyMesh(r.mechanism);
      if (r.done) finish();
    },

    /** Call after a Floor is built or state is restored. */
    onFloorLoaded() {
      keyMesh = null; // old mesh went away with the previous Floor group
      const s = getState();
      if (isExtraRoomComplete(s, levelId) && !isKeyCollected(s, levelId) && !reaction) {
        const res = collectKey(s, levelId); // restored mid-reaction: grant the Key without replaying it
        if (res.ok) setState(res.state);
      }
      if (isKeyCollected(getState(), levelId)) ensureKeyMesh(1);
      applyExit();
      setObjective();
      if (hud && hud.setKeys) hud.setKeys(getState().collectedKeys);
    },

    isReacting: () => !!reaction,
    dispose() { releaseKeyMesh(); reaction = null; },
  };
}
