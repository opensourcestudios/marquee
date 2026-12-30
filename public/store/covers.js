// Covers for every title on the shelves. Small ones live in shared sheets; the ones near you are swapped for sharp ones.
import * as THREE from './three.module.js';
import { hue, hsl, sticker } from './paint.js'; import { Atlas } from './slim.js';
const SIZE = 4096, SW = 128, SH = 192, SC = 32, SR = 21, BW = 341, BH = 512, BC = 12, BR = 8;
export const CW = 0.15, CH = 0.225, CD = 0.022;

const four = t => !!(t.q && t.q.res === '4K');
export class Covers {
  constructor(renderer, titles, small) {
    this.r = renderer; this.gl = renderer.getContext(); this.titles = titles; this.at = new Map(titles.map((t, i) => [t.id, i])); this.left = titles.length; this.dirty = new Set(); this.stop = false;
    this.pages = []; this.books = []; for (let p = 0; p * SC * SR < titles.length; p++) { const l = titles.slice(p * SC * SR, (p + 1) * SC * SR), a = new Atlas(renderer, SIZE, SIZE, SW, SH, i => l[i] && hsl(hue(l[i].name), 0.48, 0.24)); this.books.push(a); this.pages.push(a.texture); }
    this.big = small ? null : this.sheet(null); this.cells = Array.from({ length: small ? 0 : BC * BR }, () => ({ id: null, used: 0, ready: false })); this.have = new Map(); this.q = []; this.wait = []; this.busy = 0; this.version = 0;
    this.pad = document.createElement('canvas'); this.px = this.pad.getContext('2d', { willReadFrequently: false });
  }
  sheet(src) { // plain image sheet: row 0 is the top of the picture
    const t = src ? new THREE.CanvasTexture(src) : new THREE.DataTexture(null, SIZE, SIZE, THREE.RGBAFormat); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = Math.min(8, this.r.capabilities.getMaxAnisotropy()); t.needsUpdate = true; this.r.initTexture(t); return t;
  }
  put(sheet, bmp, t, x, y, w, h) {
    this.pad.width = w; this.pad.height = h; this.px.imageSmoothingQuality = 'high'; this.px.drawImage(bmp, 0, 0, w, h); if (four(t)) sticker(this.px, w, h); const gl = this.gl;
    this.r.state.activeTexture(gl.TEXTURE0); this.r.state.bindTexture(gl.TEXTURE_2D, this.r.properties.get(sheet).__webglTexture); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, this.pad); this.dirty.add(sheet);
  }
  mips() { const gl = this.gl; for (const s of this.dirty) { this.r.state.activeTexture(gl.TEXTURE0); this.r.state.bindTexture(gl.TEXTURE_2D, this.r.properties.get(s).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D); } this.dirty.clear(); for (const c of this.wait) c.ready = true; if (this.wait.length) this.version++; this.wait = []; }
  async bitmap(t, w, h) { const r = await fetch('/img/poster/' + t.id); if (!r.ok) return null; return createImageBitmap(await r.blob(), { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); }
  async loadAll(order) { // the whole stock, a few at a time
    const todo = order.filter(t => this.at.has(t.id)); this.left = todo.length; await Promise.all(todo.map(async t => { const i = this.at.get(t.id), k = i % (SC * SR); try { await this.books[Math.floor(i / (SC * SR))].put(k, { url: t.matched ? '/img/poster/' + t.id : null, sticker: four(t), blank: { as: 'film', t: { name: t.name, year: t.year } } }, () => !this.stop); } catch (e) { console.warn(e); } this.left--; }));
  }
  place(t) { const i = this.at.get(t.id), k = i % (SC * SR); return { page: Math.floor(i / (SC * SR)), u: (k % SC * SW + 1) / SIZE, v: (Math.floor(k / SC) * SH + 1) / SIZE }; }
  near(list, now) { // list: titles closest first. Returns which of them have a sharp cover ready
    const want = [...new Set(list)].filter(t => t.matched).slice(0, BC * BR); for (const t of want) { const c = this.have.get(t.id); if (c) c.used = now; }
    this.q = want.filter(t => !this.have.has(t.id)); while (this.busy < 4 && this.q.length) this.pull(this.q.shift(), now);
  }
  async pull(t, now) {
    const c = this.cells.filter(c => c.ready || !c.id || c.bad).sort((a, b) => a.used - b.used)[0]; if (!c || (c.id && c.used === now)) return; if (c.id) this.have.delete(c.id); Object.assign(c, { id: t.id, used: now, ready: false, bad: false }); this.have.set(t.id, c); this.busy++; this.version++;
    try { const b = await this.bitmap(t, BW, BH); if (b && !this.stop) { const i = this.cells.indexOf(c); this.put(this.big, b, t, i % BC * BW, Math.floor(i / BC) * BH, BW, BH); b.close(); this.wait.push(c); } else c.bad = true; } catch { c.bad = true; } finally { this.busy--; if (this.q.length) this.pull(this.q.shift(), now); }
  }
  sharp(t) { const c = this.have.get(t.id); if (!c || !c.ready) return null; const i = this.cells.indexOf(c); return { u: (i % BC * BW + 1) / SIZE, v: (Math.floor(i / BC) * BH + 1) / SIZE }; }
  material(sheet, big) {
    const m = new THREE.MeshStandardMaterial({ color: 0x0b0a0c, roughness: 0.36, metalness: 0, polygonOffset: !!big, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), s = big ? `vec2(${(BW - 2) / SIZE},${(BH - 2) / SIZE})` : `vec2(${(SW - 2) / SIZE},${(SH - 2) / SIZE})`;
    m.onBeforeCompile = o => { o.uniforms.sheet = { value: sheet }; o.vertexShader = 'attribute vec3 cell;attribute vec3 cov;varying vec4 vC;\n' + o.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvC=vec4(cell.xy+cov.xy*${s},cov.z,cell.z);`);
      o.fragmentShader = 'uniform sampler2D sheet;varying vec4 vC;\n' + o.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif(vC.z>.5)diffuseColor.rgb=pow(texture2D(sheet,vC.xy).rgb,vec3(2.2));diffuseColor.rgb*=vC.w;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif(vC.z>.5)totalEmissiveRadiance+=diffuseColor.rgb*.22;'); }; m.customProgramCacheKey = () => 'cover' + !!big; return m;
  }
  dispose() { this.stop = true; for (const a of this.books) a.dispose(); if (this.big) this.big.dispose(); }
  static geometry(frontOnly) {
    const f = new THREE.PlaneGeometry(CW - 0.006, CH - 0.006); f.translate(0, 0, CD / 2 + (frontOnly ? 0.0016 : 0.0008)); const u = f.attributes.uv, cv = []; for (let i = 0; i < 4; i++) cv.push(u.getX(i), 1 - u.getY(i), 1); const F = f.toNonIndexed(), idx = [...f.index.array]; const cov = idx.flatMap(i => cv.slice(i * 3, i * 3 + 3));
    const P = [...F.attributes.position.array], N = [...F.attributes.normal.array]; if (!frontOnly) { const b = new THREE.BoxGeometry(CW, CH, CD).toNonIndexed(); P.push(...b.attributes.position.array); N.push(...b.attributes.normal.array); for (let i = 0; i < b.attributes.position.count; i++) cov.push(0, 0, 0); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('cov', new THREE.Float32BufferAttribute(cov, 3)); return g;
  }
}
