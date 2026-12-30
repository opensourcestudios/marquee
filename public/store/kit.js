// Building blocks for the video store: merged boxes, rounded shapes, painted signs and generated textures. Everything is made in code.
import * as THREE from './three.module.js';
export const C = h => new THREE.Color(h).convertSRGBToLinear();
import { FONT } from './paint.js'; import { shed, still } from './slim.js'; export { FONT, still };
export const INK = { plum: '#4a1f45', deep: '#241022', gold: '#ffb54a', red: '#e5484d', cream: '#f1e4cc', teal: '#1f6f78' };

// many boxes, one draw call: corners carry their own colour
export class Pile {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; this.at = 0; this.m = new THREE.Matrix4(); }
  sync() { for (const n = this.p.length / 3; this.at < n;) this.i.push(this.at++); } // corners added by hand join up in the order they came
  geo(g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    this.sync(); const q = g, base = this.at, M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z).premultiply(this.m), N = new THREE.Matrix3().getNormalMatrix(M), v = new THREE.Vector3(), c = C(color), P = q.attributes.position, O = q.attributes.normal;
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M); this.p.push(v.x, v.y, v.z); v.fromBufferAttribute(O, i).applyMatrix3(N).normalize(); this.n.push(v.x, v.y, v.z); this.c.push(c.r, c.g, c.b); }
    const I = g.index; if (I) for (let i = 0; i < I.count; i++) this.i.push(base + I.getX(i)); else for (let i = 0; i < P.count; i++) this.i.push(base + i); this.at = base + P.count; return this;
  }
  box(w, h, d, color, x, y, z, rx, ry, rz) { return this.geo(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz); }
  geometry() { // directions fit in a byte each, colours in two, and the lists are dropped once they are packed
    if (this.g) return this.g; this.sync(); const n = this.p.length / 3, N = new Int8Array(n * 4), K = new Uint16Array(n * 4), top = this.c.reduce((a, b) => b > a ? b : a, 1); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { N[i * 4 + k] = Math.max(-127, Math.min(127, Math.round(this.n[i * 3 + k] * 127))); K[i * 4 + k] = Math.max(0, Math.min(65535, Math.round(this.c[i * 3 + k] * 65535))); }
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('color', top > 1 ? new THREE.Float32BufferAttribute(this.c, 3) : new THREE.BufferAttribute(K, 4, true)); g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1)); this.p = this.n = this.c = this.i = Object.freeze([]); return shed(g); }
  mesh(mat, cast = true) {
    const g = this.geometry();     const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; return m;
  }
}
export function rbox(w, h, d, r = 0.05, s = 6) { // a box with soft edges
  const g = new THREE.BoxGeometry(w, h, d, s, s, s), P = g.attributes.position, N = g.attributes.normal, v = new THREE.Vector3(), i = new THREE.Vector3(), e = [w / 2 - r, h / 2 - r, d / 2 - r];
  // push the grid lines toward the edges so the curve gets the detail
  const q = (x, half) => { const t = x / half; return Math.sign(t) * (Math.abs(t) < 0.34 ? half - r : half - r * (1 - Math.min(1, (Math.abs(t) - 0.34) / 0.66))) * (Math.abs(t) < 0.01 ? 0 : 1); };
  for (let k = 0; k < P.count; k++) { v.set(q(P.getX(k), w / 2), q(P.getY(k), h / 2), q(P.getZ(k), d / 2)); i.set(Math.max(-e[0], Math.min(e[0], v.x)), Math.max(-e[1], Math.min(e[1], v.y)), Math.max(-e[2], Math.min(e[2], v.z))); v.sub(i); if (v.lengthSq() < 1e-9) v.fromBufferAttribute(N, k); v.normalize(); N.setXYZ(k, v.x, v.y, v.z); i.addScaledVector(v, r); P.setXYZ(k, i.x, i.y, i.z); }
  return g;
}
// a picture tube and the moulded surround that follows its bowed, rounded glass. Both sit at z = 0 and bulge towards +z
export function crt(w, h, o = {}) { const B = o.bulge ?? 0.02, bow = o.bow ?? 0.036, r = o.round ?? 0.13, W = o.W ?? w + 0.09, H = o.H ?? h + 0.09, front = o.front ?? 0.032, skirt = o.skirt ?? 0, map = (a, c) => [a * w / 2 * (1 - bow * c * c), c * h / 2 * (1 - bow * a * a), B * (1 - a * a * 0.5 - c * c * 0.5)];
  const tube = new THREE.PlaneGeometry(w, h, 28, 22), P = tube.attributes.position; for (let i = 0; i < P.count; i++) P.setXYZ(i, ...map(P.getX(i) / w * 2, P.getY(i) / h * 2));
  const M = 40, sq = []; for (const [ax, ay, bx, by] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) for (let i = 0; i < M; i++) { const t = (1 - Math.cos(i / M * Math.PI)) / 2; sq.push([ax + (bx - ax) * t, ay + (by - ay) * t]); } const soft = (a, c, k) => { const ra = r, rc = r * w / h, x = Math.max(-1 + ra, Math.min(1 - ra, a)), y = Math.max(-1 + rc, Math.min(1 - rc, c)); let u = (a - x) / ra, v = (c - y) / rc; const d = Math.hypot(u, v); if (d > 1) { u /= d; v /= d; } return [(x + u * ra) * k, (y + v * rc) * k]; };
  const rings = [[0, 0.978, 0.0015, 0.2], [0, 0.992, 0.004, 0.34], [0, 1.02, 0.6, 0.62], [0, 1.045, 0.95, 0.9], [0.12, 1.05, 1, 1], [1, 1, 1, 1]], pos = [], uv = [], col = [], idx = [], N = sq.length; if (skirt) rings.push([1, 1, -1, 0.8]); rings.forEach(([out, k, z, sh], j) => { for (let i = 0; i <= N; i++) { const [a, c] = sq[i % N], [sa, sc] = soft(a, c, k), q = map(sa, sc), x = q[0] + (a * W / 2 - q[0]) * out, y = q[1] + (c * H / 2 - q[1]) * out, zz = z < 0 ? -skirt : j < 2 ? q[2] + z : q[2] + (front - q[2]) * z; pos.push(x, y, zz); uv.push(x / W + 0.5, y / H + 0.5); const li = j < 4 ? 1 - Math.max(0, c) * 0.35 * (1 - sh) : 1, s = sh * li; col.push(s, s, s); if (j && i < N) { const p = (j - 1) * (N + 1) + i, n = p + N + 1; idx.push(p, n, p + 1, p + 1, n, n + 1); } } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  return { tube, bezel: g, outline: (k = 1.05, n = 1) => sq.filter((_, i) => i % n === 0).map(([a, c]) => { const [x, y] = map(...soft(a, c, k)); return [x, y]; }) }; }
// small round things need fewer sides: a 1 cm bead does not have to be as smooth as a head
export const facets = (r, u, v) => { const k = r < 0.004 ? 0.4 : r < 0.012 ? 0.5 : r < 0.03 ? 0.65 : r < 0.07 ? 0.82 : 1; return [Math.max(6, Math.round(u * k)), Math.max(4, Math.round(v * k))]; };
export function limb(pile, a, b, r1, r2, color) { // a rounded tube from a to b
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), [u, v] = facets(Math.max(r1, r2), 14, 10), g = new THREE.CylinderGeometry(r2, r1, d.length(), u, 1, true);
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))); const m = A.clone().add(B).multiplyScalar(0.5);
  pile.geo(g, color, m.x, m.y, m.z).geo(new THREE.SphereGeometry(r1, u, v), color, ...a).geo(new THREE.SphereGeometry(r2, u, v), color, ...b);
}
export const ball = (pile, r, color, x, y, z, sx = 1, sy = 1, sz = 1) => { const g = new THREE.SphereGeometry(r, ...facets(r * Math.max(sx, sy, sz), 26, 18)); g.scale(sx, sy, sz); pile.geo(g, color, x, y, z); };

