// The figure of Mother's patrol: tall, robed, faceless, carrying a cold lantern. The lantern's beam is the part that
// matters to the player: it shows exactly where she is looking (the cone js/patrol.js tests against).
//
//   const fig = createPatrolFigure(THREE, { sight });
//   floorGroup.add(fig.group);  fig.update(dt, { x, z, heading, visible, noticing });  fig.dispose()
// Nothing on the figure can be targeted or block a target (userData.isProp / effect).
import { LANTERN_HALF_ANGLE } from '../patrol.js';

export function createPatrolFigure(THREE, { sight = 8 } = {}) {
  const group = new THREE.Group();
  group.userData = { isProp: true, effect: true, patrolFigure: true };
  const robeMat = new THREE.MeshStandardMaterial({ color: 0x15111c, roughness: 0.95 });
  const faceMat = new THREE.MeshStandardMaterial({ color: 0xd9dde6, emissive: 0x6f87a8, emissiveIntensity: 0.35, roughness: 0.4 });
  const brass = new THREE.MeshStandardMaterial({ color: 0x9aa7b5, metalness: 0.6, roughness: 0.35 });
  const glow = new THREE.MeshBasicMaterial({ color: 0xcfe9ff });
  const parts = [];
  const add = (geo, mat, x, y, z, parent = group) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.userData = { isProp: true, effect: true }; parent.add(m); parts.push(m); return m; };

  // a long robe that pools on the floor, narrow at the waist, with sloping shoulders: taller than anyone in the building
  const V = (r, y) => new THREE.Vector2(r, y);
  add(new THREE.LatheGeometry([V(0.0, 0.0), V(0.52, 0.0), V(0.47, 0.08), V(0.36, 0.55), V(0.26, 1.15), V(0.22, 1.55), V(0.28, 1.8), V(0.34, 1.92), V(0.2, 2.04), V(0.1, 2.1), V(0.0, 2.1)], 24), robeMat, 0, 0, 0);
  // a deep hood, drawn up to a point at the back, with a pale blank oval inside it
  add(new THREE.LatheGeometry([V(0.0, 0.0), V(0.19, 0.04), V(0.22, 0.2), V(0.19, 0.36), V(0.1, 0.46), V(0.0, 0.5)], 20), robeMat, 0, 2.0, -0.03).scale.set(1, 1, 1.15);
  add(new THREE.SphereGeometry(0.1, 14, 10), faceMat, 0, 2.2, 0.12).scale.set(0.85, 1.25, 0.45);
  const arm = new THREE.Group(); arm.position.set(0.32, 1.75, 0.1); group.add(arm);
  add(new THREE.CylinderGeometry(0.06, 0.08, 0.7, 10), robeMat, 0, -0.32, 0, arm).rotation.x = -0.5;
  const lantern = new THREE.Group(); lantern.position.set(0, -0.62, 0.32); arm.add(lantern);
  add(new THREE.BoxGeometry(0.14, 0.2, 0.14), brass, 0, 0, 0, lantern);
  add(new THREE.SphereGeometry(0.05, 10, 8), glow, 0, 0, 0, lantern);
  add(new THREE.ConeGeometry(0.1, 0.08, 4), brass, 0, 0.14, 0, lantern).rotation.y = Math.PI / 4;

  const halo = new THREE.PointLight(0xaed6ff, 5, 5, 2);
  lantern.add(halo);
  const beam = new THREE.SpotLight(0xcfe9ff, 40, sight + 2, LANTERN_HALF_ANGLE, 0.35, 1.2);
  beam.position.set(0, 1.6, 0.2);
  beam.castShadow = false;
  group.add(beam);
  const target = new THREE.Object3D(); target.position.set(0, 0.2, sight); group.add(target);
  beam.target = target;
  // The group itself always stays visible: hiding lights would change the scene's light count and force every shader to
  // recompile the moment she appears. Instead the body hides and the lights go to zero.
  const setShown = (on) => { for (const p of parts) p.visible = on; if (!on) { beam.intensity = 0; halo.intensity = 0; } };
  setShown(false);
  group.position.set(0, -50, 0);

  let t = 0;
  return {
    group,
    update(dt, { x, z, heading, visible, noticing = 0 }) {
      setShown(!!visible);
      if (!visible) { group.position.y = -50; return; }
      t += dt;
      group.position.set(x, Math.abs(Math.sin(t * 2.2)) * 0.02, z);
      group.rotation.y = heading;
      arm.rotation.z = Math.sin(t * 2.2) * 0.06;
      lantern.rotation.x = Math.sin(t * 2.2 + 0.6) * 0.15;
      // when she is noticing someone the lantern brightens and the face glows
      beam.intensity = 40 + noticing * 80;
      halo.intensity = 5 + noticing * 6;
      faceMat.emissiveIntensity = 0.35 + noticing * 0.9;
    },
    dispose() {
      group.removeFromParent();
      for (const p of parts) p.geometry.dispose();
      for (const m of [robeMat, faceMat, brass, glow]) m.dispose();
      if (beam.dispose) beam.dispose();
      if (halo.dispose) halo.dispose();
    },
  };
}
