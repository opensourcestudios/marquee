// Stands in one place in the store, lets it run, and measures frames, graphics-card time, processor time and draw calls.
export const VIEWS = { // where to stand: x, z, yaw, pitch. Rooms are entered instead
  street: [null, null, 0, 0.05], lot: [2, 22, 2.6, -0.05], aisle: [3, 9.5, 0, 0], counter: [null, null, 0, 0, 'shop'], arcade: [null, null, 0, 0, 'arcade'], legends: [null, null, 0, 0, 'legends'], games: [null, null, 0, 0, 'games'], comics: [null, null, 0, 0, 'comics'], vault: [null, null, 0, 0, 'vault'],
  sphere: 1, roman: 1 };
export const SHOP = Object.keys(VIEWS).filter(k => VIEWS[k] !== 1), ROOMS = Object.keys(VIEWS).filter(k => VIEWS[k] === 1);
export async function measure(b, name, seconds = 2) {
  return b.run(async (name, v, seconds) => {
    const w = ms => new Promise(r => setTimeout(r, ms)), gl = G.R.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (v === 1) { await G.enter(name); } else if (v[4]) { await G.floor(v[4]); } else { if (G.inRoom) await G.floor('shop'); if (v[0] !== null) { G.me.x = v[0]; G.me.z = v[1]; } else { G.me.x = G.W.door.x + 0.6; G.me.z = G.D + 9.6; } G.me.yaw = v[2]; G.me.pitch = v[3]; }
    G.shut && G.panel && G.shut(true); await w(1500); G.W.scale = 1; dispatchEvent(new Event('resize')); await w(300);
    const F = G.finish, I = G.R.info, keep = Object.getOwnPropertyDescriptor(F, 'render'), real = F.render, q = [], out = { frames: 0, cpu: [], calls: [], tris: [], gpu: [], gaps: [] }; I.autoReset = false;
    let last = 0, on = true; F.render = function (...a) { I.reset(); const t = performance.now(); if (last && on) out.gaps.push(t - last); last = t; let Q = null; if (ext && q.length < 12) { Q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, Q); } real.apply(F, a); if (Q) { gl.endQuery(ext.TIME_ELAPSED_EXT); q.push(Q); } out.frames++; out.cpu.push(performance.now() - t); out.calls.push(I.render.calls); out.tris.push(I.render.triangles); while (q.length && gl.getQueryParameter(q[0], gl.QUERY_RESULT_AVAILABLE)) { const z = q.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) out.gpu.push(gl.getQueryParameter(z, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(z); } };
    const t0 = performance.now(); await w(seconds * 1000); const T = performance.now() - t0; on = false; if (keep) Object.defineProperty(F, 'render', keep); else delete F.render; q.forEach(z => gl.deleteQuery(z)); I.autoReset = true;
    const md = a => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0, p99 = a => a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.99)] : 0, r2 = n => Math.round(n * 100) / 100;
    return { view: name, fps: Math.round(out.frames / T * 1000), gpu: r2(md(out.gpu)), cpu: r2(md(out.cpu)), worst: r2(p99(out.gaps)), calls: md(out.calls), tris: md(out.tris), scale: r2(G.W.scale || 1) };
  }, name, VIEWS[name], seconds);
}
export const memory = async b => { await b.gc(); return b.run(() => { const m = G.R.getContext().meter.total(), M = n => Math.round(n / 1048576); return { heap: M(performance.memory.usedJSHeapSize), textures: M(m.textures), buffers: M(m.buffers), targets: M(m.targets), nTex: m.nTex, nBuf: m.nBuf }; }); };
