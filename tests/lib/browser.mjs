// Starts a private copy of Marquee and a hidden browser, so tests never touch the copy you are using. No packages needed.
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import { fileURLToPath } from 'node:url';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BROWSERS = [process.env.MARQUEE_BROWSER, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'];
const started = new Set(), tidy = () => { for (const p of started) try { p.kill(); } catch {} }; process.on('exit', tidy); for (const k of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(k, () => { tidy(); process.exit(1); }); // closing the window early leaves nothing running
export const wait = ms => new Promise(r => setTimeout(r, ms));
const free = () => new Promise(ok => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
export const running = (port = 4747) => new Promise(ok => { const c = net.connect(port, '127.0.0.1'); c.once('connect', () => { c.destroy(); ok(true); }); c.once('error', () => ok(false)); });

export async function server() { // our own copy of the server, on a spare port
  const port = await free(), p = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, MARQUEE_PORT: port, MARQUEE_NO_OPEN: '1' }, windowsHide: true, stdio: 'ignore' }), url = (started.add(p), `http://127.0.0.1:${port}`);
  for (let i = 0; i < 120; i++) { try { const r = await fetch(url + '/api/state'); if (r.ok) return { url, port, stop: () => p.kill() }; } catch {} await wait(250); } p.kill(); throw new Error('Marquee did not start');
}
export async function browser({ width = 1920, height = 1080, vsync = false } = {}) {
  const exe = BROWSERS.find(b => b && fs.existsSync(b)); if (!exe) throw new Error('Chrome or Edge is needed for these tests'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marquee-test-')), port = await free();
  const p = spawn(exe, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, `--window-size=${width},${height}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--force-device-scale-factor=1', ...(vsync ? [] : ['--disable-gpu-vsync', '--disable-frame-rate-limit']), 'about:blank'], { stdio: 'ignore', windowsHide: true });
  started.add(p); let ws; for (let i = 0; i < 80 && !ws; i++) { await wait(150); try { ws = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page').webSocketDebuggerUrl; } catch {} } if (!ws) { p.kill(); throw new Error('The browser did not start'); }
  const s = new WebSocket(ws), todo = new Map(); let n = 0; const errors = [], on = {}; await new Promise((ok, no) => { s.onopen = ok; s.onerror = no; });
  s.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { const q = todo.get(m.id); todo.delete(m.id); m.error ? q.no(new Error(m.error.message)) : q.ok(m.result); } else if (on[m.method]) on[m.method](m.params); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
  const send = (method, params = {}) => new Promise((ok, no) => { todo.set(++n, { ok, no }); s.send(JSON.stringify({ id: n, method, params })); });
  await send('Runtime.enable'); await send('Page.enable'); await send('HeapProfiler.enable'); await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const run = async (fn, ...a) => { const r = await send('Runtime.evaluate', { expression: typeof fn === 'string' ? fn : `(${fn})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  return { send, run, errors, on: (k, f) => { on[k] = f; }, go: async u => { await send('Page.navigate', { url: u }); await wait(400); }, shot: async f => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); },
    gc: async () => { for (let i = 0; i < 3; i++) await send('HeapProfiler.collectGarbage'); },
    close: async () => { await Promise.race([send('Browser.close').catch(() => {}), wait(2000)]); s.close(); p.kill(); for (let i = 0; i < 12; i++) { try { fs.rmSync(dir, { recursive: true, force: true }); break; } catch { await wait(400); } } } };
}
// opens the store, waits for the film covers, and closes the menu. Leaves the store's debug object on window.G
export async function store(b, url, { settle = 90, query = '' } = {}) {
  await b.go(url + '/' + query + '#store'); const t0 = Date.now(); await b.run(async () => { const m = await import('/store/store.js'); window.G = m.debug; });
  await b.run(async max => { const t = performance.now(), w = ms => new Promise(r => setTimeout(r, ms)); while (!(G.finish && G.finish.calls > 20 && !document.getElementById('storewait'))) { if (performance.now() - t > 60000) throw new Error('The store did not open'); await w(30); } window.openMs = performance.now(); /* the first real picture is on the screen */ try { localStorage.setItem('store.mute', '1'); } catch {} while (G.stock.left > 0 && performance.now() - t < max * 1000) await w(200); await w(1500); G.shut(true); }, settle); return Date.now() - t0;
}
