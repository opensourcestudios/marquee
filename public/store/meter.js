// Counts what the store keeps on the graphics card. It watches only the calls that hand over or free memory, so it costs nothing per frame.
const FLOAT = 0x1406, HALF = 0x140B, UINT = 0x1405, B248 = 0x84FA;
const SIZED = { 0x8058: 4, 0x8C43: 4, 0x881A: 8, 0x8814: 16, 0x8051: 3, 0x81A5: 2, 0x81A6: 4, 0x8CAC: 4, 0x88F0: 4, 0x8056: 2, 0x8229: 1, 0x822B: 2, 0x822D: 2 }; // RGBA8, SRGB8_A8, RGBA16F, RGBA32F, RGB8, DEPTH16, DEPTH24, DEPTH32F, D24S8, RGBA4, R8, RG8, R16F
const CHANNELS = { 0x1908: 4, 0x1907: 3, 0x1909: 1, 0x190A: 2, 0x1906: 1, 0x1902: 1, 0x84F9: 1, 0x1903: 1, 0x8227: 2 };
export function pixelBytes(internal, format, type) { // bytes for one pixel
  if (SIZED[internal]) return SIZED[internal]; const n = CHANNELS[format] ?? 4; if (type === B248) return 4; return n * (type === FLOAT || type === UINT ? 4 : type === HALF || type === 0x1403 ? 2 : 1);
}
export function meter(gl) {
  if (gl.meter) return gl.meter;
  const tex = new Map(), buf = new Map(), rb = new Map(), M = gl.meter = { tex, buf, rb, uploads: 0, uploadBytes: 0 }, sum = m => { let n = 0; for (const v of m.values()) n += typeof v === 'number' ? v : v.bytes; return n; };
  const wrap = (name, after) => { const f = gl[name]; if (!f) return; gl[name] = function (...a) { const r = f.apply(gl, a); after(...a); return r; }; };
  const CUBE = t => t >= 0x8515 && t <= 0x851A, bound = t => gl.getParameter(CUBE(t) || t === 0x8513 ? 0x8514 : t === 0x806F ? 0x806A : t === 0x8C1A ? 0x8C1D : 0x8069);
  const put = (t, level, w, h, d, bpp, fixed) => { const o = bound(t); if (!o) return; let e = tex.get(o); if (!e) tex.set(o, e = { parts: new Map(), bytes: 0, w: 0, h: 0, mip: false }); const n = fixed ?? w * h * d * bpp, k = t + '.' + level; e.bytes += (n - (e.parts.get(k) || 0)); if (e.mip && !level && e.parts.has(k)) { e.bytes = 0; e.parts.clear(); e.bytes = n; e.mip = false; } e.parts.set(k, n); if (!level) { e.w = w; e.h = h; } M.uploads++; M.uploadBytes += n; };
  wrap('texImage2D', (t, level, int, ...r) => { if (r.length > 3) put(t, level, r[0], r[1], 1, pixelBytes(int, r[3], r[4])); else { const s = r[2]; if (s) put(t, level, s.videoWidth || s.width, s.videoHeight || s.height, 1, pixelBytes(int, r[0], r[1])); } });
  wrap('texImage3D', (t, level, int, w, h, d, b, f, type) => put(t, level, w, h, d, pixelBytes(int, f, type)));
  wrap('compressedTexImage2D', (t, level, int, w, h, b, data) => put(t, level, w, h, 1, 0, data ? data.byteLength : 0));
  wrap('generateMipmap', t => { const e = tex.get(bound(t)); if (e && !e.mip) { e.mip = true; e.bytes = Math.round(e.bytes * 4 / 3); } });
  wrap('texSubImage2D', (...a) => { M.uploads++; const s = a[a.length - 1]; M.uploadBytes += a.length > 7 ? a[4] * a[5] * 4 : (s.width || 0) * (s.height || 0) * 4; });
  wrap('bufferData', (t, d) => { const o = gl.getParameter(t === 0x8893 ? 0x8895 : 0x8894), n = typeof d === 'number' ? d : d ? d.byteLength : 0; if (o) buf.set(o, n); M.uploads++; M.uploadBytes += n; });
  wrap('bufferSubData', (t, o, d) => { M.uploads++; M.uploadBytes += d ? d.byteLength : 0; });
  const rbs = (n, int, w, h) => { const o = gl.getParameter(0x8CA7); if (o) rb.set(o, { bytes: w * h * (SIZED[int] || 4) * Math.max(1, n), w, h, n }); };
  wrap('renderbufferStorage', (t, int, w, h) => rbs(1, int, w, h)); wrap('renderbufferStorageMultisample', (t, n, int, w, h) => rbs(n, int, w, h));
  wrap('deleteTexture', o => tex.delete(o)); wrap('deleteBuffer', o => buf.delete(o)); wrap('deleteRenderbuffer', o => rb.delete(o));
  M.total = () => { const t = sum(tex), b = sum(buf), r = sum(rb); return { textures: t, buffers: b, targets: r, all: t + b + r, nTex: tex.size, nBuf: buf.size }; };
  return M;
}
