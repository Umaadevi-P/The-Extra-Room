// The living background of the splash and home screen: the Level 1 corridor, lit, with dust and the occasional flicker,
// and a camera that drifts slowly down it and back. It builds the same floor the game does, so the first thing the player
// sees is the place they will walk through. dispose() removes everything so the game can build its own floor.
//
//   const home = createHomeScene({ renderer, reduceMotion });
//   home.setFocus(0..1)   0 = wide and dim (splash), 1 = settled behind the menu
//   home.dispose()
import { buildFloor, disposeFloor } from './buildingGeometry.js';
import { createLightingSystem } from './lighting.js';
import { createEffects } from './effects.js';
import { EYE_HEIGHT } from './renderer.js';
import { getLevel, getFloor } from '../levelRegistry.js';

const PERIOD_S = 110;          // one slow trip down the corridor and back
const SWAY = 0.05;             // metres of sideways drift

/** Camera x along a hall of the given length: eases between near the start and near the far end, never past either. */
export function dollyX(t, x0, x1) {
  const from = x0 + 2.0, to = Math.max(from + 1, x1 - 7);
  const phase = 0.5 - 0.5 * Math.cos((t / PERIOD_S) * Math.PI * 2);   // 0 -> 1 -> 0, eased at both ends
  return from + (to - from) * phase;
}

export function createHomeScene({ renderer, reduceMotion = false } = {}) {
  const { THREE, scene, camera } = renderer;
  const level = getLevel(1);
  const floorIndex = level.startFloor || 0;
  const floorDef = getFloor(level, floorIndex);
  const hall = floorDef.rooms.find((r) => r.corridor);
  const group = buildFloor(level, floorIndex);
  scene.add(group);

  const lighting = createLightingSystem({ THREE, quality: renderer.getQuality(), seed: 7 });
  const effects = createEffects({ THREE, quality: renderer.getQuality(), seed: 7 });
  lighting.attachFloor(group, floorDef);
  effects.attachFloor(group, floorDef, { levelId: 1 });
  // The backdrop is only seen down one corridor: no shadows at all. A shadowed point light renders the floor six times,
  // and the lighting system would give one to every room, well over the draw-call cap on a menu.
  group.traverse((o) => { if (o.isLight) { o.castShadow = false; o.userData.wantsShadow = false; } });

  const hemi = new THREE.HemisphereLight(0xfff1dc, 0x3a2a44, 0.3);
  scene.add(hemi);
  const prevFog = scene.fog;
  scene.fog = new THREE.FogExp2(0x0d0716, 0.06);

  const zc = (hall.bounds.z0 + hall.bounds.z1) / 2;
  const yaw = -Math.PI / 2;             // looking down the corridor, towards +x
  let t = 3;                            // start a little way in, so the first frame is already composed
  let focus = 0;
  let disposed = false;

  const off = renderer.onFrame((dt) => {
    if (disposed) return;
    t += dt;
    lighting.update(dt);
    effects.update(dt);
    const x = dollyX(t, hall.bounds.x0, hall.bounds.x1);
    const sway = reduceMotion ? 0 : Math.sin(t * 0.31) * SWAY;
    const bob = reduceMotion ? 0 : Math.sin(t * 0.47) * 0.015;
    camera.position.set(x, EYE_HEIGHT - 0.12 + bob, zc + sway);
    camera.rotation.set(-0.02, yaw + (reduceMotion ? 0 : Math.sin(t * 0.21) * 0.025), 0);
    // The splash is dimmer and wider; the home screen settles to the readable level.
    hemi.intensity = 0.18 + 0.2 * focus;
    scene.fog.density = 0.075 - 0.025 * focus;
  });

  return {
    setFocus(v) { focus = Math.min(1, Math.max(0, v)); },
    dispose() {
      if (disposed) return;
      disposed = true;
      off();
      effects.dispose();
      lighting.detachFloor();
      disposeFloor(group);
      scene.remove(hemi);
      hemi.dispose();
      scene.fog = prevFog || null;
    },
  };
}
