import { solve } from './solve.js';
onmessage = e => { const d = solve(...e.data); postMessage(d, [d.buffer]); };