export function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
export function tex(c, o = {}) { const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; if (o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...o.repeat); } return t; }
export const stex = (c, o) => still(tex(c, o)); // painted once and never again, so the canvas can go afterwards
export function fit(x, text, max, size, weight = 700) { x.font = `${weight} ${size}px ${FONT}`; const w = x.measureText(text).width; if (w > max) { size = Math.max(8, Math.min(size - 1, Math.ceil(size * max / w) + 1)); do x.font = `${weight} ${size}px ${FONT}`; while (x.measureText(text).width > max && --size > 8); } return size; }
export const rnd = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

export const carpet = () => canvas(1024, 1024, (x, w) => { // the squiggle carpet every video store and bowling alley had
  x.fillStyle = '#1d2b52'; x.fillRect(0, 0, w, w); const r = rnd(77), cols = ['#c23a6b', '#2fa3a0', '#e8a33d', '#6a4bb0', '#3f63c4'];
  for (let i = 0; i < 84; i++) { const px = r() * w, py = r() * w, a = r() * 6.28, s = 15 + r() * 22, k = i % 4; x.strokeStyle = x.fillStyle = cols[i % 5]; x.lineWidth = 5; x.lineCap = x.lineJoin = 'round';
    for (const ox of [-w, 0, w]) for (const oy of [-w, 0, w]) { if (Math.abs(px + ox - w / 2) > w / 2 + 60 || Math.abs(py + oy - w / 2) > w / 2 + 60) continue; x.save(); x.translate(px + ox, py + oy); x.rotate(a); x.beginPath();
      if (k === 0) { x.moveTo(-s * 1.6, 0); for (let j = 0; j < 4; j++) x.lineTo(-s * 1.6 + (j + 1) * s * 0.8, j % 2 ? 0 : -s * 0.7); x.stroke(); } else if (k === 1) { x.moveTo(-s, 0); x.bezierCurveTo(-s / 2, -s, s / 2, s, s, 0); x.stroke(); } else if (k === 2) { x.moveTo(0, -s * 0.6); x.lineTo(s * 0.55, s * 0.4); x.lineTo(-s * 0.55, s * 0.4); x.closePath(); x.stroke(); } else { x.arc(0, 0, s * 0.24, 0, 7); x.fill(); } x.restore(); } }
  const d = x.getImageData(0, 0, w, w), q = d.data; for (let i = 0; i < q.length; i += 4) { const n = (r() - 0.5) * 34; q[i] += n; q[i + 1] += n; q[i + 2] += n; } x.putImageData(d, 0, 0); });
