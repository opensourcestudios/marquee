// Turns messy release filenames into titles, years, episodes and disc parts.
const path = require('path');
const VIDEO = new Set(['.mp4','.mkv','.avi','.iso','.rmvb','.webm','.m4v','.mov','.wmv','.mpg','.mpeg','.ts','.flv','.ogm','.divx']);
const TAG = /\b(2160p|1080p|1080|720p|480p|360p|240p|576p|4k|uhd|blu-?ray|b[rd]-?rip|dvd-?(rip|scr|r)?|dvd ?screener|screener|scr|hd-?rip|hd-?tv(rip)?|hd-?ts|hdcam|web-?rip|web-?dl(rip)?|web|hc|korsub|chnsub|kor[ae]+[ne]?n?|chinese|x ?26[45]|h ?26[45]|hevc|xvid|divx|av1|aac\S*|ac3|dts\S*|ddp?\d?|10bit|hdr\S*|r5|r6|ts|cam|leaked|proper|repack|internal|limited|unrated|extended|remastered|restored|imax|rm4k|criterion|director'?s? ?cut|directors|dircut|dc|final cut|roadshow|special edition|dubbed|dual audio|multi|yify|yts|rarbg|rodeo|readnfo|subs?|complete|anniversary|uncut|upscaled|nf|amzn|hmax|dsnp|hulu|avi|colle[ck]tors|fullscreen|vietnam war drama|esubs?)\b/i;
const EXTRA_DIR = /^(featurettes?|extras?|bonus|deleted scenes|behind the scenes|samples?|sample,? ?screens|specials? features)$/i;
const YEAR = /(?<!\d)(19\d\d|20[0-3]\d)(?![\dpP])/g;

const unscene = s => s.replace(/^\s*(\[?\s*www\.[^\s\]]+\s*\]?\s*[-_]?\s*)/i, '').replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
const tidy = s => s.replace(/[\[({]\s*$/,'').replace(/[\[\](){}]/g,' ').replace(/\s+/g,' ').replace(/^[\s\-–,~]+|[\s\-–,~]+$/g,'').trim();

function parseTitle(raw) {
  let s = unscene(raw), year = null, m;
  if ((m = s.match(/^\[((?:19|20)\d\d)\]\s*-?\s*(.+)$/i))) { year = +m[1]; s = m[2]; }
  else if ((m = s.match(/^((?:19|20)\d\d) (?:- )?(.*\b\1\b.*)$/))) { s = m[2]; }
  s = s.replace(/\s*\b(cd|disc|disk) ?\d\b.*$/i, '');
  const tag = s.slice(1).search(TAG);
  const head = tag >= 0 ? s.slice(0, tag + 1) : s;
  // last year that appears before the quality tags; otherwise first year anywhere after position 0
  let ys = [...head.matchAll(YEAR)].filter(x => x.index > 0);
  let cut = head.length;
  if (ys.length) { const y = ys[ys.length - 1]; if (!year) year = +y[1]; cut = y.index; }
  else if (!year) { ys = [...s.matchAll(YEAR)].filter(x => x.index > 0); if (ys.length) year = +ys[0][1]; }
  let title = tidy(head.slice(0, cut));
  if (!title) title = tidy(head) || tidy(s);
  return { title, year };
}

function parseEpisode(name) {
  const s = unscene(name.replace(/^Episode\b/i, 'Episode'));
  let m = s.match(/^(.*?)[\s\-(\[]*\bS(\d{1,2}) ?E(\d{1,3})(?:-?E?\d{1,3})?\b(.*)$/i);
  if (m) return { show: m[1], season: +m[2], episode: +m[3], rest: m[4] };
  m = s.match(/^(.*?)[\s\-(\[]*\b(\d{1,2})x(\d{2,3})\b(.*)$/i);
  if (m) return { show: m[1], season: +m[2], episode: +m[3], rest: m[4] };
  m = s.match(/^(.*?)[\s\-(\[]*\b(?:Ep|Episode|E) ?(\d{1,3})\b(.*)$/i);
  if (m) return { show: m[1], season: null, episode: +m[2], rest: m[3] };
  return null;
}

function epTitle(rest) {
  let r = rest || ''; const t = r.search(TAG); if (t >= 0) r = r.slice(0, t);
  return tidy(r).replace(/^\(|\)$/g, '');
}
const discPart = p => { const m = path.basename(p).match(/\b(?:cd|disc|disk) ?(\d)\b/i) || path.basename(p).match(/[-_. ]cd(\d)/i) || path.basename(path.dirname(p)).match(/^(?:cd|disc) ?(\d)$/i); return m ? +m[1] : 0; };

function quality(p) {
  const s = p.replace(/[._]/g, ' '), q = {};
  q.res = /2160p|\b4k\b|\buhd\b/i.test(s) ? '4K' : /1080p?/i.test(s) ? '1080p' : /720p?/i.test(s) ? '720p' : 'SD';
  q.hdr = /\b(DV|dolby vision)\b/i.test(s) ? 'Dolby Vision' : /\bhdr/i.test(s) ? 'HDR' : '';
  q.audio = /atmos/i.test(s) ? 'Atmos' : /7[ .]1/.test(s) ? '7.1' : /5[ .]1|6ch|ac3|dts/i.test(s) ? '5.1' : '';
  q.cut = (s.match(/\b(extended|unrated|uncut|director'?s? ?cut|directors cut|final cut|roadshow|imax|remastered|criterion|DC(?= |\)|$))\b/i) || [''])[0];
  q.cam = /\b(hd-?ts|ts|hdcam|cam|telesync|dvd-?scr|dvd screener|screener|scr|r6|r5|leaked)\b/i.test(s);
  return q;
}
const norm = s => (s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
module.exports = { VIDEO, EXTRA_DIR, parseTitle, parseEpisode, epTitle, discPart, quality, norm, tidy, unscene };
