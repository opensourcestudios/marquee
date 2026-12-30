// The Movie Database (TMDB). Each person uses their own free key. Its terms allow saved copies for six months at most, so server.js clears them before that.
const API = 'https://api.themoviedb.org/3', PIC = 'https://image.tmdb.org/t/p/', ID = /^(tt|mv|tv)\d+$/; // tt = IMDb number, mv and tv = TMDB number for the few titles without one
const SIZE = { poster: 'w500', bg: 'w1280', bgs: 'w780', logo: 'w500', still: 'w300', person: 'w185' };
const GENRE = { 'Science Fiction': ['Sci-Fi'], 'Sci-Fi & Fantasy': ['Sci-Fi', 'Fantasy'], 'Action & Adventure': ['Action', 'Adventure'], 'War & Politics': ['War'], Kids: ['Family'], 'TV Movie': [] };

module.exports = ({ get, UA }) => {
  let key = ''; const seen = new Map(); // posters of recent search results, for the Fix match window
  const valid = k => /^[0-9a-f]{32}$/i.test(k) || /^[\w-]+\.[\w-]+\.[\w-]+$/.test(k); // the short API key, or the long read access token
  const auth = (path, q, k) => { const u = new URL(API + path), long = k.includes('.'); for (const [n, v] of Object.entries(q)) if (v != null && v !== '') u.searchParams.set(n, v); if (!long) u.searchParams.set('api_key', k); return [u.href, { headers: { ...UA, Accept: 'application/json', ...(long ? { Authorization: 'Bearer ' + k } : {}) } }]; };
  const ask = (path, q = {}) => { if (!key) throw new Error('No TMDB key'); return get(...auth(path, q, key)); };
  async function check(k) { const [u, o] = auth('/configuration', {}, k), r = await fetch(u, { ...o, signal: AbortSignal.timeout(15000) }); if (r.status === 401 || r.status === 403) return false; if (!r.ok) throw new Error('TMDB is not answering at the moment. Try again in a minute.'); return true; }
  const pic = (kind, p) => /^\/[\w-]+\.(jpe?g|png|webp)$/i.test(p || '') ? PIC + SIZE[kind] + p : null;
  const genres = l => [...new Set((l || []).flatMap(g => GENRE[g.name] || [g.name]))], year = d => parseInt(String(d || '').slice(0, 4)) || null;
  const brief = (type, m) => { const o = { id: (type === 'series' ? 'tv' : 'mv') + m.id, name: m.title || m.name, orig: m.original_title || m.original_name, releaseInfo: String(year(m.release_date || m.first_air_date) || ''), date: m.release_date || m.first_air_date || '', poster: m.poster_path || '' }; return o; };
  async function search(type, q, y) {
    const tv = type === 'series', r = await ask(tv ? '/search/tv' : '/search/movie', { query: q, include_adult: 'false', [tv ? 'first_air_date_year' : 'year']: y });
    const l = (r && r.results || []).slice(0, 15).map(m => brief(type, m)); for (const m of l) seen.set(m.id, m); while (seen.size > 300) seen.delete(seen.keys().next().value); return l;
  }
  async function films(path, q = {}) { const r = await ask(path, { ...q, include_adult: 'false' }); return (r && r.results || []).map(m => brief('movie', m)); }
  // everything about one title. small leaves out artwork choices, trailers and episodes
  async function details(id, type, small) {
    if (!ID.test(id)) return null; let tv = id.startsWith('tv') || (id.startsWith('tt') && type === 'series'), n = id.slice(2);
    if (id.startsWith('tt')) { const f = await ask('/find/' + id, { external_source: 'imdb_id' }); if (!f) return null; const film = (f.movie_results || [])[0], show = (f.tv_results || [])[0]; if (!film && !show) return null; tv = tv ? !!show : !film; n = (tv ? show : film).id; }
    const base = (tv ? '/tv/' : '/movie/') + n, m = await ask(base, { append_to_response: [tv ? 'aggregate_credits' : 'credits', 'external_ids', ...(small ? [] : ['videos', 'images'])].join(','), include_image_language: small ? null : 'en,null' }); if (!m || !(m.title || m.name)) return null;
    const c = m.credits || m.aggregate_credits || {}, crew = (...jobs) => [...new Set((c.crew || []).filter(p => jobs.includes(p.job) || (p.jobs || []).some(j => jobs.includes(j.job))).map(p => p.name))], tt = (m.external_ids || {}).imdb_id;
    const first = year(m.release_date || m.first_air_date), last = tv && !m.in_production ? year(m.last_air_date) : null, logo = ((m.images || {}).logos || []).find(l => l.iso_639_1 === 'en' && /\.png$/i.test(l.file_path)), clips = ((m.videos || {}).results || []).filter(v => v.site === 'YouTube' && /^[\w-]{6,20}$/.test(v.key || '')), clip = clips.find(v => v.type === 'Trailer' && v.official) || clips.find(v => v.type === 'Trailer') || clips.find(v => v.type === 'Teaser');
    const o = { id: id.startsWith('tt') ? id : /^tt\d+$/.test(tt || '') ? tt : id, tmdb: +n, name: m.title || m.name, year: first, years: tv ? first + (last ? last === first ? '' : '–' + last : m.in_production ? '–' : '') : String(first || ''), date: m.release_date || m.first_air_date || '', plot: m.overview || '', genres: genres(m.genres),
      cast: (c.cast || []).slice(0, 14).map(p => ({ name: p.name, ...(p.profile_path ? { img: p.profile_path } : {}), ...((p.character || ((p.roles || [])[0] || {}).character) ? { role: p.character || p.roles[0].character } : {}) })),
      director: tv ? [...new Set((m.created_by || []).map(p => p.name))] : crew('Director'), writer: crew('Screenplay', 'Writer', 'Story', 'Novel').slice(0, 5), runtime: m.runtime || (m.episode_run_time || [])[0] || null,
      imdb: m.vote_count >= 10 && m.vote_average ? Math.round(m.vote_average * 10) / 10 : null, by: 'TMDB', country: (m.production_countries || []).map(x => x.name).slice(0, 3).join(', '), awards: '', trailer: clip ? clip.key : null, poster: m.poster_path || '', bg: m.backdrop_path || '', logo: logo ? logo.file_path : '', ts: Date.now(), got: Date.now() };
    if (tv && !small) { o.videos = []; const s = (m.seasons || []).map(x => x.season_number).filter(x => x > 0); // seasons come twenty at a time
      for (let i = 0; i < s.length; i += 20) { const part = s.slice(i, i + 20), r = await ask(base, { append_to_response: part.map(x => 'season/' + x).join(',') }); for (const x of part) for (const e of ((r || {})['season/' + x] || {}).episodes || []) o.videos.push({ s: x, e: e.episode_number, name: e.name || '', plot: e.overview || '', still: e.still_path || '' }); } }
    return o;
  }
  return { ID, valid, check, pic, search, films, details, seen: id => seen.get(id), use: k => { key = k || ''; }, on: () => !!key };
};
