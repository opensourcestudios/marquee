// The game rental shelves: one clean entry per game from the ROM folders. The folders are only ever read.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const SYS = { nes: { dir: /^nes$/i, ext: /\.nes$/i, core: 'fceumm' }, snes: { dir: /^snes$/i, ext: /\.(smc|sfc)$/i, core: 'snes9x' }, gen: { dir: /^(sega gen|genesis|mega ?drive)/i, ext: /\.(bin|md|gen|smd)$/i, core: 'genesis_plus_gx' },
  psx: { dir: /^(ps ?1|psx|playstation|epsxe)/i, ext: /\.(cue|chd|pbp|iso)$/i, core: 'pcsx_rearmed' }, n64: { dir: /^(n64|nintendo ?64)/i, ext: /\.(z64|n64|v64)$/i, core: 'mupen64plus_next' }, gb: { dir: /^(gbc?|game ?boy( colou?r)?)$/i, ext: /\.(gbc?)$/i, core: 'gambatte' } };
const SKIP = /32X\b/i; // needs an add-on the emulator does not cover
function clean(f) { // "Flintstones, The - Rescue (U) [!].nes" -> "The Flintstones - Rescue"
  let n = f.replace(/\.\w+$/, '').replace(/_/g, ' ').replace(/\s*[([].*$/, '').replace(/\s+/g, ' ').trim(); n = n.replace(/^(.+?)'?, (The|A)\b(.*)$/, (m, a, b, c) => `${b} ${a}${/s'$/.test(f.split(',')[0]) ? "'" : ''}${c}`).replace(/Mutant Hero Turtles/, 'Mutant Ninja Turtles').replace(/^Simpsons, ?/, 'The Simpsons '); return n;
}
function rank(f) { // lower is a better copy: verified, American, untouched
  let s = 0; if (!/\[!\]/.test(f)) s += 2; if (!/\((U|USA|UE|JU|UJ|JUE|UEJ|4|8|W)\)/.test(f)) s += 4; if (/\((J|F|G|S|I)\)/.test(f)) s += 6; if (/\[[hbpotfx]\w*[^\]]*\]/i.test(f)) s += 8; if (/T[+-]/.test(f)) s += 20; if (/\((Beta|Hack|Unl)/i.test(f)) s += 12; if (/V1\.0|REV 0/.test(f)) s += 0.5; if (/patched/i.test(f)) s += 8; const d = /\(Dis[ck] (\d)/i.exec(f); if (d) s += +d[1] - 1; return s;
}
function walk(d, ext, out = [], deep = 0) { let l; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { return out; } for (const e of l) { const p = path.join(d, e.name); if (e.isDirectory()) { if (deep < 4 && !/^emulators?$/i.test(e.name)) walk(p, ext, out, deep + 1); } else if (ext.test(e.name)) out.push(p); } return out; }
const idOf = (sys, n) => sys + '-' + crypto.createHash('sha1').update(sys + n.toLowerCase().replace(/^the /, '').replace(/[^a-z0-9]+/g, '')).digest('hex').slice(0, 10);
// a disc is a list of tracks and several big files. The emulator wants one file, so they are packed together, uncompressed, as they are read
async function disc(cue) {
  const dir = path.dirname(cue), text = fs.readFileSync(cue, 'latin1'), names = [...new Set([...text.matchAll(/^\s*FILE\s+"?([^"\r\n]+?)"?\s+\w+\s*$/gim)].map(m => m[1]))], out = [], dirs = []; let at = 0;
  for (const n of [path.basename(cue), ...names]) { if (/[\\/]/.test(n)) continue; const b = await fs.promises.readFile(path.join(dir, n)), f = Buffer.from(n, 'utf8'), h = Buffer.alloc(30), c = Buffer.alloc(46), crc = zlib.crc32(b); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt32LE(crc, 14); h.writeUInt32LE(b.length, 18); h.writeUInt32LE(b.length, 22); h.writeUInt16LE(f.length, 26); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8); c.writeUInt32LE(crc, 16); c.writeUInt32LE(b.length, 20); c.writeUInt32LE(b.length, 24); c.writeUInt16LE(f.length, 28); c.writeUInt32LE(at, 42); out.push(h, f, b); dirs.push(c, f); at += 30 + f.length + b.length; }
  const n = dirs.length / 2, size = dirs.reduce((a, b) => a + b.length, 0), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(n, 8); e.writeUInt16LE(n, 10); e.writeUInt32LE(size, 12); e.writeUInt32LE(at, 16); return [...out, ...dirs, e];
}
module.exports = root => {
  if (!root) return { list: () => [], parts: () => null, bios: () => null, read: () => null, file: () => null };
  let games = new Map(), at = 0;
  const scan = () => { if (Date.now() - at < 60000) return; at = Date.now(); let dirs = []; try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name); } catch { return; } const next = new Map();
    for (const [sys, S] of Object.entries(SYS)) for (const d of dirs.filter(x => S.dir.test(x))) { const by = new Map(); for (const p of walk(path.join(root, d), S.ext)) { const f = path.basename(p), n = clean(f); if (SKIP.test(n) || !n) continue; const k = n.toLowerCase().replace(/^the /, '').replace(/[^a-z0-9]+/g, ''); if (!by.has(k)) by.set(k, { n, l: [] }); by.get(k).l.push([rank(sys === 'psx' ? path.basename(path.dirname(p)) + ' ' + f : f), p]); }
      for (const [k, { n, l }] of by) { l.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1])); const id = sys + '-' + crypto.createHash('sha1').update(sys + k).digest('hex').slice(0, 10); next.set(id, { id, sys, name: n, core: S.core, file: l[0][1], copies: l.length }); } }
    games = next; };
  return { list() { scan(); return [...games.values()].map(({ file, ...g }) => g).sort((a, b) => a.name.replace(/^The /, '').localeCompare(b.name.replace(/^The /, ''))); }, // what the emulator is given. Altered Genesis copies fail the console's own checksum test and stop on a red screen, so the sum is put right in memory
    parts(id) { const f = this.file(id); return f && /\.cue$/i.test(f) ? disc(f) : null; },
    bios() { let l = []; try { l = fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory() && SYS.psx.dir.test(e.name)); } catch {} for (const d of l) { const f = walk(path.join(root, d.name), /^scph\d+\.bin$/i); f.sort((a, b) => /1001|5501|7001/.test(b) - /1001|5501|7001/.test(a)); if (f[0]) return f[0]; } return null; },
    read(id) { const f = this.file(id); if (!f) return null; const b = fs.readFileSync(f); if (id.startsWith('gen') && b.length > 0x200 && b.toString('latin1', 0x100, 0x104) === 'SEGA') { const end = Math.min(b.length, b.readUInt32BE(0x1a4) + 1), n = end > 0x200 && end % 2 === 0 ? end : b.length & ~1; let s = 0; for (let i = 0x200; i < n; i += 2) s = (s + b.readUInt16BE(i)) & 0xffff; b.writeUInt16BE(s, 0x18e); } return b; },
    file(id) { scan(); const g = games.get(id); return g && g.file; } };
};
module.exports.clean = clean; module.exports.idOf = idOf;
