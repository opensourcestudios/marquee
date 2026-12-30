// The music side: reads tags, spots DJ sets, and finds artwork. Music files are only ever read.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFile, spawn } = require('child_process');
const { norm, tidy } = require('./parse'), INFO = require('./music-info'), V = require('./stream');
const AUDIO = /\.(mp3|m4a|flac|ogg|opus|wma|wav|aac|aif+)$/i, VIDEO = /\.(mp4|mkv|m4v|webm)$/i, IMAGE = /\.(jpe?g|png|gif|bmp)$/i, SET = 1500;
const id = s => crypto.createHash('sha1').update(s.toLowerCase()).digest('hex').slice(0, 12);
const TYPE = { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mkv': 'video/webm' };
const MON = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');

// ---------- names ----------
const SHOWS = [[/trance around the world|group therapy|\btatw ?\d*/i, 'Above & Beyond'], [/state of trance|\basot\b/i, 'Armin van Buuren'], [/global dj broadcast/i, 'Markus Schulz'], [/corstens? countdown/i, 'Ferry Corsten'], [/club ?life|in search of sunrise|\bnyana\b/i, 'Tiësto'], [/all gone pete tong|essential selection/i, 'Pete Tong'], [/captured radio/i, 'Mike Shiver'], [/back to my roots/i, 'Jose Padilla'], [/magic island/i, 'Roger Shah'], [/planet perfecto/i, 'Paul Oakenfold'], [/cloudcast/i, 'Menno de Jong'], [/sound of holland/i, 'Ruben de Ronde'], [/diplo (and|&) friends/i, 'Diplo'], [/panorama bar/i, 'Panorama Bar'], [/^electronic elements/i, "Perry O'Neil"], [/heavens ?gate/i, 'HeavensGate']];
const EVENT = /^(holy ship|electric daisy|edc\b|mix (marathon|mission)|defqon|ultra music|tomorrowland|sensation|trance energy|bbc|radio ?1|1live|essential mix|coachella|glastonbury|creamfields|dance valley|mysteryland|dance department|awakenings|time warp|time ?table)|\bfestival\b|\b20\d\d$/i;
const NOBODY = /^(|va|v a|various( artists?)?|unknown( artist)?|artist|track ?\d*|dj|dj set|none|n a|soundtrack|ost|cd ?\d+|disc ?\d+|\d+|mixmag|house music|(vol|rap) ?\d.*)$/;
const ALIAS = { 'dj tisto': 'Tiësto', tisto: 'Tiësto', avb: 'Armin van Buuren', rank1: 'Rank 1', corsten: 'Ferry Corsten', dumont: 'Duke Dumont', 'piet blank': 'Blank & Jones', '4strings': '4 Strings', 'paul van dyke': 'Paul van Dyk', 'angelli and nelson': 'Agnelli & Nelson', thrillseekers: 'The Thrillseekers' };
const caps = s => /[A-Z]/.test(s) ? s : s.replace(/(^|[\s(\[\-&/])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/\bDj\b/g, 'DJ').replace(/\bBbc/g, 'BBC').replace(/\bB2b\b/g, 'b2b');
const scrub = s => s.replace(/-?\[?www[_.][^\]\s]*\]?/gi, '').replace(/\s*\((\d+p_)?\d+(kbit|fps)_[^)]*\)(mp3)?/gi, '').replace(/_\d{8,}( - .*)?$/, '').replace(/&(amp;)?#?0?39;?/g, "'").replace(/&amp;/g, '&').replace(/\.(mp3|m4a|wav)$/i, '').replace(/\s*\(\d\)$/, '').replace(/_/g, ' ').replace(/-DJDL ?\.?ORG$/i, '').replace(/\[Sh4R3[^\]]*\]/i, '').replace(/[-\s]*(hq|320 ?kbps?|320|official (music )?video|lyrics?)$/i, '').replace(/\s*[\[(](official|music|lyric|hq|hd|explicit)[^\])]*[\])]/gi, '').replace(/\s+/g, ' ').trim();
function dateOf(s) {
  let m; const mon = x => MON.indexOf(x.slice(0, 3).toLowerCase()) + 1, ok = (y, a, d) => +y > 1990 && +y < 2030 && a >= 1 && a <= 12 ? `${y}-${String(a).padStart(2, 0)}${d ? '-' + String(d).padStart(2, 0) : ''}` : null;
  if ((m = s.match(/\b((?:19|20)\d\d)[-. ](\d\d)[-. ](\d\d)\b/))) return ok(m[1], +m[2], +m[3]);
  if ((m = s.match(/\b(\d\d?)[-. ](\d\d?)[-. ]((?:19|20)\d\d)\b/))) { const us = +m[2] > 12 || (+m[1] <= 12 && /talion|xds|-(sat|cable|sbd|fgm|dab)-/i.test(s)); return us ? ok(m[3], +m[1], +m[2]) : ok(m[3], +m[2], +m[1]); }
  if ((m = s.match(/\b(\d\d?)?(?:st|nd|rd|th)?[-. ]?(?:of )?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-. ,]+((?:19|20)\d\d)\b/i))) return ok(m[3], mon(m[2]), +m[1] || 0);
  return null;
}
const undate = s => s.replace(/[-\s(\[]*((?<![.\w])(sat|cable|sbd|fm|dab|web|line|satellite)\b-?\s*)?(\b(19|20)\d\d[-. ]\d\d[-. ]\d\d\b|\b\d\d?[-. ]\d\d?[-. ](19|20)\d\d\b).*$/i, '').replace(/[-\s]+(sat|cable|sbd|fm|dab)([- ]\d\d([- ]\d\d)?)?$/i, '').replace(/\s*\(?\b(\d\d?(st|nd|rd|th)?[- ]?(of )?)?(january|february|march|april|may|june|july|august|september|october|november|december)[- ,]+(19|20)\d\d\)?/i, ' ');
function fromFile(f) { // artist and title from the filename
  let s = scrub(path.parse(f).name).replace(/^\(?\d{1,3}\)?(\s*[-.)]\s*|\s+(?=[A-Za-z(\[]))(?=\S)/, ''), i = s.search(/\s[-–~]\s/);
  if (i < 0 && /^[^-]+-[^-]/.test(s) && /_/.test(path.parse(f).name)) i = s.indexOf('-'); // scene style: artist-title
  return i > 0 ? { artist: caps(s.slice(0, i).trim()), title: caps(s.slice(i).replace(/^\s*[-–~]\s*/, '').trim()) } : { artist: '', title: caps(s) };
}
const lead = a => a.split(/\s+(?:feat\.?|ft\.?|featuring|f\/)\s+|\s*[;\/]\s*|\s*\((?:feat|ft)/i)[0].trim();
const djName = a => a.replace(/\s+(presents?|pres\.?|live performance replay|live|in the mix|dj set)\b.*$/i, '').replace(/^\(?live\)?\s+/i, '').trim();
function describe(f, tag, rel, dur) {
  const F = fromFile(f), seg = rel.split(path.sep), k = seg.indexOf('Artists'), folder = k >= 0 && seg.length > k + 2 ? seg[k + 1] : '';
  const good = x => x && !NOBODY.test(norm(x)) && !/www\.|\.com|\.net|\.org/i.test(x); let a = scrub(tag.artist || ''), t = scrub(tag.title || '');
  if (!good(a)) a = good(F.artist) ? F.artist : ''; if (!t || /^(track ?)?\d+$/i.test(t)) t = F.title; t = t.replace(/^[01]\d(\.| -)\s+(?=\S)/, '');
  const set = dur >= SET, o = {};
  if (set) {
    o.date = dateOf(path.parse(f).name.replace(/_/g, ' ')) || dateOf(tag.title || '') || undefined;
    if (F.title.length > t.length || /-(sat|cable|sbd)/i.test(t)) t = F.title; t = t.replace(/-(tdmlive|talion|1king|xds|ptc|eithel|itwt|djk)\b.*$/i, ''); const show = SHOWS.find(([r]) => r.test(path.basename(f).replace(/_/g, ' '))); let m;
    if (show && F.artist && show[0].test(F.artist) && norm(a) !== norm(show[1])) { a = show[1]; t = F.artist + ' - ' + F.title; }
    if (!a && (m = t.match(/^(.{3,40}?)\s*(?:@| live (?:at|in|@) )\s*(.+)$/i))) { a = m[1]; t = 'Live at ' + m[2]; } if (!a && (m = t.match(/(?:mixed|hosted) by (.{3,40}?)(?: cd ?\d| disc|$|[-(])/i))) a = caps(m[1]);
    if (a && EVENT.test(a) && !show) { const ev = a; a = caps(undate(t)).split(/\s+(?:live\b|at\b|dj set\b)|\s*[-(]/i)[0].trim() || a; t = ev; }
    else if (!a || EVENT.test(a) || /\d$/.test(a) || a.length > 60) a = show ? show[1] : good(F.artist) && !EVENT.test(F.artist) ? F.artist : folder || a;
    a = djName(undate(a)).replace(/^@\s*.*$/, '') || a; if (show && show[0].test(a)) a = show[1]; a = ALIAS[norm(a)] || a; if (norm(a) === 'va') a = '';
    t = undate(t).replace(/\s{0,2}\bincl\.? (.+?)( guest ?mix| quest mix| mix)?\)?$/i, (_, g, m) => ` (with ${g.trim()})`).replace(/\((with [^)]*)\($/i, '($1)').replace(/\s*(\(\s*\)|\[\s*\]|[-–,(]\s*)$/g, '').replace(/\s+/g, ' ').trim() || F.title;
    if (show && norm(show[1]) !== norm(a)) o.h = show[1]; if (norm(t) === norm(a)) t = undate(F.title) || t;
  }
  if (!a) a = folder || ''; if (a && norm(t).startsWith(norm(a) + ' ') && t.includes(' - ')) t = t.slice(t.indexOf(' - ') + 3).trim();
  return { a: caps(a), t: caps(t) || path.parse(f).name, ...o };
}
function cue(file) {
  const b = fs.readFileSync(file); let s; try { s = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { s = new TextDecoder('windows-1252').decode(b); }
  const audio = (s.match(/^\s*FILE\s+"?(.+?)"?\s+\w+\s*$/m) || [])[1], out = []; if ((s.match(/^\s*FILE\s/gm) || []).length !== 1) return null;
  for (const b of s.split(/^\s*TRACK\s+\d+/m).slice(1)) { const g = k => (b.match(new RegExp('^\\s*' + k + '\\s+"?(.*?)"?\\s*$', 'm')) || [])[1] || '', i = b.match(/INDEX 01 (\d+):(\d\d):(\d\d)/); if (i) out.push([+i[1] * 60 + +i[2], g('PERFORMER'), g('TITLE')]); }
  return { audio, list: out };
}

module.exports = ({ cfg, DATA, load, save, IMG, pool, UA, serve }) => {
  const roots = cfg.musicRoots || [], cache = load('music-tags.json', {}), art = load('music-art.json', { dj: {}, track: {} }), st = load('music-state.json', { likes: [], lists: [], recent: [], pos: {} });
  let lib = load('music.json', { tracks: [], builtAt: 0 }), at = new Map(), status = { busy: false, step: '', done: 0, total: 0 };
  const index = () => { at = new Map(lib.tracks.map(t => [t.id, t])); }; index();
  const run = (c, a, timeout = 15000) => new Promise((ok, no) => execFile(c, a, { timeout, windowsHide: true, maxBuffer: 2e7 }, (e, o) => e ? no(e) : ok(o)));
  let tA; const saveArt = () => { tA ||= setTimeout(() => { tA = null; save('music-art.json', art); }, 3000); };
  let tS; const saveState = () => { tS ||= setTimeout(() => { tS = null; save('music-state.json', st); }, 2000); };

  async function walk(d, out) { let l; try { l = await fs.promises.readdir(d, { withFileTypes: true }); } catch { return; } const pics = [];
    await Promise.all(l.map(async e => { const p = path.join(d, e.name); if (e.isDirectory()) return walk(p, out); if (IMAGE.test(p)) pics.push(e.name); else if (/\.cue$/i.test(p)) out.cues.push(p); else if (AUDIO.test(p) || VIDEO.test(p)) { try { const s = await fs.promises.stat(p); out.files.push({ p, size: s.size, m: Math.round(s.mtimeMs), added: Math.round(s.birthtimeMs || s.mtimeMs) }); } catch {} } }));
    if (pics.length) out.pics.set(d, pics); }
  async function refresh() {
    if (status.busy) return; status = { busy: true, step: 'Reading your music folder', done: 0, total: 0 };
    try {
      const gone = roots.filter(r => !fs.existsSync(r)); if (gone.length) { status.error = 'Could not find ' + gone.join(', ') + '. Is the drive connected?'; return; }
      const o = { files: [], cues: [], pics: new Map() }; for (const r of roots) await walk(r, o);
      const key = f => f.size + '|' + f.m, todo = o.files.filter(f => !cache[f.p] || cache[f.p].k !== key(f));
      status = { busy: true, step: 'Reading tags', done: 0, total: todo.length };
      await pool(todo, 8, async f => {
        try { const j = JSON.parse(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:format_tags=artist,title,album,album_artist,track,date,genre,disc:stream=codec_name,codec_type:stream_tags=artist,title,album,album_artist,track,date,genre:stream_disposition=attached_pic', '-of', 'json', f.p])), au = (j.streams || []).find(x => x.codec_type === 'audio'), g = {};
          for (const o of [(au || {}).tags, (j.format || {}).tags]) for (const [k, v] of Object.entries(o || {})) g[k.toLowerCase()] = String(v).replace(/\uFFFD/g, '').trim();
          cache[f.p] = { k: key(f), d: Math.round(+j.format.duration || 0), c: au ? au.codec_name : '', v: (j.streams || []).some(x => x.codec_type === 'video' && !(x.disposition || {}).attached_pic) ? 1 : 0, pic: (j.streams || []).some(x => (x.disposition || {}).attached_pic) ? 1 : 0, g }; } catch { cache[f.p] = { k: key(f), bad: 1 }; }
        if (++status.done % 2000 === 0) save('music-tags.json', cache); });
      if (todo.length) save('music-tags.json', cache);
      const cues = new Map(); for (const c of o.cues) try { const q = cue(c); if (q && q.list.length > 1) { const d = path.dirname(c); for (const n of [q.audio && path.parse(q.audio).name, path.parse(c).name]) if (n) cues.set((d + path.sep + n).toLowerCase(), q.list); } } catch {}
      const stem = p => path.dirname(p) + '|' + norm(scrub(path.parse(p).name)), clips = new Set(o.files.filter(f => VIDEO.test(f.p) && (cache[f.p] || {}).c).map(f => stem(f.p)));
      const pic = d => { for (const x of [d, /[\\/](cd|disc) ?\d+[^\\/]*$/i.test(d) ? path.dirname(d) : null]) { const l = x && o.pics.get(x); if (!l) continue; const b = l.find(n => /^(cover|folder|front|album)\.\w+$/i.test(n)) || l.find(n => /front|cover|folder|_large/i.test(n) && !/back|small/i.test(n)) || (l.length === 1 && l[0]); if (b) return path.join(x, b); } };
      const count = {}; for (const f of o.files) count[path.dirname(f.p)] = (count[path.dirname(f.p)] || 0) + 1;
      const tracks = [];
      for (const f of o.files) {
        const c = cache[f.p]; if (!c || c.bad || !c.c || (!VIDEO.test(f.p) && clips.has(stem(f.p)))) continue; // the video already carries this audio
        const root = roots.find(r => f.p.startsWith(r.endsWith(path.sep) ? r : r + path.sep)), rel = path.relative(root, f.p), g = c.g, D = describe(f.p, g, rel, c.d), dir = path.dirname(f.p), cv = count[dir] < 60 && pic(dir), album = scrub(g.album || '').replace(/^va-/i, ''), ext = path.extname(f.p).toLowerCase();
        const tr = { id: id(f.p), t: D.t, a: D.a, m: lead(D.a), d: c.d, f: path.dirname(rel) === '.' ? '' : path.dirname(rel).split(path.sep).join('/'), p: f.p, at: f.added };
        if (c.d >= SET) { tr.set = 1; if (D.date) tr.dt = D.date; if (D.h) tr.h = D.h; } if (album && !tr.set && !/www\.|\.com|soundcloud|youtube/i.test(album)) { tr.al = album; if (g.album_artist && !NOBODY.test(norm(g.album_artist))) tr.aa = g.album_artist; tr.n = (parseInt(g.disc) || +((dir.match(/(?:cd|disc) ?(\d)/i) || [])[1]) || 0) * 100 + (parseInt(g.track) || parseInt(path.basename(f.p)) % 100 || 0); }
        const y = parseInt(g.date); if (y > 1900 && y < 2030) tr.y = y; if (g.genre && !/^\(?\d+\)?$|other|unknown/i.test(g.genre)) tr.g = g.genre.slice(0, 30);
        if (c.v) tr.v = 1; if (/^(alac|wma|pcm_s24|pcm_f|ac3|dts|eac3)/.test(c.c) || !TYPE[ext]) tr.x = 1; if (c.pic) tr.o = 1; if (cv) tr.cv = cv;
        const q = cues.get(path.join(dir, path.parse(f.p).name).toLowerCase()); if (q) tr.cue = q; tracks.push(tr);
      }
      const names = {}; for (const t of tracks) if (t.m) { const k = norm(t.m); ((names[k] ||= {})[t.m] ||= 0); names[k][t.m]++; } // one spelling per artist
      const pick = k => Object.entries(names[k]).sort((a, b) => b[1] + /[^\x00-\x7f]/.test(b[0]) * 50 - a[1] - /[^\x00-\x7f]/.test(a[0]) * 50 || (/[a-z]/.test(b[0]) - /[a-z]/.test(a[0])))[0][0];
      for (const t of tracks) if (t.m) { let k = norm(t.m); if (/^dj /.test(k) && names[k.slice(3)] && k.length > 7) k = k.slice(3); t.m = pick(k); }
      const many = {}; for (const t of tracks) if (t.set && t.m) many[t.m] = (many[t.m] || 0) + 1; const known = Object.keys(many).filter(n => many[n] >= 5 && n.length > 5).map(n => [norm(n), n]).sort((a, b) => b[0].length - a[0].length);
      for (const t of tracks) if (t.set && t.m && !(many[t.m] >= 5)) { const k = known.find(([k]) => (norm(t.m) + ' ').startsWith(k + ' ')); if (k) t.m = k[1]; } // "Blank and Jones and Friends (Week 48)" belongs with Blank & Jones
      INFO.categorize(tracks, cfg, art.genre);
      const own = {}; for (const t of tracks) if (t.set && t.m && !own[norm(t.m)]) { const s = t.f.split('/'), i = s.findIndex(x => norm(x) === norm(t.m)); if (i >= 0) { const c = pic(path.join(path.dirname(t.p), ...Array(s.length - 1 - i).fill('..'))); if (c) own[norm(t.m)] = c; } } // a cover kept in the DJ's own folder
      lib = { tracks, own, builtAt: Date.now() }; index(); save('music.json', lib);
      const djs = [...new Set(tracks.filter(t => t.set && t.m).map(t => t.m))]; status = { busy: true, step: 'Finding DJ photos', done: 0, total: djs.length };
      await pool(djs, 4, async n => { try { await photo(n); } catch {} status.done++; }); save('music-art.json', art);
      let ren = 0; for (const t of tracks) { const h = t.m && art.dj[norm(t.m)]; if (h && h.name && h.name !== t.m && norm(h.name) === norm(t.m) && /&|[^\x00-\x7f]/.test(h.name)) { if (norm(t.a) === norm(t.m)) t.a = h.name; t.m = h.name; ren++; } } // the artist's own spelling
      if (ren) { lib.builtAt = Date.now(); index(); save('music.json', lib); }
      const lost = () => tracks.filter(t => t.c[0] === INFO.NONE && t.m), ask1 = [...new Set(lost().map(t => t.m))].filter(n => (art.genre ||= {})[norm(n)] === undefined); status = { busy: true, step: 'Sorting music into categories', done: 0, total: ask1.length };
      await pool(ask1, 4, async n => { try { const j = await ask('https://api.deezer.com/search/artist?limit=5&q=' + encodeURIComponent(n)), a = (j.data || []).filter(x => same(x.name, n) && x.nb_fan > 50).sort((x, y) => y.nb_fan - x.nb_fan)[0]; let g = 0; if (a) { const c = {}; for (const x of ((await ask(`https://api.deezer.com/artist/${a.id}/albums?limit=40`)).data || [])) if (x.genre_id > 0) c[x.genre_id] = (c[x.genre_id] || 0) + 1; g = +(Object.entries(c).sort((x, y) => y[1] - x[1])[0] || [0])[0]; } art.genre[norm(n)] = g; } catch {} status.done++; });
      if (ask1.length) { save('music-art.json', art); INFO.categorize(tracks, cfg, art.genre); lib.builtAt = Date.now(); save('music.json', lib); }
    } catch (e) { status.error = e.message; console.error('music', e); } finally { status.busy = false; status.step = ''; }
  }

  // ---------- artwork ----------
  let gate = Promise.resolve(); const turn = () => { const g = gate; gate = g.then(() => new Promise(r => setTimeout(r, 130))); return g; };
  async function ask(url) { for (let i = 0; i < 3; i++) { await turn(); let r; try { r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) }); } catch (e) { if (i === 2) throw e; continue; } if (r.status === 429) { await new Promise(r => setTimeout(r, 4000)); continue; } if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json(); if (j.error && j.error.code === 4) { await new Promise(r => setTimeout(r, 5000)); continue; } return j; } throw new Error('busy'); }
  const same = (a, b) => { const k = s => norm(s).replace(/^the /, '').replace(/ /g, ''); return k(a) === k(b); };
  async function people(q) { // everyone who might be this name
    const [d, m] = await Promise.all([ask('https://api.deezer.com/search/artist?limit=8&q=' + encodeURIComponent(q)).catch(() => null), ask('https://api.mixcloud.com/search/?type=user&limit=8&q=' + encodeURIComponent(q)).catch(() => null)]);
    if (!d && !m) throw new Error('offline');
    const out = [...((d || {}).data || []).filter(x => x.picture_big && !/\/artist\/\//.test(x.picture_big)).map(x => ({ name: x.name, fans: x.nb_fan, url: x.picture_big, from: 'Deezer' })), ...((m || {}).data || []).filter(x => x.pictures && x.pictures.extra_large && !/default|defaults/i.test(x.pictures.extra_large)).map(x => ({ name: x.name, fans: 0, url: x.pictures.extra_large, from: 'Mixcloud' }))]; out.partial = !d || !m; return out;
  }
  const asking = new Map();
  function photo(name) { // a picture of the artist or DJ, or null when nobody matches the name exactly
    const k = norm(name); if (!k) return Promise.resolve(null); const h = art.dj[k]; if (h && (h.url || Date.now() - h.ts < 30 * 864e5)) return Promise.resolve(h.url ? h : null);
    if (!asking.has(k)) asking.set(k, (async () => { try {
      const parts = [name, ...name.split(/\s+(?:b2b|vs\.?|presents|pres\.?|with|x|and|&)\s+|,\s*/i)].map(x => x.trim()).filter((x, i, a) => x.length > 2 && a.indexOf(x) === i); let hit = null, partial = false; const solo = q => /\s/.test(q) || q === name || lib.tracks.some(t => t.m && norm(t.m) === norm(q));
      for (const q of parts) { if (!solo(q)) continue; const all = await people(q); partial ||= all.partial; const dj = s => s.replace(/^dj /i, ''), e = all.filter(x => same(x.name, q)), plain = !/\s/.test(q) && q.length < 9;
        hit = e.filter(x => x.from === 'Deezer' && x.fans >= (plain ? 400 : 20)).sort((a, b) => b.fans - a.fans)[0] || (!plain && (e.find(x => x.from === 'Mixcloud') || e[0])) || (/^dj /i.test(q) && all.find(x => x.fans > 500 && same(dj(x.name), dj(q)))) || null; if (hit) break; }
      const set = (cfg.djPictures || {})[name]; if (set !== undefined) hit = set ? { url: set, name, from: 'config' } : null;
      if (!hit && partial) return null; // one site did not answer, so try again another time
      art.dj[k] = hit ? { url: hit.url, name: hit.name, from: hit.from, ts: Date.now() } : { url: null, ts: Date.now() }; saveArt(); return hit ? art.dj[k] : null;
    } finally { asking.delete(k); } })()); return asking.get(k);
  }
  const like = (a, b) => { const A = norm(a).split(' '), B = norm(b).split(' '); return A.filter(x => B.includes(x)).length / Math.max(1, Math.min(A.length, B.length)) >= 0.75; };
  async function cover(t) { // the release a track came from
    const h = art.track[t.id]; if (h !== undefined) return h; let url = null; const title = t.t.replace(/[\[(].*$/, '').replace(/\s+(feat|ft)\.? .*$/i, '').trim();
    if (t.m && title) { if (t.al) { const j = await ask('https://api.deezer.com/search/album?limit=6&q=' + encodeURIComponent((t.aa || t.m) + ' ' + t.al.replace(/[\[(].*$/, ''))); const a = (j.data || []).find(x => like(x.title, t.al) && like(x.artist.name, t.aa || t.m)); if (a) url = a.cover_big; }
      if (!url) { const j = await ask('https://api.deezer.com/search?limit=8&q=' + encodeURIComponent(t.m + ' ' + title)); const a = (j.data || []).find(x => like(x.artist.name, t.m) && like(x.title, title)); if (a) url = a.album.cover_big; } }
    art.track[t.id] = url && !/\/cover\/\//.test(url) ? url : null; saveArt(); return art.track[t.id];
  }
  const doing = new Map();
  const fileFor = k => path.join(IMG, 'm-' + crypto.createHash('sha1').update(k).digest('hex').slice(0, 20));
  async function grab(url) { const f = fileFor(url); if (fs.existsSync(f)) return f; if (!/^https:\/\//.test(url)) return null; const go = () => fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) }), r = await go().catch(go); if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) return null; const b = Buffer.from(await r.arrayBuffer()); if (b.length > 1.5e7) return null; await fs.promises.writeFile(f + '.tmp', b); fs.renameSync(f + '.tmp', f); return f; }
  let busy = 0; const line = []; const shot = async (src, out, ss) => { if (busy >= 3) await new Promise(r => line.push(r)); busy++; try { await run('ffmpeg', ['-v', 'error', ...(ss ? ['-ss', String(ss)] : []), '-i', src, '-map', '0:v:0', '-frames:v', '1', '-vf', "scale='min(600,iw)':-2", '-q:v', '3', '-f', 'mjpeg', '-y', out + '.tmp'], 20000); if (!fs.statSync(out + '.tmp').size) throw 0; fs.renameSync(out + '.tmp', out); return out; } catch { return null; } finally { busy--; (line.shift() || (() => {}))(); } };
  function image(kind, key) {
    const k = kind + key; if (!doing.has(k)) doing.set(k, (async () => { try {
      if (kind === 'dj') { const h = await photo(key).catch(() => null), l = (lib.own || {})[norm(key)]; if (h) return await grab(h.url); if (!l || (art.dj[norm(key)] || {}).from === 'you') return null; const f = fileFor('own' + l); return fs.existsSync(f) ? f : await shot(l, f); }
      const t = at.get(key); if (!t) return null; const f = fileFor('t' + (t.o ? t.id : t.cv || t.id));
      if (fs.existsSync(f)) return f; if (t.o || t.cv) { const r = (t.o && await shot(t.p, f)) || (t.cv && await shot(t.cv, f)); if (r) return r; }
      if (t.set) { const h = t.m && await photo(t.m); return h && await grab(h.url); }
      const u = await cover(t); if (u) return await grab(u); if (t.v) return await shot(t.p, f, Math.max(2, Math.floor(t.d * 0.3))); const h = t.m && await photo(t.m); return h && await grab(h.url);
    } catch { return null; } finally { doing.delete(k); } })()); return doing.get(k);
  }

  const facts = new Map();
  async function info(t) { // what the file says about itself
    st.plays ||= {}; return { ...(await INFO.read(t, run)), plays: st.plays[t.id] || null };
  }
  const extra = t => { if (!facts.has(t.id)) { if (facts.size > 500) facts.clear(); const p = INFO.online(t, ask, like); facts.set(t.id, p); p.catch(() => facts.delete(t.id)); } return facts.get(t.id); };

  // ---------- requests ----------
  const view = () => ({ tracks: lib.tracks.map(({ p, cv, o, ...t }) => (o || cv ? { ...t, o: 1 } : t)), builtAt: lib.builtAt }), state = () => ({ ...st, plays: undefined, status, builtAt: lib.builtAt });
  async function handle(p, u, req, res, json, b) {
    if (b) {
      if (p === '/api/music/like') { st.likes = st.likes.filter(x => x !== b.id); if (b.on && at.has(b.id)) st.likes.unshift(b.id); saveState(); return json(state()); }
      if (p === '/api/music/list') { const n = String(b.name || '').trim().slice(0, 80); if (!n) return json({ error: 'Give the playlist a name.' }, 400); let l = st.lists.find(x => x.name === n); if (b.remove) st.lists = st.lists.filter(x => x !== l); else { if (!l) st.lists.push(l = { name: n, ids: [] }); if (b.add) l.ids.push(...b.add.filter(i => at.has(i) && !l.ids.includes(i))); if (b.drop) l.ids = l.ids.filter(i => i !== b.drop); } saveState(); return json(state()); }
      if (p === '/api/music/played') { if (at.has(b.id)) { const t = at.get(b.id); if (b.start) { const q = (st.plays ||= {})[b.id] || [0, 0]; st.plays[b.id] = [q[0] + 1, Date.now()]; } if (b.start) st.recent = [b.id, ...st.recent.filter(x => x !== b.id)].slice(0, 100); if (t.set) { if (b.t > 30 && b.t < t.d - 60) st.pos[b.id] = Math.round(b.t); else if (b.t >= t.d - 60) delete st.pos[b.id]; } saveState(); } return json({ ok: true }); }
      if (p === '/api/music/rescan') { refresh(); return json(state()); }
      if (p === '/api/music/photo') { const k = norm(b.name); if (!k) return json({ error: 'No name given.' }, 400); if (b.url && !(await grab(b.url).catch(() => null))) return json({ error: 'That link is not a picture I can load. Use a direct https link to an image.' }, 400); art.dj[k] = { url: b.url || null, from: 'you', ts: b.url ? Date.now() : 8e15 }; saveArt(); return json({ ok: true }); }
      return json({ error: 'not found' }, 404);
    }
    if (p === '/api/music') return json(view()); if (p === '/api/music/tracklists') return json(load('tracklists.json', {})); /* collected once by tools/tracklists.js, never looked up live */ if (p === '/api/music/state') return json(state());
    if (p === '/api/music/people') return json((await people(u.searchParams.get('q') || '')).slice(0, 12));
    const q = p.match(/^\/api\/music\/(info|online)\/(\w+)$/); if (q) { const t = at.get(q[2]); if (!t) return json({ error: 'That track is not in the library.' }, 404); try { return json(q[1] === 'info' ? await info(t) : await extra(t)); } catch { return json({ error: q[1] === 'info' ? 'This file could not be read. Is the drive connected?' : 'Deezer did not answer.' }, 502); } }
    const m = p.match(/^\/music\/(file|stream)\/(\w+)$/); if (!m) return json({ error: 'not found' }, 404); const t = at.get(m[2]); if (!t) return json({ error: 'That track is not in the library.' }, 404); if (!fs.existsSync(t.p)) return json({ error: 'File not found. Is the drive connected?' }, 404);
    if (m[1] === 'file') return serve(t.p, req, res, TYPE[path.extname(t.p).toLowerCase()] || 'application/octet-stream');
    const s = Math.max(0, +u.searchParams.get('t') || 0); if (t.v) return await V.pipe({ id: 'm' + t.id, path: t.p }, { t: s, audio: null, burn: '', force: true }, res); // a video the browser can't play as it is
    const ff = spawn('ffmpeg', ['-v', 'error', '-nostdin', ...(s ? ['-ss', String(s)] : []), '-i', t.p, '-map', '0:a:0', '-vn', '-c:a', 'libmp3lame', '-b:a', '256k', '-f', 'mp3', 'pipe:1'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    ff.on('error', () => res.destroy()); res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'Accept-Ranges': 'none' }); ff.stdout.pipe(res); res.on('close', () => ff.kill('SIGKILL'));
  }
  return { refresh, image, handle, progress: () => status, on: roots.length > 0, describe, art, tracks: () => lib.tracks };
};
module.exports.describe = describe;
