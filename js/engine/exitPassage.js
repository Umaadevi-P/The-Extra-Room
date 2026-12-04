// Exit passage: the physical route beyond a Level exit door (Req 6.5). The registry floor ends at the
// exit door, so this adds a short walkable corridor east of it. Walking to its trigger line counts as
// "walking through the exit". The Level 5 passage is long and ends in daylight: the real escape route
// (Req 11.2). Geometry is added to the Floor group, so disposeFloor() frees it with the Floor.
//
// geometry(): pure (no Three.js). build(): adds meshes and one light to the Floor group and extends its colliders.
import * as THREE from 'three';
import { WALL_HEIGHT } from '../levelRegistry.js';

export const PASSAGE_HALF_WIDTH = 0.8;
export const PASSAGE_LENGTH = 6;
export const FINAL_PASSAGE_LENGTH = 18;
export const EXIT_TRIGGER_DISTANCE = 2.5;   // metres beyond the door for an ordinary Level exit
export const FINAL_END_MARGIN = 1.2;        // the ending starts this far before the end of the final passage
export const FINAL_OPEN_DISTANCE = 1.2;     // metres beyond the door at which the final exit counts as opened

/** Pure: passage layout for an exit door definition ({ segment: {a, b} }). */
export function passageGeometry(doorDef, final = false) {
  const { a, b } = doorDef.segment;
  const x0 = a.x;
  const zc = (a.z + b.z) / 2;
  const length = final ? FINAL_PASSAGE_LENGTH : PASSAGE_LENGTH;
  const x1 = x0 + length;
  const zN = zc - PASSAGE_HALF_WIDTH, zS = zc + PASSAGE_HALF_WIDTH;
  return {
    x0, x1, zc, length, final,
    walkable: { minX: x0, minZ: zN, maxX: x1, maxZ: zS },
    walls: [
      { a: { x: x0, z: zN }, b: { x: x1, z: zN }, height: WALL_HEIGHT },
      { a: { x: x0, z: zS }, b: { x: x1, z: zS }, height: WALL_HEIGHT },
      { a: { x: x1, z: zN }, b: { x: x1, z: zS }, height: WALL_HEIGHT },
    ],
    triggerX: final ? x1 - FINAL_END_MARGIN : x0 + EXIT_TRIGGER_DISTANCE,
    openX: x0 + FINAL_OPEN_DISTANCE,
    /** Real route the Player walks, as waypoints (metres, y up), starting at the door. */
    route: [
      { x: x0, y: 0, z: zc },
      { x: x0 + length * 0.5, y: 0, z: zc },
      { x: x1 - FINAL_END_MARGIN, y: 0, z: zc },
    ],
  };
}

/** Add the passage to `floorGroup` and extend `colliders`. Returns the pure geometry. */
export function buildExitPassage(floorGroup, colliders, doorDef, final = false) {
  const g = passageGeometry(doorDef, final);
  const group = new THREE.Group();
  group.name = 'exitPassage';
  const wallMat = new THREE.MeshStandardMaterial({ color: final ? 0xb9b4a8 : 0x4a4038, roughness: 0.9 });
  const floorMat = new THREE.MeshStandardMaterial({ color: final ? 0x8a8478 : 0x2e2822, roughness: 0.85 });
  const len = g.length, w = PASSAGE_HALF_WIDTH * 2, cx = g.x0 + len / 2;

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(len, w), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, 0, g.zc);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(len, w), wallMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(cx, WALL_HEIGHT, g.zc);
  group.add(floor, ceiling);

  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(len, WALL_HEIGHT, 0.2), wallMat);
    wall.position.set(cx, WALL_HEIGHT / 2, g.zc + side * (PASSAGE_HALF_WIDTH + 0.1));
    group.add(wall);
  }

  const end = new THREE.Mesh(
    new THREE.PlaneGeometry(w, WALL_HEIGHT),
    final ? new THREE.MeshBasicMaterial({ color: 0xfff4d6 }) : wallMat,
  );
  end.rotation.y = -Math.PI / 2;
  end.position.set(g.x1 - 0.01, WALL_HEIGHT / 2, g.zc);
  group.add(end);

  const light = new THREE.PointLight(final ? 0xfff0d0 : 0xffd9a0, final ? 18 : 8, final ? 24 : 10, 2);
  light.position.set(final ? g.x1 - 3 : cx, WALL_HEIGHT - 0.4, g.zc);
  light.userData = { exitPassage: true };
  group.add(light);

  group.userData = { exitPassage: true };
  floorGroup.add(group);

  colliders.walls.push(...g.walls.map((s) => ({ a: { ...s.a }, b: { ...s.b }, height: s.height })));
  colliders.walkable.push({ ...g.walkable });
  colliders.surfaces.push({ ...g.walkable, y: 0 });
  return g;
}
