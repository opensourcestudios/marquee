// The arcade's own floor display: a saucer over the room and a tower of falling blocks. Both are plain shapes built here.
import * as THREE from './three.module.js';
import { Pile, limb } from './kit.js';
import { amb } from './gloss.js';
export function buildToys(L, x, room) {
  if (room !== 'arcade') return { tick() {} };
  const G = new THREE.Group(), p = new Pile(), l = new Pile(); G.userData.move = true; G.position.set(-7.5, 3.05, 12.6); L.g.add(G);
  p.geo(new THREE.LatheGeometry([[0, -0.12], [0.3, -0.12], [0.62, -0.02], [0.66, 0.02], [0.4, 0.12], [0.24, 0.16]].map(a => new THREE.Vector2(...a)), 48), '#d42a3a').geo(new THREE.SphereGeometry(0.24, 30, 14, 0, 6.3, 0, Math.PI / 2), '#8fe8ff', 0, 0.14, 0);
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; l.geo(new THREE.SphereGeometry(0.022, 10, 8), i % 2 ? '#ffe45a' : '#5affd8', Math.cos(a) * 0.6, 0, Math.sin(a) * 0.6); } limb(p, [0, 0.36, 0], [0, 0.75, 0], 0.003, 0.003, '#c8c8d0');
  const m = p.mesh(amb(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 }), 0.5), false), n = l.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), false); m.receiveShadow = n.receiveShadow = false; for (const q of [m, n]) q.matrixAutoUpdate = true; G.add(m, n);
  return { tick(t) { G.rotation.y = t * 0.5; G.position.y = 3.05 + Math.sin(t * 0.9) * 0.04; } };
}
