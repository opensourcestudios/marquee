// Streams any file to the browser. Video is passed through untouched when the browser can show it, otherwise converted live.
const fs = require('fs'), path = require('path'), { spawn, execFile } = require('child_process');
const run = (cmd, args, timeout = 20000, max = 64e6) => new Promise((ok, no) => execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: max, encoding: 'buffer' }, (e, o) => e ? no(e) : ok(o)));
const TEXT = /^(subrip|srt|ass|ssa|mov_text|webvtt|text)$/, IMAGE = /^(hdmv_pgs_subtitle|dvd_subtitle|dvb_subtitle)$/;
const LANG = { fr: 'fre', fra: 'fre', de: 'ger', deu: 'ger', en: 'eng', es: 'spa', it: 'ita', ja: 'jpn', ko: 'kor', zh: 'chi', zho: 'chi', cn: 'chi', ru: 'rus', pt: 'por', nl: 'dut', nld: 'dut' };
const langOf = (tag, title = '') => /\beng(lish)?/i.test(title) || /^english/i.test(title) ? 'eng' : LANG[(tag || '').toLowerCase()] || (tag || '').toLowerCase().replace(/^und$/, '');

// pick the fastest working H.264 encoder once
let enc; const encoder = () => enc ||= (async () => { for (const e of ['h264_nvenc', 'h264_amf', 'h264_qsv']) try { await run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:d=0.3', '-pix_fmt', 'yuv420p', '-c:v', e, '-f', 'null', '-'], 9000); return e; } catch {} return 'libx264'; })();

function sidecars(file) {
  const dir = path.dirname(file), stem = path.parse(file).name.toLowerCase(), out = [], ls = d => { try { return fs.readdirSync(d); } catch { return []; } };
  const alone = ls(dir).filter(f => /\.(mkv|mp4|avi|m4v|rmvb)$/i.test(f) && !/sample/i.test(f)).length === 1, take = (d, all) => { for (const f of ls(d)) if (/\.(srt|ass|ssa|vtt|smi)$/i.test(f) && (all || f.toLowerCase().startsWith(stem))) out.push(path.join(d, f)); };
  take(dir, alone); for (const s of ls(dir).filter(f => /^sub(s|titles?)?$/i.test(f))) { take(path.join(dir, s), alone); take(path.join(dir, s, path.parse(file).name), true); }
  return out.slice(0, 40);
}
const infos = new Map();
function info(f) {
  if (!infos.has(f.id)) infos.set(f.id, (async () => {
    const j = JSON.parse(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=index,codec_type,codec_name,pix_fmt,width,height,color_transfer,channels,duration:stream_tags=language,title:stream_disposition=default,forced,attached_pic:stream_side_data=dv_profile', '-of', 'json', f.path]));
    const v = j.streams.find(s => s.codec_type === 'video' && !(s.disposition || {}).attached_pic); if (!v) throw new Error('No video found in this file.');
    const tag = s => ({ i: s.index, codec: s.codec_name, lang: langOf((s.tags || {}).language, (s.tags || {}).title), title: (s.tags || {}).title || '', def: !!(s.disposition || {}).default, forced: !!(s.disposition || {}).forced || /forced/i.test((s.tags || {}).title || '') });
    const subs = j.streams.filter(s => s.codec_type === 'subtitle').map(tag).filter(s => TEXT.test(s.codec) || IMAGE.test(s.codec)).map(s => ({ ...s, key: (TEXT.test(s.codec) ? 'e' : 'b') + s.i }));
    const side = sidecars(f.path); side.forEach((p, k) => { const n = path.parse(p).name, m = n.replace(path.parse(f.path).name, '').match(/(english|french|spanish|italian|german|korean|japanese|chinese|dutch|portuguese|arabic|russian)|\b(eng?|fre|fra|spa|ita|ger|kor|jpn|chi)\b/i); subs.push({ key: 'x' + k, codec: 'file', lang: m ? LANG[m[0].toLowerCase()] || m[0].toLowerCase().slice(0, 3) : '', title: n.replace(path.parse(f.path).name, '').replace(/^[ ._-]+|_/g, ' ').trim() || 'Subtitle file', forced: /forced/i.test(n) }); });
    return { duration: +(j.format || {}).duration || +v.duration || 0, v: { codec: v.codec_name, pix: v.pix_fmt || '', w: v.width, h: v.height, hdr: /smpte2084|arib-std-b67/.test(v.color_transfer || ''), dv5: (v.side_data_list || []).some(d => d.dv_profile === 5) }, audio: j.streams.filter(s => s.codec_type === 'audio').map(s => ({ ...tag(s), ch: s.channels })), subs, side };
  })().catch(e => { infos.delete(f.id); throw e; }));
  return infos.get(f.id);
}

// how to deliver this file to this browser
function plan(f, m, { audio, burn, hevc, force }) {
  const ext = path.extname(f.path).toLowerCase(), a = m.audio.find(x => x.i === audio) || m.audio[0], eight = /^yuvj?420p$/.test(m.v.pix);
  const safe = /^\.(mkv|mp4|m4v|webm)$/.test(ext) && !burn && !force;
  const copy = safe && ((m.v.codec === 'h264' && eight) || (m.v.codec === 'av1' && /^yuv420p/.test(m.v.pix)) || (m.v.codec === 'vp9' && /^yuv420p(10le)?$/.test(m.v.pix)) || (m.v.codec === 'hevc' && hevc && !m.v.dv5 && /^yuv420p(10le)?$/.test(m.v.pix)));
  const direct = copy && /^\.(mp4|m4v)$/.test(ext) && (m.v.codec === 'h264' || m.v.codec === 'av1') && (!a || (a === m.audio[0] && /^(aac|mp3)$/.test(a.codec)));
  return { mode: direct ? 'direct' : copy ? 'copy' : 'convert', a };
}
async function open(f, q) { // resolves where playback will really begin, since untouched video can only start on a keyframe
  const m = await info(f), p = plan(f, m, q); let start = Math.max(0, Math.min(q.t || 0, Math.max(0, m.duration - 3)));
  if (p.mode === 'copy' && start > 0) try { const o = JSON.parse(await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time', '-read_intervals', start.toFixed(3) + '%+#1', '-of', 'json', f.path], 9000)); const k = +o.packets[0].pts_time; if (k <= start + 0.1 && k > start - 60) start = Math.max(0, k);
    const from = q.from, want = Math.min(q.t, m.duration - 3); // a skip: when that keyframe is well short of the mark, take the nearest one on the right side of where we were
    if (from !== undefined && want - start > 2) { const l = JSON.parse(await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time,flags', '-read_intervals', want.toFixed(3) + '%+12', '-of', 'json', f.path], 9000)).packets.filter(x => /K/.test(x.flags)).map(x => +x.pts_time).filter(x => x < m.duration - 3 && (want > from ? x > from + 1 : x < from - 1)); if (l.length) start = Math.max(0, l.reduce((a, b) => Math.abs(b - want) < Math.abs(a - want) ? b : a)); } } catch {}
  return { mode: p.mode, start: p.mode === 'direct' ? 0 : start, seek: start, duration: m.duration, audio: p.a ? p.a.i : null };
}
const live = new Set();
async function pipe(f, q, res) {
  const m = await info(f), p = plan(f, m, q), t = +q.t || 0, args = ['-v', 'error', '-nostdin'];
  if (/\.avi$/i.test(f.path)) args.push('-fflags', '+genpts');
  // FFmpeg seeks 0.13s early for files with B-frames, so aim just past the keyframe we want
  if (t > 0) args.push('-ss', (p.mode === 'copy' ? t + 0.16 : t).toFixed(3)); args.push('-i', f.path);
  if (p.mode === 'copy') { args.push('-map', '0:v:0', '-c:v', 'copy'); if (m.v.codec === 'hevc') args.push('-tag:v', 'hvc1'); }
  else {
    const e = await encoder(), h = Math.min(1080, m.v.h || 720), rate = h > 800 ? 10 : h > 560 ? 6 : 3;
    let vf = "scale=trunc(iw*sar/2)*2:trunc(ih/2)*2,setsar=1,scale='min(1920,iw)':-2"; if (m.v.hdr) vf += ',zscale=t=linear:npl=100,format=gbrpf32le,tonemap=hable:desat=0,zscale=p=bt709:t=bt709:m=bt709:r=tv'; vf += ',format=yuv420p';
    if (q.burn) args.push('-filter_complex', `[0:${q.burn}][0:v:0]scale2ref[s][b];[b][s]overlay=eof_action=pass,${vf}[v]`, '-map', '[v]'); else args.push('-map', '0:v:0', '-vf', vf);
    args.push('-c:v', e, '-b:v', rate + 'M', '-maxrate', rate * 1.5 + 'M', '-bufsize', rate * 2 + 'M', '-g', '60'); if (e === 'libx264') args.push('-preset', 'veryfast');
  }
  if (p.a) args.push('-map', '0:' + p.a.i, '-c:a', 'aac', '-b:a', '224k', '-ac', '2', '-af', 'aresample=async=1000');
  args.push('-sn', '-dn', '-map_metadata', '-1', '-map_chapters', '-1', '-max_muxing_queue_size', '4096', '-movflags', 'frag_keyframe+empty_moov+default_base_moof', '-frag_duration', '1000000', '-f', 'mp4', 'pipe:1');
  if (res.destroyed) return;
  const ff = spawn('ffmpeg', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); live.add(ff); let err = '';
  ff.stderr.on('data', d => { if (err.length < 2000) err += d; });
  ff.on('error', () => res.destroy()); ff.on('exit', c => { live.delete(ff); if (c && !res.destroyed) { console.error('stream', path.basename(f.path), err.slice(0, 400)); if (!res.headersSent) { res.writeHead(500); res.end(); } } });
  ff.stdout.once('data', d => { res.writeHead(200, { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store', 'Accept-Ranges': 'none' }); res.write(d); ff.stdout.pipe(res); });
  res.on('close', () => ff.kill('SIGKILL')); // stops converting as soon as the player closes or seeks
}
function file(f, req, res, type = 'video/mp4') {
  const size = fs.statSync(f.path).size, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''); let a = 0, b = size - 1;
  if (m && (m[1] || m[2])) { if (m[1]) { a = +m[1]; if (m[2]) b = Math.min(b, +m[2]); } else a = Math.max(0, size - m[2]); if (a > b) { res.writeHead(416, { 'Content-Range': 'bytes */' + size }); return res.end(); } }
  res.writeHead(m ? 206 : 200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1, ...(m && { 'Content-Range': `bytes ${a}-${b}/${size}` }) });
  const s = fs.createReadStream(f.path, { start: a, end: b, highWaterMark: 1 << 20 }); s.on('error', () => res.destroy()); res.on('close', () => s.destroy()); s.pipe(res);
}

// ---------- subtitles, returned as [start, end, text] ----------
const secs = s => s.replace(',', '.').split(':').reduce((a, x) => a * 60 + +x, 0);
const cues = t => t.replace(/\r/g, '').split(/\n\s*\n/).flatMap(b => { const m = b.match(/((?:\d+:)?\d+:\d+[.,]\d+)\s*-->\s*((?:\d+:)?\d+:\d+[.,]\d+)[^\n]*\n([\s\S]*)/); return m ? [[secs(m[1]), secs(m[2]), m[3].replace(/<[^>]*>|\{\\[^}]*\}/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim()]] : []; }).filter(c => c[2]);
function decode(b, korean) { if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b); try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder(korean ? 'euc-kr' : 'windows-1252').decode(b); } }
const memo = new Map(), WIN = 600;
function subs(f, key, w) {
  const k = [f.id, key, key[0] === 'x' ? 0 : w].join(); if (memo.has(k)) return memo.get(k); if (memo.size > 200) memo.clear();
  const p = (async () => {
    const m = await info(f);
    if (key[0] === 'x') { const file = m.side[+key.slice(1)]; if (!file) return { cues: [], all: true }; const raw = decode(fs.readFileSync(file), /\.smi$/i.test(file));
      if (/\.smi$/i.test(file)) { const s = [...raw.matchAll(/<SYNC\s+Start=["']?(\d+)[^>]*>([\s\S]*?)(?=<SYNC|<\/BODY|$)/gi)].map(x => [x[1] / 1000, x[2].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()]); return { all: true, cues: s.map((x, i) => [x[0], s[i + 1] ? s[i + 1][0] : x[0] + 4, x[1]]).filter(x => x[2]) }; }
      if (/\.(ass|ssa)$/i.test(file)) return { all: true, cues: raw.split(/\r?\n/).filter(l => /^Dialogue:/.test(l)).map(l => { const x = l.slice(9).split(','); return [secs(x[1].trim()), secs(x[2].trim()), x.slice(9).join(',').replace(/\{[^}]*\}/g, '').replace(/\\N/gi, '\n').trim()]; }).filter(x => x[2]) };
      return { all: true, cues: cues(raw) }; }
    const from = Math.max(0, w * WIN - 10), s = m.subs.find(x => x.key === key); if (!s) return { cues: [] };
    const o = await run('ffmpeg', ['-v', 'error', '-nostdin', ...(from ? ['-ss', String(from)] : []), '-t', String(WIN + 12), '-i', f.path, '-map', '0:' + s.i, '-f', 'webvtt', 'pipe:1'], 90000);
    return { cues: cues(o.toString('utf8')).map(c => [c[0] + from, c[1] + from, c[2]]) };
  })();
  memo.set(k, p); p.catch(() => memo.delete(k)); return p;
}
module.exports = { info, open, pipe, file, subs, encoder, live, WIN };
