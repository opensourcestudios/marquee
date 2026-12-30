// Marquee: a private movie browser. Listens on this computer only and never changes the video files.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { spawn, execFile } = require('child_process');
require('net').setDefaultAutoSelectFamilyAttemptTimeout(4000); // slow links need longer than the default quarter second to connect
const V = require('./lib/stream'), scan = require('./lib/scan'), M = require('./lib/meta'), { norm } = require('./lib/parse');
const DATA = process.env.MARQUEE_DATA || path.join(__dirname, 'data'), IMG = path.join(DATA, 'img'), PUB = path.join(__dirname, 'public');
fs.mkdirSync(IMG, { recursive: true });
const conf = require('./lib/config')(DATA), cfg = conf.cfg, ALIAS = path.join(DATA, 'aliases.json');
M.T.use(cfg.tmdbKey);
const load = (n, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, n), 'utf8')); } catch { return d; } };
const save = (n, v) => { const f = path.join(DATA, n); try { fs.writeFileSync(f + '.tmp', JSON.stringify(v)); fs.renameSync(f + '.tmp', f); } catch (e) { console.error('Could not save ' + n + (e.code === 'ENOSPC' ? ': the drive is full.' : ': ' + e.message)); try { fs.unlinkSync(f + '.tmp'); } catch {} } }; // a full drive must not stop the app; the old file stays
const cache = load('meta.json', { match: {}, titles: {} });           // looked-up details
const state = load('state.json', { progress: {}, list: [], fix: {} }); // watch history, My List, manual match fixes
let library = load('library.json', { titles: [], builtAt: 0 }), files = new Map(), status = { busy: false, step: '', done: 0, total: 0 };
const index = () => { files = new Map(); for (const t of library.titles) { for (const v of t.versions || []) for (const f of v.files) files.set(f.id, { ...f, t }); for (const e of t.episodes || []) files.set(e.id, { ...e, t }); for (const x of t.extras || []) files.set(x.id, { ...x, t, extra: true }); } };
index();

