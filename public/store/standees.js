// Extra displays for the side rooms. Empty in this edition: the film displays on the shop floor are in floor.js and use your own posters.
import * as THREE from './three.module.js';
export function buildStandees({ shop }) { const group = new THREE.Group(); shop.add(group); return { group, tick() {} }; }
