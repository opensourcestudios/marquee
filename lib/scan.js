// Walks the library folders and groups files into movies, series and clips. Read-only.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const P = require('./parse');
const id = s => crypto.createHash('sha1').update(s.toLowerCase()).digest('hex').slice(0, 14);

async function walk(dir, skip, out = []) {
  let ents; try { ents = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return out; }
  await Promise.all(ents.map(async e => {
    const f = path.join(dir, e.name);
    if (skip.some(r => r.test(f))) return;
    if (e.isDirectory()) return walk(f, skip, out);
    if (e.isFile() && P.VIDEO.has(path.extname(e.name).toLowerCase())) {
      try { const st = await fs.promises.stat(f); out.push({ path: f, size: st.size, added: Math.round(Math.max(st.birthtimeMs, 0) || st.mtimeMs) }); } catch {}
    }
  }));
  return out;
}

module.exports = async function scan(cfg, aliasFile) {
  const skip = cfg.exclude.map(r => ({ test: p => p.toLowerCase().includes(r.toLowerCase()) }));
  const files = [];
  for (const r of cfg.roots) await walk(r, skip, files);
  files.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  const rootOf = p => cfg.roots.find(r => p.startsWith(r.endsWith(path.sep) ? r : r + path.sep));
  const biggest = {};
  for (const f of files) { const d = path.dirname(f.path); biggest[d] = Math.max(biggest[d] || 0, f.size); }
  const films = {}; // how many separate films sit under each folder
  for (const f of files) if (!/sample/i.test(f.path) && !f.path.split(path.sep).some(d => P.EXTRA_DIR.test(d)) && f.size > 2e8) { const k = path.dirname(f.path).replace(/[\\/](cd|disc) ?\d$/i, '') + '|' + (P.discPart(f.path) ? 'parts' : f.path); for (let d = path.dirname(f.path); d.length > 3; d = path.dirname(d)) (films[d] ||= new Set()).add(k); }
  let named = {}; try { named = JSON.parse(fs.readFileSync(aliasFile, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { if (e.code !== 'ENOENT') console.error('aliases.json could not be read:', e.message); }
  const aliases = Object.entries(named).filter(([k]) => k !== '_help').map(([k, v]) => [new RegExp(k, 'i'), v]);
  const groups = new Map(), extras = [];
  const add = (key, base, file) => { if (!groups.has(key)) groups.set(key, { key, files: [], ...base }); groups.get(key).files.push(file); };

  for (const f of files) {
    const root = rootOf(f.path), seg = path.relative(root, f.path).split(path.sep);
    const file = path.parse(f.path), dirs = seg.slice(0, -1), MB = f.size / 1048576;
    f.id = id(f.path); f.shelf = seg.length > 1 ? seg[0] : path.basename(root); f.q = P.quality(f.path);
    const xs = dirs.findIndex(d => P.EXTRA_DIR.test(d)), isSample = /(^|[^a-z])sample\d*([^a-z]|$)/i.test(file.name) && MB < 400;
    if (isSample || /^sample/i.test(dirs[xs] || '')) continue;
    const plain = file.name.replace(/\s*\((\d+p)?_.*$|\s*\(\d+p_\d+fps.*$/, ''); // names left by download tools
    const film = MB > 500 && /\b(19|20)\d\d\)?$/.test(plain), inClips = cfg.clipFolders.some(c => dirs.includes(c));
    if (inClips || (!film && (/(H264|AV1)-\d+kbit|VP9/i.test(file.name) || /[_ ]\d{12,}$/.test(file.name) || (MB < 60 && !(biggest[file.dir] > f.size * 4) && !P.parseTitle(file.name).year && !P.parseEpisode(file.name))))) {
      const t = P.tidy(file.name.replace(/\((\d+p)?_.*$/, '').replace(/_/g, ' ')); add('c:' + f.id, { type: 'clip', cands: [{ title: t }] }, f); continue;
    }
    const xi = dirs.findIndex(d => P.EXTRA_DIR.test(d));
    if (xi > 0 || /^X\d\d - /.test(file.name)) { extras.push({ id: f.id, path: f.path, name: file.name, size: f.size, dir: path.join(root, ...(xi > 0 ? dirs.slice(0, xi) : dirs)) }); continue; }
    if (MB < 25 && biggest[file.dir] > f.size * 4) continue;

    let ep = P.parseEpisode(file.name.replace(/^\[[^\]]*\][ ._-]*|^\d\. (?=.* S\d)/, '')); const sx = !ep && /^(tv|shows|series|tv shows|television)$/i.test(dirs[0] || path.basename(root)) && file.name.match(/^(\d)(\d\d)(?:\+\d+)? - (.+)$/);
    if (sx) ep = { show: '', season: +sx[1], episode: +sx[2], rest: sx[3] };
    if (!ep && dirs.length && /\bS\d\dE\d\d\b/i.test(dirs[dirs.length - 1])) ep = P.parseEpisode(dirs[dirs.length - 1]);
    if (ep) {
      let show = P.parseTitle(ep.show || ''), from = ep.show;
      if (!P.norm(show.title)) { for (const d of [...dirs].reverse()) { const t = P.parseTitle(d.replace(/\b(S\d+|Season ?\d+).*$/i, '')); if (P.norm(t.title)) { show = t; break; } } }
      let season = ep.season; if (season == null) { const m = f.path.match(/season ?(\d+)|\bS(\d\d)\b/i); season = m ? +(m[1] || m[2]) : 1; }
      f.season = season; f.episode = ep.episode; f.epTitle = P.epTitle(ep.rest);
      add('s:' + P.norm(show.title), { type: 'series', cands: [show] }, f); continue;
    }
    const inMovieDir = /\bmovies?\b/i.test(dirs[dirs.length - 1] || '') && dirs.length > 2 && /\((19|20)\d\d/.test(file.name);
    const seriesDir = !inMovieDir && dirs.find(d => /\b(S\d\d\b|season ?\d|complete series|all \d+ eps|vol\d+-vol\d+)/i.test(d));
    if (seriesDir) {
      const show = P.parseTitle(seriesDir.replace(/\b(S\d\d|season ?\d).*$/i, '').replace(/^\[[^\]]*\]\s*/, ''));
      const m = file.name.match(/(?:^|\D)(\d{1,3})(?!\d|p|bit)/); const d = file.name.match(/disc ?(\d)/i);
      f.season = 1; f.episode = d ? +d[1] : m ? +m[1] : 0; f.epTitle = P.epTitle(file.name.replace(/^\d+[ .\-]+/, ''));
      add('s:' + P.norm(show.title), { type: 'series', cands: [show] }, f); continue;
    }
    f.part = P.discPart(f.path);
    const cands = []; const push = n => { const c = P.parseTitle(n); if (P.norm(c.title) && !cands.some(x => P.norm(x.title) === P.norm(c.title) && x.year === c.year)) cands.push(c); };
    push(file.name);
    if (inMovieDir) dirs.length = 0;
    for (let i = dirs.length - 1; i >= 0 && dirs.length - i <= 2; i--) if (!/^(cd|disc) ?\d$/i.test(dirs[i]) && (films[path.join(root, ...dirs.slice(0, i + 1))] || { size: 0 }).size < 2 && !/\b(collection|quadrilogy|trilogy|movie pack|box set|universe)\b/i.test(P.unscene(dirs[i]))) push(dirs[i]);
    const strong = cands.filter(c => c.year); // names carrying a year identify the film best
    const ordered = f.part && !strong.includes(cands[0]) ? [...cands].reverse().sort((a, b) => !!b.year - !!a.year) : [...strong, ...cands.filter(c => !c.year)];
    const sole = f.part ? 'm:' + id(path.dirname(f.path).replace(/[\\/]cd ?\d$/i, '') + '|' + P.norm(P.parseTitle(file.name.replace(/[-_. ]*cd ?\d.*$/i, '')).title)) : 'm:' + f.id;
    add(sole, { type: 'movie', cands: ordered }, f);
  }
  for (const g of groups.values()) if (g.type !== 'clip') { const a = aliases.find(([r]) => r.test(g.files[0].path)); if (a) { g.alias = a[1]; if (a[1].name) g.cands = [{ title: a[1].name, year: (g.cands[0] || {}).year }]; } }
  return { groups: [...groups.values()], extras, total: files.length };
};
