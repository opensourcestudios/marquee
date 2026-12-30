// The televisions in the shop. They show stills from your films, or your own short clips if you name a folder of them (MP4 or WebM).
const fs = require('fs'), path = require('path');
module.exports = (dir, serve) => {
  let l = [], at = 0; const list = () => { if (!dir) return []; if (Date.now() - at > 60000) { at = Date.now(); try { l = fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isFile() && /\.(mp4|m4v|webm)$/i.test(e.name)).map(e => e.name).sort().slice(0, 500); } catch { l = []; } } return l; };
  return { list: () => list().map(n => ({ name: n.replace(/\.\w+$/, '').replace(/[_.]+/g, ' '), year: +(n.match(/(?<!\d)(19[5-9]\d|20\d\d)(?!\d)/) || [0, 0])[1] || null, kind: 'shop', have: 1 })),
    send(i, req, res) { const n = list()[i]; if (!n) { res.writeHead(404); return res.end(); } return serve(path.join(dir, n), req, res, /webm$/i.test(n) ? 'video/webm' : 'video/mp4'); } };
};
