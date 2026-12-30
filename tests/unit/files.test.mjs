import test from 'node:test'; import ok from 'node:assert/strict'; import { createRequire } from 'node:module'; const P = createRequire(import.meta.url)('../../lib/parse.js');
test('film names and years are read from file names', () => { ok.deepEqual(P.parseTitle('The.Matrix.1999.2160p.BluRay.x265-GRP'), { title: 'The Matrix', year: 1999 }); ok.deepEqual(P.parseTitle('Blade Runner (1982)'), { title: 'Blade Runner', year: 1982 }); });
test('episodes are read from file names', () => { const e = P.parseEpisode('Show.Name.S02E05.720p'); ok.equal(e.show, 'Show Name'); ok.equal(e.season, 2); ok.equal(e.episode, 5); ok.equal(P.parseEpisode('show 1x03 name').episode, 3); });
test('picture quality is recognised', () => { const q = P.quality('Movie.2019.2160p.HDR.mkv'); ok.equal(q.res, '4K'); ok.equal(q.hdr, 'HDR'); });
test('two-disc films are joined up', () => ok.equal(P.discPart('Film CD2'), 2));
test('names are compared without capitals or punctuation', () => ok.equal(P.norm('The Lord of the Rings!'), 'the lord of the rings'));
test('folders typed by hand with either kind of slash are understood', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path'), D = fs.mkdtempSync(path.join(os.tmpdir(), 'marquee-'));
  try { fs.writeFileSync(path.join(D, 'config.json'), JSON.stringify({ roots: [D.replaceAll('\\', '/') + '/Films/'], exclude: ['Films/Private'] })); const { cfg } = createRequire(import.meta.url)('../../lib/config.js')(D); ok.deepEqual(cfg.roots, [path.join(D, 'Films')]); ok.deepEqual(cfg.exclude, [path.join('Films', 'Private')]); } finally { fs.rmSync(D, { recursive: true }); }
});