export const ceiling = () => canvas(512, 512, (x, w) => { x.fillStyle = '#ddd5c9'; x.fillRect(0, 0, w, w); const r = rnd(5); for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(90,75,70,${r() * 0.28})`; x.fillRect(r() * w, r() * w, 1 + r() * 3, 1 + r() * 2); } x.strokeStyle = '#f7f2e8'; x.lineWidth = 26; x.strokeRect(0, 0, w, w); x.strokeStyle = '#8b7f78'; x.lineWidth = 7; x.strokeRect(14, 14, w - 28, w - 28); });
export const tiles = () => canvas(512, 512, (x, w) => { const r = rnd(9); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#e9dcc6' : '#5a2c53'; x.fillRect(i * 128, j * 128, 128, 128); x.strokeStyle = '#00000030'; x.lineWidth = 2; x.strokeRect(i * 128, j * 128, 128, 128); } for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(0,0,0,${r() * 0.12})`; x.fillRect(r() * w, r() * w, 2, 2); } });
export const planks = (a, b, n = 8) => canvas(1024, 1024, (x, w) => { const r = rnd(31), s = w / n; for (let i = 0; i < n; i++) { x.fillStyle = i % 2 ? a : b; x.fillRect(i * s, 0, s, w); for (let k = 0; k < 46; k++) { x.strokeStyle = `rgba(20,8,4,${r() * 0.24})`; x.lineWidth = 1 + r() * 2; const px = i * s + r() * s; x.beginPath(); x.moveTo(px, 0); x.bezierCurveTo(px + r() * 14 - 7, w / 3, px + r() * 14 - 7, w / 1.5, px, w); x.stroke(); } x.fillStyle = '#0b0403'; x.fillRect(i * s, 0, 5, w); } });
export const plaid = () => canvas(256, 256, (x, w) => { x.fillStyle = '#6d3a34'; x.fillRect(0, 0, w, w); for (const [c, p, s] of [['#2c2a3f88', 20, 70], ['#c99a5a66', 120, 14], ['#2c2a3f88', 160, 40], ['#e6d3b055', 225, 6]]) { x.fillStyle = c; x.fillRect(p, 0, s, w); x.fillRect(0, p, w, s); } const r = rnd(3); for (let i = 0; i < 4000; i++) { x.fillStyle = `rgba(${r() > 0.5 ? '255,240,220' : '0,0,0'},.07)`; x.fillRect(r() * w, r() * w, 2, 1); } });
export function sign(text, w, h, o = {}) { // flat painted sign, returned as a mesh of the given size
  const H = o.px || 160, W = Math.min(4096, Math.round(H * w / h)), c = canvas(W, H, x => { x.fillStyle = o.bg || INK.plum; x.fillRect(0, 0, W, H); if (o.edge !== false) { x.fillStyle = o.edge || INK.gold; x.fillRect(0, H - H * 0.07, W, H * 0.07); } x.fillStyle = o.fg || INK.gold; x.textBaseline = 'middle'; x.textAlign = o.align || 'center'; const lines = [].concat(text), n = lines.length; lines.forEach((l, i) => { fit(x, l, W * 0.92, H * (n > 1 ? 0.78 / n : 0.62) * (o.big && !i ? 1.35 : 1)); x.fillText(l, o.align === 'left' ? H * 0.3 : W / 2, H * (n > 1 ? (o.big ? [0.3, 0.7][i] : (i + 0.6) / (n + 0.2)) : 0.49)); }); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), o.glow ? new THREE.MeshBasicMaterial({ map: still(tex(c)), toneMapped: false, transparent: !!o.alpha }) : new THREE.MeshStandardMaterial({ map: still(tex(c)), roughness: 0.55, emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0 })); if (o.two) m.material.side = THREE.DoubleSide; return m;
}
export function free(o) { o.traverse(m => { if (m.geometry) m.geometry.dispose(); for (const k of [].concat(m.material || [])) { if (k.map) k.map.dispose(); k.dispose(); } }); if (o.parent) o.parent.remove(o); }
