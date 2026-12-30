// Finds each title online (TMDB, then Wikidata) and gathers art, plot, cast and scores. Only titles and years are sent.
const { norm } = require('./parse');
const UA = { 'User-Agent': require('./agent') };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(url, opt = {}, tries = 3) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(25000), ...opt });
      if (r.status === 404) return null; if (r.status === 401) throw Object.assign(new Error('The key was not accepted'), { final: true });
      if (r.status === 429 && i < tries - 1) { await sleep(Math.min(60, +r.headers.get('retry-after') || 5) * 1000 + 300); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) { if (e.final || i >= tries - 1) throw e; await sleep(700 * (i + 1) ** 2); }
  }
}
const T = require('./tmdb')({ get, UA }), memo = new Map(); // memo: details already fetched while matching
const halt = { on: false }; // set while the folders are being changed
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length && !halt.on) { const k = i++; await fn(items[k], k); } })); }

const ROM = { ii: '2', iii: '3', iv: '4', vi: '6', vii: '7', viii: '8', ix: '9', two: '2', three: '3', one: '1', vol: '', part: '', chapter: '', episode: '', the: '', a: '', and: '' };
const toks = s => norm(s).split(' ').map(t => t in ROM ? ROM[t] : t).filter(Boolean);
function sim(a, b) {
  const A = toks(a), B = toks(b); if (!A.length || !B.length) return norm(a) === norm(b) ? 1 : 0;
  if (A.join('') === B.join('')) return 1;
  const n = A.filter(t => B.includes(t)).length, dice = 2 * n / (A.length + B.length), min = Math.min(A.length, B.length);
  return Math.max(dice, n === min && min >= 2 ? 0.86 : n === min && B.length === 1 ? 0.6 : 0);
}
const yearOf = m => parseInt((m.releaseInfo || m.year || '').toString().slice(0, 4)) || null;
function score(c, m, rank) {
  let s = Math.max(sim(c.title, m.name), m.orig ? sim(c.title, m.orig) : 0); const y = yearOf(m);
  if (c.year && y) { const d = Math.abs(c.year - y); s += d === 0 ? 0.12 : d === 1 ? 0.05 : d === 2 ? -0.08 : -0.4; }
  return s - rank * 0.012;
}

