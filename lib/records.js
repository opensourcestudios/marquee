// The record shop's stock: your single songs, one copy of each, and the format each one mostly sold on when it came out.
// DJ sets and full album rips are left out. Of the albums, only the songs that were released as singles are stocked.
const fs = require('fs'), path = require('path'); const { norm } = require('./parse');
const DANCE = /trance|house|electronic|techno|drum|bass|hardstyle|disco/i;
// roughly how American sales split between vinyl, cassette and CD in each year (millions of units, albums)
const SOLD = { 1970: [300, 20, 0], 1975: [257, 16, 0], 1980: [323, 110, 0], 1982: [244, 182, 0], 1983: [210, 237, 1], 1984: [205, 332, 6], 1985: [167, 339, 23], 1986: [125, 345, 53], 1987: [107, 410, 102], 1988: [72, 450, 150], 1989: [35, 446, 207], 1990: [12, 442, 287], 1991: [5, 360, 333], 1992: [2, 366, 408], 1994: [2, 345, 662], 1996: [3, 225, 779], 2000: [2, 76, 943], 2005: [1, 3, 705], 2010: [4, 0, 253], 2015: [17, 0, 125], 2020: [23, 0, 32], 2021: [40, 0, 47], 2022: [41, 0, 33], 2025: [43, 0, 33] };
const market = (y, dance) => { const k = Object.keys(SOLD).map(Number), a = k.filter(q => q <= y).pop() ?? k[0], b = k.find(q => q > y) ?? a, t = b > a ? Math.min(1, Math.max(0, (y - a) / (b - a))) : 0, m = SOLD[a].map((v, i) => v + (SOLD[b][i] - v) * t), s = m[0] + m[1] + m[2]; const r = m.map(v => v / s); return dance && y >= 1984 && y <= 2008 ? [0.55, 0.1 * r[1], 0.4] : r; }; // dance records lived on 12 inch singles until downloads took over
const format = (y, cat, n = [0, 0, 0]) => { const m = market(y, DANCE.test(cat || '')), s = m.map((v, i) => v * Math.sqrt(1 + (n[i] || 0))), k = s.indexOf(Math.max(...s)); return ['vinyl', 'cassette', 'cd'][k]; };

const JUNK = /\s*[([](?:[^)\]]*\b(?:official|audio|video|lyrics?|hq|hd|explicit|dirty|clean|320|kbps|rip|remaster(?:ed)?(?: \d+)?|\d{4} remaster|prod\b|original(?: (?:mix|version))?|album version|feat|ft|featuring|with)\b[^)\]]*)[)\]]/gi;
const plain = s => s.replace(JUNK, '').replace(/\s+(?:feat\.?|ft\.?|featuring)\s.*$/i, '').replace(/\s{2,}/g, ' ').trim(), key = t => norm((t.m || t.a).replace(/^the /i, '')) + '|' + norm(plain(t.t));
// names as people typed them: "[hardtrance] G-2000", "(New) Drake (2016)", "I Ran (So Far Away) [1982]"
const tidy = t => { let y = 0; const trim = s => { const o = s; for (let i = 0; i < 3; i++) s = s.replace(/^\s*(?:\[[^\]]*\]|\((?:new|hot|hq|exclusive|official)[^)]*\))\s*(?=\S)/i, '').replace(/\s*[([]((?:19[5-9]|20[0-2])\d)[)\]]\s*$/, (m, d) => { y = +d; return ''; }).replace(/\s*(?:[-_ ]+(?:pr|cdq|dirty|hq|320)|\*?out now!*\*?)\s*$/i, ''); return s.trim() || o; }, r = { ...t, t: trim(t.t || ''), a: trim(t.a || ''), m: trim(t.m || '') }; const vevo = s => s.replace(/\s*vevo$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2'); for (const k of ['a', 'm']) if (/vevo$/i.test(r[k]) && vevo(r[k])) r[k] = vevo(r[k]);
  const cut = r.t.match(/^(.{2,60}?)\s+[-\u2013\u2014]\s+(\S.*)$/); if (cut) { const p = norm(cut[1]).replace(/ /g, ''), who = norm(r.m).replace(/ /g, ''); if (/vevo$/i.test(t.m || '')) { r.t = cut[2]; r.m = r.a = cut[1]; } else if (p && who && (p === who || p.startsWith(who) && /^(.*?)(,|&| x | and | ft| feat)/i.test(cut[1]))) { r.t = cut[2]; if (p === who) r.m = cut[1]; } } if (y && !r.y) r.y = y; return r; };
function choose(tracks, singles = {}) { // singles: { artist: [titles released as singles] }
  const own = tracks.map(tidy).filter(t => !t.set && t.a && t.m && t.d >= 75 && t.d <= 720 && !/(^|\/)sets?(\/|$)/i.test(t.f) && !/^(track ?)?\d+$/i.test(t.t) && !/www\.|\.com\b/i.test(t.a + t.t) && norm(plain(t.t))), n = {}; for (const t of own) if (t.al) { const k = t.f + '|' + norm(t.al); n[k] = (n[k] || 0) + 1; }
  const album = t => t.al && n[t.f + '|' + norm(t.al)] >= 5, S = Object.fromEntries(Object.entries(singles).map(([a, l]) => [a, new Set(l.map(x => norm(plain(x))))])), out = new Map(), from = new Set();
  const good = t => (t.o || t.cv ? 2 : 0) + (t.y ? 1 : 0) + (t.al ? 1 : 0) + (t.x || t.v ? -2 : 0);
  for (const t of own) { if (album(t)) { from.add(t.m); if (!(S[norm(t.m)] || new Set()).has(norm(plain(t.t)))) continue; } const k = key(t), o = out.get(k); if (!o || good(t) > good(o)) out.set(k, t); }
  return { list: [...out.values()], artists: [...from] }; }

module.exports = ({ DATA, IMG, load, tracks }) => {
  const file = path.join(DATA, 'records.json'); let seen = 0, facts = { songs: {}, singles: {} }, made = null;
  const read = () => { let m = 0; try { m = fs.statSync(file).mtimeMs; } catch {} if (m !== seen) { facts = load('records.json', { songs: {}, singles: {} }); seen = m; made = null; } return facts; };
  function list() { const F = read(), T = tracks(); if (made && made.T === T) return made.l; const l = choose(T, F.singles).list.map(t => { const s = F.songs[t.id] || {}, y = s.y || (t.y > 1949 && t.y < 2027 ? t.y : 0), dance = DANCE.test(t.c[0] || ''), guess = y || ((q => q ? 1905 + +q[1] : dance ? 2008 : 2013)(t.f.match(/(?:^|[^0-9]|19)([5-9]0)s/))); return { id: t.id, t: plain(t.t) || t.t, a: t.a, m: t.m, d: t.d, y: y || null, c: t.c[0], f: s.f || format(guess, t.c[0], s.n), al: s.al || t.al || '', lb: s.lb || '', n: s.n, art: s.art || '', no: s.none && !s.art ? 1 : 0, x: t.x, sure: s.y ? 1 : 0 }; }); made = { T, l }; return l; }
  const art = id => { const f = path.join(IMG, 'rec', id + '.jpg'); return /^\w+$/.test(id) && fs.existsSync(f) ? f : null; }, bare = id => { const s = read().songs[id]; return !!(s && s.none && !s.art); }; // bare: looked everywhere, no sleeve
  return { list, art, bare };
};
Object.assign(module.exports, { choose, format, plain, tidy, DANCE });