const RES = { '4K': 4, '1080p': 3, '720p': 2, SD: 1 };
function build(groups, extras) {
  const by = new Map();
  for (const g of groups) {
    const tt = state.fix[g.key] !== undefined ? state.fix[g.key] : (cache.match[g.key] || {}).id, meta = tt && cache.titles[tt];
    const id = meta ? tt : 'l-' + crypto.createHash('sha1').update(g.key).digest('hex').slice(0, 12);
    let t = by.get(id);
    if (!t) { const { videos, ts, ...m } = meta || { name: g.cands[0].title, year: g.cands[0].year, genres: [], cast: [], director: [], writer: [], plot: '' }; t = { ...m, id, type: g.type, matched: !!meta, keys: [], shelves: [], raw: [], ep: new Map((videos || []).map(v => [v.s + ':' + v.e, v])), added: 0 }; by.set(id, t); }
    if (g.type === 'series') t.type = 'series';
    if (meta && g.alias && g.alias.name) t.name = g.alias.name;
    const fy = (g.cands.find(c => c.year) || {}).year; if (meta && t.type === 'movie' && fy && (!t.year || fy < t.year)) t.year = fy; // trust the file over a later re-release date
    t.keys.push(g.key); for (const f of g.files) { t.raw.push(f); t.added = Math.max(t.added, f.added); if (!t.shelves.includes(f.shelf)) t.shelves.push(f.shelf); }
  }
  const titles = [...by.values()];
  for (const t of titles) {
    const paths = t.raw.map(f => f.path).join('\n');
    t.collections = cfg.collections.filter(c => (c.path && new RegExp(c.path, 'i').test(paths)) || (c.title && t.type !== 'clip' && new RegExp(c.title, 'i').test(t.name))).map(c => c.name);
    const slim = f => ({ id: f.id, path: f.path, size: f.size, q: f.q });
    if (t.type === 'series') t.episodes = t.raw.map(f => { const disc = /\.iso$/i.test(f.path), v = disc ? { name: 'Disc ' + f.episode } : t.ep.get(f.season + ':' + f.episode) || {}; return { ...slim(f), s: f.season || 1, e: f.episode || 0, name: v.name || f.epTitle || '', plot: v.plot || '', still: v.still || '' }; }).sort((a, b) => a.s - b.s || a.e - b.e || a.path.localeCompare(b.path));
    else {
      const vs = new Map();
      for (const f of t.raw) { const dir = path.dirname(f.path).replace(/[\\/](cd|disc) ?\d$/i, ''), stem = path.basename(f.path).toLowerCase().replace(/\b(cd|part|disc)[ ._-]?\d\b.*$/i, '#'), sib = t.raw.filter(x => path.dirname(x.path) === path.dirname(f.path));
        const parts = f.part || (/\bpart[ ._]?\d/i.test(path.basename(f.path)) && sib.length > 1) || (sib.length > 1 && sib.every(x => x.size < 1.6e9) && Math.max(...sib.map(x => x.size)) < 3 * Math.min(...sib.map(x => x.size)));
        const k = parts ? dir + '|' + (f.part ? stem.replace(/#.*/, '') : '') : f.path; if (!vs.has(k)) vs.set(k, []); vs.get(k).push(f); }
      t.versions = [...vs.values()].map(fs => ({ q: fs[0].q, size: fs.reduce((a, f) => a + f.size, 0), files: fs.sort((a, b) => (a.part || 0) - (b.part || 0) || a.path.localeCompare(b.path, undefined, { numeric: true })).map(slim) }))
        .sort((a, b) => a.q.cam - b.q.cam || RES[b.q.res] - RES[a.q.res] || b.size - a.size);
    }
    const dirs = t.raw.map(f => path.dirname(f.path)); t.extras = extras.filter(x => dirs.includes(x.dir)).map(x => ({ id: x.id, path: x.path, name: x.name.replace(/^X\d\d - /, ''), size: x.size }));
    t.q = t.type === 'series' ? t.episodes.reduce((b, e) => RES[e.q.res] > RES[b.res] ? e.q : b, t.episodes[0].q) : t.versions[0].q;
    delete t.raw; delete t.ep;
  }
  for (const t of titles) delete t.ser; const series = sagas(titles), decades = [...new Set(titles.filter(t => t.type !== 'clip' && t.year).map(t => Math.floor(t.year / 10) * 10 + 's'))].sort().reverse();
  titles.sort((a, b) => a.name.localeCompare(b.name)); library = { titles, series, decades, builtAt: Date.now() }; index(); save('library.json', library);
}

// Film series the owner has two or more parts of. Hand-made collections win over near-identical automatic ones.
const BROAD = /\bphase (one|two|three|four|five|six)\b|infinity saga|multiverse saga|animated (features|canon|classics)|disney classics|list of|registry|greatest|animation (studios|feature)|film noir|filmography|\b(studio|pictures)\b/i;
function sagas(titles) {
  const T = new Map(titles.filter(t => t.matched && t.type === 'movie').map(t => [t.id, t])), set = new Map(), at = i => (cache.titles[i] || {}).ser || { s: {}, next: [] };
  for (const i of T.keys()) for (const [q, n] of Object.entries(at(i).s)) if (!BROAD.test(n)) { if (!set.has(q)) set.set(q, { name: n.replace(/^(the )?(.+?)[ ,]+(film|movie|media|animated)?[ -]*(series|franchise|tetralogy|duology|films|film collection|hexalogy|pentalogy)( \(.*\))?$/i, '$1$2').replace(/ \((film|franchise|series).*\)$/i, '').replace(/ in film$/i, '').replace(/ trilogy$/, ' Trilogy').trim(), wide: / in film$/i.test(n), ids: new Set() }); set.get(q).ids.add(i); }
  const words = t => norm(t.name).split(' ').filter(w => w.length > 3 && !/^(part|chapter|movie|with|from|that|this|film)$/.test(w)), who = t => [...t.director, ...t.cast.slice(0, 6).map(p => p.name)]; // studios also chain unrelated films, so linked titles must have something in common
  const kin = (a, b) => words(a).some(w => words(b).includes(w)) || who(a).some(n => who(b).includes(n));
  const shared = l => { const w = l.map(t => t.name.split(/\s+/)); let k = 0; while (w.every(x => x[k] && norm(x[k]) === norm(w[0][k]))) k++; const s = w[0].slice(0, k).join(' ').replace(/[\s:,(–-]+$/, ''); return s.split(' ').length > 1 ? s : null; };
  const seen = new Set(); for (const i of T.keys()) { if (seen.has(i)) continue; const c = [], st = [i]; while (st.length) { const x = st.pop(); if (seen.has(x)) continue; seen.add(x); c.push(x); for (const y of at(x).next) if (T.has(y) && kin(T.get(x), T.get(y))) st.push(y); }
    if (c.length < 2) continue; const near = [...set.values()].filter(g => c.some(x => g.ids.has(x))).sort((a, b) => a.ids.size - b.ids.size); if (near.length) { if (near.length === 1 && c.length <= 12) c.forEach(x => near[0].ids.add(x)); continue; }
    const first = c.map(x => T.get(x)).sort((a, b) => (a.year || 0) - (b.year || 0))[0]; set.set('c' + i, { name: shared(c.map(x => T.get(x))) || first.name.replace(/[ ,:]*(part|vol\.?|volume)? ?(1|I|one)$/i, ''), ids: new Set(c) }); }
  for (const [k, g] of set) { const n = (cfg.seriesNames || {})[g.name]; if (n === false) set.delete(k); else g.name = n || g.name; }
  const out = [], mine = cfg.collections.map(c => ({ name: c.name, ids: new Set(titles.filter(t => t.collections.includes(c.name)).map(t => t.id)) }));
  for (const g of [...set.values()].filter(g => g.ids.size > 1).sort((a, b) => b.ids.size - a.ids.size)) {
    const same = o => { const k = [...g.ids].filter(x => o.ids.has(x)).length; return norm(o.name) === norm(g.name) || (k === g.ids.size && (g.wide || g.ids.size >= o.ids.size * 0.6)); };
    const m = mine.find(same); if (m) { for (const x of g.ids) if (norm(m.name) === norm(g.name)) { const t = T.get(x); if (!t.collections.includes(m.name)) t.collections.push(m.name); } continue; }
    const o = out.find(o => norm(o.name) === norm(g.name) || (o.ids.size === g.ids.size && [...g.ids].every(x => o.ids.has(x)))); if (o) { g.ids.forEach(x => o.ids.add(x)); continue; } out.push(g);
  }
  for (const g of out) for (const x of g.ids) { const t = T.get(x); if (!t.collections.includes(g.name)) t.collections.push(g.name); }
  return out.map(g => g.name).sort((a, b) => a.replace(/^the /i, '').localeCompare(b.replace(/^the /i, '')));
}
// TMDB lets copies be kept for six months. Anything of theirs that old goes, and the next fetch brings a fresh copy. With all, everything of theirs goes, as its terms ask when you stop using it.
const DAY = 864e5, THEIRS = /^(poster|bgs?|logo|still|person)-[0-9a-f]{20}$/;
function expire(all) {
  const old = all ? Infinity : Date.now() - 170 * DAY, drop = new Set(Object.keys(cache.titles).filter(i => (cache.titles[i].got || 0) < old)); let n = 0;
  for (const f of fs.readdirSync(IMG)) if (THEIRS.test(f)) try { const p = path.join(IMG, f); if (fs.statSync(p).mtimeMs < old) { fs.unlinkSync(p); n++; } } catch {}
  soon.expire(old); gone.clear(); if (!drop.size) return n;
  for (const i of drop) delete cache.titles[i]; save('meta.json', cache);
  for (const t of library.titles) if (drop.has(t.id)) { Object.assign(t, { matched: false, plot: '', cast: [], director: [], writer: [], genres: [], awards: '', country: '', poster: '', bg: '', logo: '', imdb: null, trailer: null }); for (const e of t.episodes || []) Object.assign(e, { name: '', plot: '', still: '' }); }
  library.builtAt = Date.now(); index(); save('library.json', library); return n + drop.size;
}
let last = null;
async function refresh() {
  if (status.busy || !cfg.roots.length) return; status = { busy: true, step: 'Reading your drive', done: 0, total: 0 };
  try {
    const missing = cfg.roots.filter(r => !fs.existsSync(r));
    if (missing.length) { status.error = 'Could not find ' + missing.join(', ') + '. Is the drive connected?'; return; }
    last = await scan(cfg, ALIAS);
    if (!M.T.on()) { build(last.groups, last.extras); status.warn = 'Films have no posters or details yet. Add a free TMDB key under Change folders.'; return; }
    if (await M.T.check(cfg.tmdbKey).catch(() => true) === false) { build(last.groups, last.extras); status.error = 'TMDB did not accept your key. Check it under Change folders.'; return; }
    const old = Date.now() - 30 * 864e5, retry = Date.now() - 3 * 864e5;
    const todo = last.groups.filter(g => g.type !== 'clip' && (!cache.match[g.key] || cache.match[g.key].alias !== (g.alias && JSON.stringify(g.alias)) || (!cache.match[g.key].id && cache.match[g.key].ts < retry)));
    status = { busy: true, step: 'Finding titles', done: 0, total: todo.length };
    const got = new Map();
    await M.pool(todo, 10, async g => { try { got.set(g.key, await M.match(g)); } catch {} status.done++; });
    const unsure = todo.filter(g => got.has(g.key) && !(got.get(g.key) || {}).via && !(g.alias && g.alias.name) && !((got.get(g.key) || {}).s >= 0.8));
    if (unsure.length) { status = { busy: true, step: 'Looking up rarer titles', done: 0, total: 0 };
      try { for (const [k, v] of await M.wikidata(unsure)) got.set(k, v); } catch (e) { console.error('wikidata', e.message); for (const g of unsure) if (!got.get(g.key)) got.delete(g.key); } } // failed lookups are retried next scan
    for (const g of todo) if (got.has(g.key)) cache.match[g.key] = { ...(got.get(g.key) || { id: null }), alias: g.alias && JSON.stringify(g.alias), ts: Date.now() };
    save('meta.json', cache);
    const kind = {}; for (const g of last.groups) { const tt = state.fix[g.key] !== undefined ? state.fix[g.key] : (cache.match[g.key] || {}).id; if (tt && kind[tt] !== 'series') kind[tt] = g.type; }
    const need = Object.keys(kind).filter(i => !cache.titles[i] || cache.titles[i].ts < old);
    status = { busy: true, step: 'Fetching artwork and details', done: 0, total: need.length }; const fresh = {};
    await M.pool(need, 10, async i => { try { const d = await M.details(i, kind[i]); if (d) fresh[i] = d; } catch {} status.done++; });
    status = { busy: true, step: 'Collecting scores and cast', done: 0, total: 0 };
    for (const i of Object.keys(kind)) if (!fresh[i] && cache.titles[i] && cache.titles[i].v !== 2) fresh[i] = { ...cache.titles[i], cast: [...cache.titles[i].cast] };
    const failed = Object.keys(fresh).length ? await M.enrich(fresh) : 0;
    for (const [i, d] of Object.entries(fresh)) { const o = cache.titles[i]; if (o && o.omdb && !d.omdb) Object.assign(d, { omdb: true, imdb: o.imdb, by: o.by, rt: d.rt ?? o.rt }); if (o && failed) { d.rt ??= o.rt; d.rtPath ??= o.rtPath; if (d.cast.length < o.cast.length) d.cast = o.cast; } d.ser ??= (o || {}).ser; cache.titles[i] = d; }
    const ns = Object.fromEntries(Object.keys(kind).filter(i => cache.titles[i] && !cache.titles[i].ser).map(i => [i, cache.titles[i]])); if (Object.keys(ns).length) { status.step = 'Finding sequels'; await M.series(ns); }
    if (cfg.omdbKey) { const gaps = Object.keys(kind).map(i => cache.titles[i]).filter(t => t && !t.omdb && t.id.startsWith('tt')); await M.pool(gaps.slice(0, 900), 4, async t => { try { const o = await M.omdb(t.id, cfg.omdbKey); t.rt ??= o.rt ?? undefined; if (o.imdb) { t.imdb = o.imdb; t.by = 'IMDb'; } t.omdb = true; } catch {} }); }
    save('meta.json', cache); build(last.groups, last.extras); status.warn = failed ? 'Some scores could not be fetched. They will be retried.' : '';
    if (failed) { for (const i of Object.keys(fresh)) cache.titles[i].ts = 0; save("meta.json", cache); }
  } catch (e) { status.error = e.message; console.error(e); } finally { status.busy = false; status.step = ''; }
}

// keep every poster on disk so browsing is instant and works offline
const sets = () => [...cfg.collections.map(c => c.name), ...(library.series || []), ...(library.decades || [])], within = (t, n) => /^\d{4}s$/.test(n) ? t.type !== 'clip' && Math.floor(t.year / 10) * 10 + 's' === n : t.collections.includes(n);
const leads = () => sets().map(n => library.titles.filter(t => t.matched && within(t, n)).sort((a, b) => (b.imdb || 0) - (a.imdb || 0)).slice(0, 3)).flat().map(t => t.id);
const posters = () => library.titles.filter(t => t.matched && t.poster && !fs.existsSync(art('poster', t.id))).map(t => t.id);
const warm = async P => { const l = posters(); P.total = l.length; P.done = 0; const one = async (k, i) => { if (!P.stop) await image(k, i); }; await M.pool(l, 6, async i => { await one('poster', i); P.done++; }); await M.pool([...new Set(leads())], 4, i => one('bgs', i)); };

// ---------- images: fetched once, then served from disk ----------
const inflight = new Map(), gone = new Set(); let ff = 0; const ffq = [];
const slot = async fn => { if (ff >= 2) await new Promise(r => ffq.push(r)); ff++; try { return await fn(); } finally { ff--; (ffq.shift() || (() => {}))(); } };
const pname = (kind, key) => kind + '-' + crypto.createHash('sha1').update(key).digest('hex').slice(0, 20), art = (kind, key) => path.join(IMG, pname(kind, key));
async function image(kind, key) {
  const name = pname(kind, key), file = path.join(IMG, name);
  if (fs.existsSync(file)) return file; if (gone.has(name)) return null;
  if (!inflight.has(name)) inflight.set(name, (async () => {
    try {
      if (kind === 'thumb') {
        const f = files.get(key); if (!f) return null;
        await slot(() => new Promise((ok, no) => execFile('ffmpeg', ['-v', 'error', '-ss', f.size > 3e8 ? '240' : '12', '-i', f.path, '-frames:v', '1', '-vf', 'scale=640:-2', '-threads', '2', '-f', 'mjpeg', '-y', file + '.tmp'], { timeout: 25000, windowsHide: true }, e => e ? no(e) : ok())));
        if (!fs.statSync(file + '.tmp').size) throw 0; fs.renameSync(file + '.tmp', file); return file;
      }
      const t = cache.titles[key] || soon.find(key) || M.T.seen(key) || {}, u = kind === 'person' ? key[0] === '/' ? M.T.pic(kind, key) : `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(key)}?width=250` : M.T.pic(kind, kind === 'still' ? (files.get(key) || {}).still : t[kind === 'bgs' ? 'bg' : kind]);
      if (!u) return null;
      const r = await fetch(u, { headers: M.UA, signal: AbortSignal.timeout(20000) }); if (r.status === 404) gone.add(name);
      if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) return null;
      await fs.promises.writeFile(file + '.tmp', Buffer.from(await r.arrayBuffer())); fs.renameSync(file + '.tmp', file); return file;
    } catch { if (kind === 'thumb') gone.add(name); return null; } finally { inflight.delete(name); }
  })());
  return inflight.get(name);
}

// ---------- playback through VLC, with position tracking ----------
let now = null, saveT; const saveSoon = () => { saveT ||= setTimeout(() => { saveT = null; save('state.json', state); }, 4000); };
const vlcGet = (n, q = '') => fetch(`http://127.0.0.1:${n.port}/requests/status.json${q}`, { headers: { Authorization: 'Basic ' + Buffer.from(':' + n.pw).toString('base64') }, signal: AbortSignal.timeout(2500) }).then(r => r.json());
const freePort = () => new Promise(r => { const s = require('net').createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function play(ids, start) {
  const queue = ids.map(i => files.get(i)).filter(Boolean); if (!queue.length) throw new Error('That file is not in the library. Try a rescan.');
  if (!fs.existsSync(queue[0].path)) throw new Error('File not found. Is the drive connected?'); if (!cfg.vlc || !fs.existsSync(cfg.vlc)) throw new Error('VLC is not installed. You can still play it in the browser.');
  if (now) { try { await vlcGet(now, '?command=pl_stop'); } catch {} now.proc.kill(); }
  const n = { port: await freePort(), pw: crypto.randomBytes(12).toString('hex'), queue, cur: queue[0], t: start || 0, d: 0, playing: true };
  const args = ['--fullscreen', '--no-one-instance', '--play-and-exit', '--no-qt-privacy-ask', '--no-video-title-show', '--extraintf', 'http', '--http-host', '127.0.0.1', '--http-port', String(n.port), '--http-password', n.pw];
  queue.forEach((f, i) => { args.push(/\.iso$/i.test(f.path) ? 'dvd:///' + f.path.replace(/\\/g, '/') : f.path); if (i === 0 && start > 5) args.push(':start-time=' + Math.floor(start)); });
  n.proc = spawn(cfg.vlc, args, { stdio: 'ignore' }); now = n;
  const poll = setInterval(async () => {
    try { const s = await vlcGet(n), nm = s.information && s.information.category && s.information.category.meta && s.information.category.meta.filename, c = nm && queue.find(f => path.basename(f.path) === nm);
      if (c) n.cur = c; n.playing = s.state === 'playing';
      if (s.length > 0 && s.time > 0) { n.t = s.time; n.d = s.length; if (!n.cur.extra) state.progress[n.cur.id] = { t: s.time, d: s.length, at: Date.now() }; n.dirty = true; } } catch {}
  }, 2000), saver = setInterval(() => { if (n.dirty) { save('state.json', state); n.dirty = false; } }, 10000);
  const end = () => { clearInterval(poll); clearInterval(saver); save('state.json', state); if (now === n) now = null; };
  n.proc.on('exit', end); n.proc.on('error', e => { n.err = e; end(); });
}

// ---------- everything that depends on which folders you picked. Built again whenever they change ----------
const play1 = (p, req, res, type) => V.file({ path: p }, req, res, type), gameart = require('./lib/gameart')({ DATA, IMG, load, save }), emulator = require('./lib/emulator')(DATA);
let music, records, roms, comics, adverts; function mount() { music = require('./lib/music')({ cfg, DATA, IMG, load, save, pool: M.pool, UA: M.UA, serve: play1 }); records = require('./lib/records')({ DATA, IMG, load, tracks: () => music.tracks() }); roms = require('./lib/roms')(cfg.roms); comics = require('./lib/comics')({ cfg, DATA, IMG }); adverts = require('./lib/adverts')(cfg.adverts, play1); }
mount(); const soon = require('./lib/soon')({ M, load, save, owned: () => ({ ids: new Set(library.titles.flatMap(t => t.tmdb ? [t.id, 'mv' + t.tmdb] : [t.id])), names: new Set(library.titles.map(t => t.name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '') + '|' + t.year)) }), series: () => { const own = new Set(library.titles.filter(t => t.type === 'movie').map(t => t.id)); return [...new Set([...own].flatMap(i => ((cache.titles[i] || {}).ser || { next: [] }).next))].filter(i => /^tt\d+$/.test(i) && !own.has(i)); } });

// ---------- the one big fetch. Each start looks for anything without details and fetches only that ----------
let pull = null; const LANES = [
  [['films', 'Films and series', async P => { P.live = () => status; await refresh(); if (status.error) throw new Error(status.error); }], ['posters', 'Posters', warm]],
  [['games', 'Game boxes', P => gameart.fill(roms.list(), P)], ['comics', 'Comic and magazine covers', P => comics.fill(P)]],
  [['music', 'Songs and artists', async P => { P.live = () => music.progress(); await music.refresh(); if (music.progress().error) throw new Error(music.progress().error); }], ['records', 'Record sleeves and release years', P => require('./lib/records-fetch')({ DATA, IMG, load, save, tracks: music.tracks(), P }).run()]]];
const WANTS = { films: () => cfg.roots.length, posters: () => cfg.roots.length, games: () => cfg.roms, comics: () => cfg.books, music: () => cfg.musicRoots.length, records: () => cfg.musicRoots.length };
async function fetchAll() { // three queues side by side, since each asks a different service
  if (pull && pull.busy) return; const p = pull = { busy: true, stages: [], at: Date.now() }; await Promise.all(LANES.map(async lane => { const L = lane.filter(([id]) => WANTS[id]()).map(([id, name, run]) => { const P = { id, name, state: 'waiting', total: 0, done: 0, run }; p.stages.push(P); return P; }); for (const P of L) { if (P.stop) break; P.state = 'busy'; try { await P.run(P); P.state = P.failed ? 'partly' : 'done'; } catch (e) { P.state = 'failed'; P.note = e.message; console.error(P.name + ':', e.message); } } })); p.busy = false; }
async function stopAll() { if (!pull) return; for (const P of pull.stages) P.stop = true; M.halt.on = true; for (let i = 0; i < 600 && (pull.busy || status.busy || music.progress().busy); i++) await new Promise(r => setTimeout(r, 100)); M.halt.on = false; if (pull.busy) throw new Error('Marquee is still reading your files. Try again in a minute.'); }
const progress = () => pull && { busy: pull.busy, stages: pull.stages.map(P => { const l = P.live && P.state === 'busy' ? P.live() : P; return { id: P.id, name: P.name, state: P.state, step: l.step || '', total: l.total || 0, done: l.done || 0, note: P.note || '' }; }) };
// the page may only load from this computer (and trailers from YouTube), and no other site may show it in a frame
const HEAD = [['X-Content-Type-Options', 'nosniff'], ['X-Frame-Options', 'SAMEORIGIN'], ['Content-Security-Policy', "default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; frame-src 'self' https://www.youtube-nocookie.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'"]];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.bin': 'application/octet-stream', '.gz': 'application/gzip', '.data': 'application/octet-stream', '.wasm': 'application/wasm', '.json': 'application/json' };
const body = req => new Promise((ok, no) => { let s = ''; req.on('data', d => { s += d; if (s.length > 2e5) req.destroy(); }); req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch (e) { no(e); } }); });
const ST = () => ({ ...state, now: now && { id: now.cur.id, title: now.cur.t.id, t: now.t, d: now.d, playing: now.playing }, status, builtAt: library.builtAt, setup: !conf.ready(), pull: progress() });
const server = http.createServer(async (req, res) => {
  const json = (o, c = 200) => { res.writeHead(c, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  try {
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) return json({ error: 'forbidden' }, 403);
    for (const [k, v] of HEAD) res.setHeader(k, v);
    if (req.headers['sec-fetch-site'] === 'cross-site' && req.headers['sec-fetch-mode'] !== 'navigate') return json({ error: 'forbidden' }, 403);
    const u = new URL(req.url, 'http://x'), p = decodeURIComponent(u.pathname);
    if (req.method === 'POST') {
      if (req.headers['x-marquee'] !== '1') return json({ error: 'forbidden' }, 403); const b = await body(req);
      if (p.startsWith('/api/music/')) return await music.handle(p, u, req, res, json, b);
      if (p === '/api/play') { await play([].concat(b.ids), +b.start || 0); return json(ST()); }
      if (p === '/api/position') { const f = files.get(b.id); if (f && !f.extra && b.d > 0 && b.t >= 0) { state.progress[b.id] = { t: +b.t, d: +b.d, at: Date.now() }; saveSoon(); } return json({ ok: true }); }
      if (p === '/api/control') { if (now) await vlcGet(now, b.cmd === 'stop' ? '?command=pl_stop' : '?command=pl_pause'); if (now && b.cmd === 'stop') now.proc.kill(); return json(ST()); }
      if (p === '/api/list') { state.list = state.list.filter(x => x !== b.id); if (b.on) state.list.unshift(b.id); save('state.json', state); return json(ST()); }
      if (p === '/api/progress') { for (const i of b.ids) if (files.has(i)) { if (b.watched) state.progress[i] = { t: 1, d: 1, at: Date.now() }; else delete state.progress[i]; } save('state.json', state); return json(ST()); }
      if (p === '/api/folders') return json(conf.browse(b.path));
      if (p === '/api/setup') { const key = b.tmdbKey === undefined ? null : String(b.tmdbKey).trim(); // null leaves the saved key alone
        if (key && !M.T.valid(key)) throw new Error('That does not look like a TMDB key. Copy the API Key or the API Read Access Token from your TMDB settings.');
        if (key && await M.T.check(key).catch(() => { throw new Error('TMDB could not be reached to check the key. Check your connection and try again.'); }) === false) throw new Error('TMDB did not accept that key. Copy it again and check that nothing is missing.');
        const was = JSON.stringify(conf.view()); await stopAll(); conf.set({ ...b }); if (key !== null) { cfg.tmdbKey = key; conf.write(); M.T.use(key); if (!key) expire(true); } if (JSON.stringify(conf.view()) !== was) { mount(); if (!cfg.roots.length) build([], []); } fetchAll(); return json({ ok: true }); }
      if (p === '/api/rescan') { fetchAll(); return json(ST()); }
      if (p === '/api/fix') { const t = library.titles.find(x => x.id === b.id); if (!t || !(b.imdb === null || M.T.ID.test(b.imdb))) return json({ error: 'Not a valid title.' }, 400);
        if (b.imdb && !cache.titles[b.imdb]) { if (!M.T.on()) return json({ error: 'Add a TMDB key first, under Change folders.' }, 400); const d = await M.details(b.imdb, t.type === 'series' ? 'series' : 'movie'); if (!d) return json({ error: 'No details found for that title.' }, 404); b.imdb = d.id; await M.enrich({ [d.id]: d }); cache.titles[d.id] = d; save('meta.json', cache); }
        for (const k of t.keys) state.fix[k] = b.imdb; save('state.json', state); if (!last) last = await scan(cfg, ALIAS); build(last.groups, last.extras); return json({ ok: true, id: b.imdb }); }
      if (p === '/api/settings') { cfg.omdbKey = String(b.omdbKey || '').trim(); conf.write(); refresh(); return json({ ok: true }); }
      return json({ error: 'not found' }, 404);
    }
    if (p === '/api/library') return json({ ...library, collections: cfg.collections.map(c => c.name), hasOmdb: !!cfg.omdbKey });
    if (p === '/api/state') return json(ST()); if (p === '/api/setup') return json({ ...conf.view(), ready: conf.ready(), data: DATA, tools: await conf.tools() });
    if (p === '/' && !conf.ready()) { res.writeHead(302, { Location: '/setup.html' }); return res.end(); }
    if (p === '/api/games') return json({ games: roms.list().map(g => ({ ...g, art: fs.existsSync(path.join(IMG, 'game', g.id + '.jpg')) })) }); if (p === '/api/soon') return json(soon.list());
    if (p === '/rom/bios/scph1001.bin') { const f = roms.bios(); res.writeHead(f ? 200 : 404, { 'Content-Type': 'application/octet-stream' }); return res.end(f ? fs.readFileSync(f) : ''); }
    const gm = p.match(/^\/(rom|img\/game)\/([a-z][a-z0-9]*-[0-9a-f]{10})$/); if (gm) { const f = gm[1] === 'rom' ? roms.file(gm[2]) : path.join(IMG, 'game', gm[2] + '.jpg'); if (!f || !fs.existsSync(f)) { res.writeHead(404); return res.end('Not found'); } if (gm[1] === 'rom') { const l = await roms.parts(gm[2]); if (l) { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': l.reduce((a, b) => a + b.length, 0), 'Cache-Control': 'no-store' }); for (const b of l) if (!res.write(b)) await new Promise(ok => { res.once('drain', ok); res.once('close', ok); }); return res.end(); } const b = roms.read(gm[2]); res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': b.length, 'Cache-Control': 'no-store' }); return res.end(b); } res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': fs.statSync(f).size, 'Cache-Control': 'max-age=86400' }); return fs.createReadStream(f).pipe(res); }
    if (/comic/.test(p) && await comics.handle(p, req, res, json, (f, a, b, t) => V.file({ path: f }, a, b, t))) return;
    if (p === '/api/backs') return json(gameart.list()); const bk = p.match(/^\/img\/(back|snap)\/([a-z]+(?:64)?-?[0-9a-f]{6,12})(?:\/([01]))?$/); if (bk) { const f = await (bk[1] === 'back' ? null : gameart.snap(bk[2], +bk[3] || 0)); if (!f) { res.writeHead(404, { 'Cache-Control': 'no-store' }); return res.end(); } res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': fs.statSync(f).size, 'Cache-Control': 'max-age=86400' }); return fs.createReadStream(f).pipe(res); }
    if (p === '/api/ads') return json(adverts.list()); const ad = p.match(/^\/ads\/(\d+)$/); if (ad) return await adverts.send(+ad[1], req, res);
    if (p.startsWith('/emu/')) return await emulator(p.slice(5), res);
    if (/^\/(api\/)?music(\/|$)/.test(p) && !/\.\w+$/.test(p)) return await music.handle(p, u, req, res, json);
    if (p === '/api/records') return json(records.list()); const rc = p.match(/^\/img\/rec\/(\w+)$/); if (rc) { const f = records.art(rc[1]) || !records.bare(rc[1]) && await music.image('track', rc[1]); if (!f) { res.writeHead(404, { 'Cache-Control': 'no-store' }); return res.end(); } const h = fs.readFileSync(f); res.writeHead(200, { 'Content-Type': h[0] === 0x89 ? 'image/png' : h[0] === 0x52 ? 'image/webp' : 'image/jpeg', 'Cache-Control': 'max-age=3600' }); return res.end(h); }
    const mi = p.match(/^\/img\/(mart|dj)\/(.+)$/); if (mi) { const f = await music.image(mi[1] === 'dj' ? 'dj' : 'track', mi[2]); if (!f) { res.writeHead(404, { 'Cache-Control': 'no-store' }); return res.end(); } const h = fs.readFileSync(f); res.writeHead(200, { 'Content-Type': h[0] === 0x89 ? 'image/png' : h[0] === 0x52 ? 'image/webp' : 'image/jpeg', 'Cache-Control': 'max-age=86400' }); return res.end(h); }
    if (p === '/api/search') return json(!M.T.on() ? [] : await M.T.search(u.searchParams.get('type') === 'series' ? 'series' : 'movie', u.searchParams.get('q') || ''));
    const sm = p.match(/^\/(api\/media|api\/open|api\/subs|stream|file)\/(\w+)$/);
    if (sm) {
      const f = files.get(sm[2]), g = k => u.searchParams.get(k); if (!f) return json({ error: 'That file is not in the library.' }, 404);
      if (!fs.existsSync(f.path)) return json({ error: 'File not found. Is the drive connected?' }, 404);
      const q = { t: +g('t') || 0, audio: g('audio') ? +g('audio') : null, burn: /^\d+$/.test(g('burn') || '') ? g('burn') : '', hevc: g('hevc') === '1', force: g('force') === '1', from: g('from') ? +g('from') : undefined };
      if (sm[1] === 'api/media') { const { side, ...i } = await V.info(f); return json(i); } if (sm[1] === 'api/open') return json(await V.open(f, q));
      if (sm[1] === 'api/subs') return json(await V.subs(f, g('key') || '', Math.max(0, parseInt(g('w')) || 0))); if (sm[1] === 'file') return V.file(f, req, res); return await V.pipe(f, q, res);
    }
    if (p.startsWith('/api/probe/')) { const f = files.get(p.slice(11)); if (!f) return json({}, 404);
      return execFile('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height,channels:stream_tags=language', '-of', 'json', f.path], { timeout: 15000, windowsHide: true }, (e, o) => { try { json(JSON.parse(o)); } catch { json({}); } }); }
    let m; if ((m = p.match(/^\/img\/(poster|bgs|bg|logo|still|person|thumb)\/(.+)$/))) { if (/^(poster|bgs|bg|logo)$/.test(m[1]) && !M.T.ID.test(m[2])) return json({}, 404);
      const f = await image(m[1], m[2]); if (!f) { res.writeHead(404); return res.end(); } const h = fs.readFileSync(f); res.writeHead(200, { 'Content-Type': h[0] === 0x89 ? 'image/png' : h[0] === 0x52 ? 'image/webp' : h[0] === 0x3c ? 'image/svg+xml' : 'image/jpeg', 'Cache-Control': 'max-age=2592000' }); return res.end(h); }
    const f = path.join(PUB, p === '/' ? 'index.html' : path.normalize(p)); if (!f.startsWith(PUB + path.sep) || !fs.existsSync(f) || !TYPES[path.extname(f)]) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)], 'Cache-Control': 'no-cache' }); fs.createReadStream(f).pipe(res);
  } catch (e) { if (res.headersSent) return res.destroy(); json({ error: e.message || 'Something went wrong' }, 500); }
});
server.on('error', e => { if (e.code === 'EADDRINUSE') { console.log('Marquee is already running.'); process.exit(0); } throw e; });
server.listen(cfg.port, '127.0.0.1', () => { console.log(`Marquee is running at http://127.0.0.1:${cfg.port}`); if (conf.ready()) { expire(); fetchAll(); setInterval(() => { if (expire()) fetchAll(); }, DAY).unref(); } else console.log('Open that address to choose your folders.'); V.encoder().then(e => console.log('Video converter: ' + e)); });
