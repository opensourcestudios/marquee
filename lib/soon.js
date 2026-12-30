// Films that are not in the collection: new releases, announced films, missing parts of owned series, and well-loved ones. Rebuilt every two days.
const DAY = 864e5, norm = s => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ''), iso = t => new Date(t).toISOString().slice(0, 10);
module.exports = ({ M, load, save, owned, series }) => {
  const T = M.T; let data = load('soon.json', { at: 0, list: [] }), busy = null, tried = 0;
  async function build() {
    const { ids, names } = owned(), now = Date.now(), pick = new Map(), have = m => { const y = +String(m.year || m.releaseInfo).slice(0, 4), n = norm(m.name); return ids.has(m.id) || [y - 1, y, y + 1].some(x => names.has(n + '|' + x)); };
    const pages = async (n, path, q) => { const l = []; await M.pool(Array.from({ length: n }, (_, i) => i + 1), 4, async page => { try { l[page] = await T.films(path, { ...q, page }); } catch {} }); return l.flat().filter(Boolean); };
    const some = { 'vote_count.gte': 40, sort_by: 'popularity.desc' };
    const [soon, fresh, best] = [await pages(7, '/discover/movie', { 'primary_release_date.gte': iso(now + DAY), sort_by: 'popularity.desc' }), await pages(7, '/discover/movie', { ...some, 'primary_release_date.gte': iso(now - 430 * DAY), 'primary_release_date.lte': iso(now) }), await pages(12, '/movie/top_rated')];
    const lim = { new: 105, soon: 105, gaps: 70, best: 140 }, want = [], seen = new Set(), add = (l, cat) => { let n = 0; for (const m of l) if (n < lim[cat] && !seen.has(m.id) && !have(m)) { seen.add(m.id); want.push([m.id, cat]); n++; } };
    add(soon, 'soon'); add(fresh, 'new'); add(best, 'best'); for (const i of series().slice(0, 90)) want.push([i, 'gaps']);
    await M.pool(want, 6, async ([i, cat]) => { try { const m = await T.details(i, 'movie', true); if (!m || !m.year || !m.poster || pick.has(m.id) || have(m) || (cat === 'gaps' && (!m.date || m.date > iso(now)))) return;
      pick.set(m.id, { id: m.id, tmdb: m.tmdb, name: m.name, year: m.year, date: m.date || null, cat, plot: m.plot.slice(0, 420), genres: m.genres.slice(0, 3), cast: m.cast.map(p => p.name).slice(0, 4), director: m.director.slice(0, 2), imdb: m.imdb, by: m.by, poster: m.poster }); } catch {} });
    const n = {}, order = new Map(want.map(([i], k) => [i, k])), list = [...pick.values()].sort((a, b) => (order.get(a.id) ?? order.get('mv' + a.tmdb)) - (order.get(b.id) ?? order.get('mv' + b.tmdb))).filter(x => (n[x.cat] = (n[x.cat] || 0) + 1) <= lim[x.cat]);
    if (list.length < 40) throw new Error('too few films came back'); // keep the previous wall if the service is down
    data = { at: Date.now(), list }; save('soon.json', data);
  }
  const refresh = () => { if (!T.on() || Date.now() - tried < 6e4) return busy; tried = Date.now(); return busy ||= build().catch(e => console.error('Film wall:', e.message)).finally(() => { busy = null; }); };
  return { list() { if (Date.now() - data.at > 2 * DAY) refresh(); const { ids } = owned(); return { at: data.at, busy: !!busy, list: data.list.filter(m => !ids.has(m.id)) }; }, refresh, find: id => data.list.find(m => m.id === id), expire(old) { if (data.list.length && data.at < old) { data = { at: 0, list: [] }; save('soon.json', data); } } };
};
