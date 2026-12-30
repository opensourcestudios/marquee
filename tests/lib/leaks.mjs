// Repeats one thing over and over and checks that memory comes back afterwards. Growth that keeps going is a leak.
import { wait } from './browser.mjs';
export const ACTIONS = { // name: [what it does once, in the page]
  'pick a film up and put it back': async () => { const s = G.slots.filter(s => s.t && s.t.matched && !s.t.ext && !s.wing); for (let i = 0; i < 6; i++) { const q = s[(i * 97 + 5) % s.length]; G.pick(q.t, q); await w(120); G.drop(true); await w(40); } },
  'pick up cards, consoles and games': async () => { const s = G.slots.filter(s => s.t && (s.t.item || s.t.game)); for (let i = 0; i < 6; i++) { const q = s[(i * 131 + 3) % s.length]; G.pick(q.t, q); await w(120); G.drop(true); await w(40); } },
  'open a magazine and turn pages': async () => { const s = G.slots.filter(s => s.t && s.t.comic); const q = s[40]; G.pick(q.t, q); await w(900); for (let i = 0; i < 4; i++) { document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight', key: 'ArrowRight', bubbles: true, cancelable: true })); await w(260); } G.drop(true); await w(150); },
  'turn a magazine rack to other issues': async () => { const N = G.W.nook; for (const u of N.units.filter(u => u.pages > 1).slice(0, 2)) { for (let i = 0; i < u.pages; i++) N.flip(u); } await w(900); },
  'change the decorations': async () => { for (const t of ['halloween', 'xmas', 'christmas', 'none']) { try { G.theme(t); } catch {} await w(250); } G.theme('none'); await w(200); },
  'open the menu, finder and clerk': async () => { for (const f of ['finder', 'clerk']) { G[f](); await w(150); G.shut(true); await w(50); } },
  'walk into two rooms and out again': async () => { await G.enter('sphere'); await w(250); await G.enter('roman'); await w(250); await G.leave(); await w(250); },
  'change the TV channel': async () => { for (let i = 0; i < 3; i++) { G.zap(); await w(700); } },
  'rearrange the aisles': async () => { for (const m of ['decade', 'genre']) { G.finder(); document.querySelector(`#store [data-mode="${m}"]`)?.click(); await w(900); G.shut(true); } },
  'leave the store and come back': async () => { const m = await import('/store/store.js'); m.leaveStore(); await w(200); await m.enterStore(); await w(400); G.shut(true); } };
export async function state(b) { await b.gc(); await wait(60); const { metrics } = await b.send('Performance.getMetrics'), q = k => metrics.find(x => x.name === k)?.value || 0, m = await b.run(() => { const m = G.R.getContext().meter.total(), i = G.R.info; return { gpu: m.all / 1048576, tex: m.nTex, buf: m.nBuf, programs: i.programs.length }; }); return { heap: q('JSHeapUsedSize') / 1048576, listeners: q('JSEventListeners'), nodes: q('Nodes'), ...m }; }
export async function repeat(b, name, { warm = 2, rounds = 3, times = 2 } = {}) {
  const f = `(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms));await (${ACTIONS[name]})();})()`; await b.send('Performance.enable'); for (let i = 0; i < warm; i++) await b.run(f); const s = [await state(b)]; for (let r = 0; r < rounds; r++) { for (let i = 0; i < times; i++) await b.run(f); s.push(await state(b)); }
  const n = rounds * times, out = { name }; for (const k in s[0]) { const steps = s.slice(1).map((x, i) => x[k] - s[i][k]); out[k] = Math.round((s[rounds][k] - s[0][k]) / n * 100) / 100; out[k + 'Steady'] = steps.every(d => d > 0); } return out; }
// what counts as a leak, per repeat, and only when it grows every single round
const LIMIT = { heap: 0.6, gpu: 0.5, tex: 0.4, buf: 0.6, listeners: 0.9, nodes: 12, programs: 0.4 };
export const leaks = r => Object.keys(LIMIT).filter(k => r[k] > LIMIT[k] && r[k + 'Steady']);
