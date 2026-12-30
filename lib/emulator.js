// The console emulator (EmulatorJS 4.2.3, GPL-3.0, with its cores). It is not part of this repository: each file is fetched the first time a game needs it,
// checked against the fingerprint below, and kept in data/emu. A file that does not match is never saved or run.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const FROM = 'https://cdn.emulatorjs.org/4.2.3/data/', SHA = {
  'compression/extract7z.js': '4ac9933b995a516cb6b3ca4027db860278372a20c21c405d93ceb1998498853a',
  'compression/extractzip.js': '3cc825428724213acd43d30552a78008e0869b2326de17dee240dbff9ee2f629',
  'compression/libunrar.js': 'bc35b98ec95020ec047f4762de3e66629741eee3826022195498d2a1e0fc102c',
  'compression/libunrar.wasm': 'e4ea9bd0b13a9767916b424469e30205f47f267ecd9125ed56fb9ff0b9bc1b58',
  'cores/fceumm-wasm.data': '8c449fd5c36646fb0769423ed6ffa9efbdfc21fbfdc9bac7952b559d34d5b493',
  'cores/gambatte-wasm.data': 'ad67c7bf57f8f8b62606048e6ea498afac5b5abc76ad8de5f9dfc2a6719374bb',
  'cores/genesis_plus_gx-wasm.data': '190297a6f86757405090f1a2266f67dfe1a570a528c583434ed3641a5664f768',
  'cores/mupen64plus_next-wasm.data': '2da1cbce9fda395e3ae83ca5787353baa159142d45ef3ea90f108b92524f76cc',
  'cores/pcsx_rearmed-wasm.data': 'fe5515f6c29f093f0e8c01824b213804f1f76eb9cb4c97c72fe2cc17606bfbc2',
  'cores/reports/fceumm.json': '13dbbfba0ea1bea087c97c38f47dd49c3fb8f16c3f5ed5678dd75d352b737132',
  'cores/reports/gambatte.json': 'a240a47bd6b2a38a6c46ee63c80bdcd24befbd50474453df4898d49282bd5f57',
  'cores/reports/genesis_plus_gx.json': '5936a8ce8d7f010d5bfdd8c3bba2b2414f103b3a703121e56f2724b24dbe7ff3',
  'cores/reports/mupen64plus_next.json': '270105553cec57fd1058c50e0541b8b89dbd30b2323fd70682036f6919b805cc',
  'cores/reports/pcsx_rearmed.json': '93b99266955ab16e9aa0faa0d6338f4a29b50c197764dd48be945573a5b449c1',
  'cores/reports/snes9x.json': 'dc7ac963eb7935a7ac78956235ac0b8912ec785c57026336825aa2ed8031b3ad',
  'cores/snes9x-wasm.data': 'eaa0bcfce67673809886e50387a80a616b719502175db64c090d04c9d75958ee',
  'emulator.min.css': '16406c60b2dc3b04ae9b115e308613e6f567a0cc7068e21d9d0c1e5030fb395e',
  'emulator.min.js': '6aec3fd7bb2721255801b0a6af02e47e78b05e28a1822b1f213aacbd348abaee',
  'loader.js': '69e0903bf1e2f62ced78895e7e511fa26e11316f7eb734925c35e919ba1287b2',
  'localization/en-US.json': 'b0c9a9bb92ecd2d03614ee2b0eeda160e883ee79ea94d9e8131addb92c5803f9',
  'version.json': 'd8991427000a96fb97daefdb62178071e9bbff911760706148e584ae8d69f9e7' };
const TYPE = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm', '.data': 'application/octet-stream' };
module.exports = DATA => { const dir = path.join(DATA, 'emu'), going = new Map();
  async function file(n) { const f = path.join(dir, n); if (fs.existsSync(f)) return f; if (!going.has(n)) going.set(n, (async () => { const r = await fetch(FROM + n, { headers: { 'User-Agent': require('./agent') }, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error('The emulator could not be fetched. Check the internet connection.'); const b = Buffer.from(await r.arrayBuffer()); if (crypto.createHash('sha256').update(b).digest('hex') !== SHA[n]) throw new Error('An emulator file was not the one expected, so it was not used: ' + n); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', b); fs.renameSync(f + '.tmp', f); return f; })().finally(() => going.delete(n))); return going.get(n); }
  return async (n, res) => { if (!Object.hasOwn(SHA, n)) { res.writeHead(404); return res.end(); } const f = await file(n); res.writeHead(200, { 'Content-Type': TYPE[path.extname(n)], 'Content-Length': fs.statSync(f).size, 'Cache-Control': 'max-age=86400' }); fs.createReadStream(f).pipe(res); }; };
