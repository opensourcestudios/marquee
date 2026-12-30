// Three plain cars in the car park, built from boxes and cylinders. No make or model.
import * as THREE from './three.module.js';
import { Pile, rbox } from './kit.js';
export const CARS = [{ x: 1.0, z: 8.6, c: '#8a1f2a' }, { x: 6.5, z: 8.6, c: '#2a4a7a' }, { x: 17.2, z: 8.6, c: '#c9c6bd' }];
export function buildCars({ out, block, hits, D }) {
  const group = new THREE.Group(), p = new Pile(), l = new Pile(); out.add(group);
  for (const { x, z: dz, c } of CARS) { const z = D + dz, wheel = (a, b) => { const g = new THREE.CylinderGeometry(0.32, 0.32, 0.2, 26); g.rotateZ(Math.PI / 2); p.geo(g, '#101014', x + a, 0.32, z + b); const h = new THREE.CylinderGeometry(0.18, 0.18, 0.21, 20); h.rotateZ(Math.PI / 2); p.geo(h, '#9a9ca4', x + a, 0.32, z + b); };
    p.geo(rbox(1.74, 0.5, 4.3, 0.16, 5), c, x, 0.62, z).geo(rbox(1.5, 0.52, 2.2, 0.2, 5), '#15171e', x, 1.05, z + 0.2).geo(rbox(1.42, 0.06, 1.7, 0.03, 3), c, x, 1.32, z + 0.2).box(1.6, 0.14, 0.05, '#1a1a20', x, 0.45, z - 2.15); for (const a of [-0.8, 0.8]) for (const b of [-1.35, 1.35]) wheel(a, b);
    for (const a of [-0.62, 0.62]) { l.box(0.3, 0.12, 0.03, '#ffe9c0', x + a, 0.68, z - 2.15); l.box(0.3, 0.1, 0.03, '#a01818', x + a, 0.7, z + 2.15); } block(x - 0.95, x + 0.95, z - 2.25, z + 2.25); }
  group.add(p.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.1 }), false), l.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), false)); void hits;
  return { group, cars: CARS, tick() {} };
}