function variants(c) {
  const v = [c.title], t = c.title;
  for (const p of t.split(/\s+(?:-|aka|a k a)\s+/i)) if (p !== t && p.length > 3) v.push(p);
  v.push(t.replace(/^\d{1,2}(?=\D{4})\s*/, ''), t.replace(/\b(part )?\d$/i, '').trim(), t.replace(/^(imax|the)\s*-?\s*/i, ''), t.replace(/'s\b/g, ''), t.replace(/\d{3,}$/, ''));
  return [...new Set(v.filter(x => x.length > 1))].map((title, i) => ({ title, year: c.year, i }));
}
// Titles TMDB could not place are looked up on Wikidata together, by name and alias, in a few large queries.
const small = new Set('a an and at by for from in of on or the to vs with'.split(' '));
const cased = t => t.split(' ').map((w, i) => i && small.has(w.toLowerCase()) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1)).join(' ');
async function wikidata(groups) {
  const names = c => { const w = c.title.split(' '), t = [c.title, c.title.replace(/\s+-\s+/g, ': '), c.title.replace(/\s+-\s+/g, ' '), c.title.replace(/\bvs\b/i, 'vs.'), ...[1, 2, 3].filter(k => w.length > k + 0).map(k => w.slice(0, k).join(' ') + ': ' + cased(w.slice(k).join(' ')))]; return [...new Set([...t, ...t.map(cased)])]; };
  const all = [...new Set(groups.flatMap(g => candsOf(g).slice(0, 2).flatMap(names)))], found = {}, out = new Map();
  for (let i = 0; i < all.length; i += 150) for (const r of await sparql(`SELECT DISTINCT ?l ?id ?d WHERE{VALUES ?l {${all.slice(i, i + 150).map(x => JSON.stringify(x) + '@en').join(' ')}} ?f rdfs:label|skos:altLabel ?l; wdt:P345 ?id. FILTER(STRSTARTS(?id,"tt")) OPTIONAL{?f wdt:P577 ?d}}`))
    (found[r.l.value] ||= []).push({ id: r.id.value, y: r.d ? +r.d.value.slice(0, 4) : null });
  for (const g of groups) for (const c of candsOf(g).slice(0, 2)) {
    const h = names(c).flatMap(n => found[n] || []), ids = new Set(h.map(x => x.id));
    const hit = c.year ? h.find(x => x.y === c.year) || h.find(x => x.y && Math.abs(x.y - c.year) <= 1) || (ids.size === 1 && h.find(x => !x.y)) : ids.size === 1 && h[0];
    if (hit && !out.has(g.key)) out.set(g.key, { s: 0.85, id: hit.id, via: 'wikidata' });
  }
  return out;
}
const candsOf = g => Array.isArray(g.alias) ? [{ title: g.alias[0], year: g.alias[1] }] : g.cands;
async function match(g) {
  if (g.alias && g.alias.id && g.alias.name) return { s: 1, id: g.alias.id, via: 'alias' };
  if (typeof g.alias === 'string') return { s: 1, id: g.alias, via: 'alias' };
  if (g.alias && !Array.isArray(g.alias)) return { s: 1, id: g.alias.id || null };
  const type = g.type === 'series' ? 'series' : 'movie'; let best = null;
  for (const c of candsOf(g)) for (const v of variants(c)) {
    for (const y of v.year ? [v.year, null] : [null]) { // the year narrows it down; without it, a film whose file has the wrong year is still found
      (await T.search(type, v.title, y)).forEach((m, k) => { const s = score(v, m, k) - v.i * 0.02; if (!best || s > best.s) best = { s, id: m.id }; });
      if (best && best.s >= 0.98) return settle(best, type);
    }
  }
  return best && best.s >= 0.74 ? settle(best, type) : null;
}
// Titles are kept under their IMDb number, which Wikidata and OMDb also understand. That comes with the details, so those are kept for the next step.
async function settle(best, type) { const d = await T.details(best.id, type); if (!d) return null; memo.set(d.id, d); return { s: best.s, id: d.id }; }
async function details(id, type) { const d = memo.get(id); if (d) { memo.delete(id); return d; } return T.details(id, type); }
async function sparql(q) { const r = await get('https://query.wikidata.org/sparql', { method: 'POST', headers: { ...UA, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'query=' + encodeURIComponent(q), signal: AbortSignal.timeout(58000) }); return r.results.bindings; }
async function enrich(titles) { // Rotten Tomatoes scores and wider cast, in batches
  const ids = Object.keys(titles).filter(i => i.startsWith('tt')), batches = []; for (let i = 0; i < ids.length; i += 60) batches.push(ids.slice(i, i + 60));
  let failed = 0;
  await pool(batches, 3, async b => {
    const V = `VALUES ?i {${b.map(x => `"${x}"`).join(' ')}} ?f wdt:P345 ?i.`;
    try {
      const pick = {};
      for (const r of await sparql(`SELECT ?i ?s ?rk ?d ?m ?rt ?en WHERE{${V} OPTIONAL{?f rdfs:label ?en. FILTER(lang(?en)="en")} OPTIONAL{?f wdt:P1258 ?rt} OPTIONAL{?f p:P444 ?st. ?st ps:P444 ?s; pq:P447 wd:Q105584; wikibase:rank ?rk. OPTIONAL{?st pq:P459 ?m} OPTIONAL{?st pq:P585 ?d}}}`)) {
        const t = titles[r.i.value]; if (r.rt) t.rtPath = r.rt.value; if (r.en && !t.alt && sim(t.name, r.en.value) < 0.5) { t.alt = t.name; t.name = r.en.value; }
        const pc = r.s && r.s.value.match(/^(\d{1,3}) ?%$/); if (!pc || (r.m && /Q108403540$/.test(r.m.value)) || /Deprecated/.test(r.rk.value)) continue;
        const w = (/Preferred/.test(r.rk.value) ? '2' : '1') + (r.d ? r.d.value : ''); if (!pick[t.id] || w > pick[t.id]) { pick[t.id] = w; t.rt = +pc[1]; }
      }
      for (const i of b) titles[i].v = 2;
    } catch { failed++; }
    try {
      for (const r of await sparql(`SELECT ?i ?n (SAMPLE(?im) AS ?img) (SAMPLE(?ch) AS ?role) (MIN(?o) AS ?ord) (MAX(?sl) AS ?fame) WHERE{${V} ?f p:P161 ?st. ?st ps:P161 ?p. ?p rdfs:label ?n; wikibase:sitelinks ?sl. FILTER(lang(?n)="en") OPTIONAL{?p wdt:P18 ?im} OPTIONAL{?st pq:P1545 ?o} OPTIONAL{?st pq:P453/rdfs:label ?c1. FILTER(lang(?c1)="en")} OPTIONAL{?st pq:P4633 ?c2} BIND(COALESCE(?c1,?c2) AS ?ch)} GROUP BY ?i ?n ORDER BY DESC(?fame)`)) {
        const t = titles[r.i.value], n = r.n.value; let p = t.cast.find(x => norm(x.name) === norm(n)); if (!p) { if (t.cast.length >= 14) continue; t.cast.push(p = { name: n }); }
        if (r.img && !p.img) p.img = decodeURIComponent(r.img.value.split('/').pop()); if (r.role && !p.role) p.role = r.role.value;
      }
    } catch { failed++; }
  });
  return failed;
}
async function series(titles) { // which film series each title belongs to, and its direct sequels
  const ids = Object.keys(titles).filter(i => i.startsWith('tt')), batches = []; for (let i = 0; i < ids.length; i += 200) batches.push(ids.slice(i, i + 200)); let failed = 0;
  await pool(batches, 3, async b => { try {
    const got = Object.fromEntries(b.map(i => [i, { s: {}, next: [] }]));
    for (const r of await sparql(`SELECT DISTINCT ?i ?s ?sl ?x WHERE{VALUES ?i {${b.map(x => `"${x}"`).join(' ')}} ?f wdt:P345 ?i. {?f wdt:P179 ?s. ?s rdfs:label ?sl. FILTER(lang(?sl)="en")} UNION {?f wdt:P155|wdt:P156 ?n. ?n wdt:P345 ?x} UNION {?f p:P179/(pq:P155|pq:P156) ?n. ?n wdt:P345 ?x}}`)) { const g = got[r.i.value]; if (r.s) g.s[r.s.value.split('/').pop()] = r.sl.value; if (r.x) g.next.push(r.x.value); }
    for (const i of b) titles[i].ser = got[i]; } catch (e) { failed++; console.error('series', e.message); } });
  return failed;
}
async function omdb(id, key) { const r = await get(`https://www.omdbapi.com/?i=${id}&apikey=${encodeURIComponent(key)}`, {}, 1); const rt = r && (r.Ratings || []).find(x => x.Source === 'Rotten Tomatoes'); return { rt: rt ? parseInt(rt.Value) : null, imdb: parseFloat(r && r.imdbRating) || null }; }
module.exports = { T, halt, sim, series, match, wikidata, details, enrich, omdb, pool, UA, sparql };
