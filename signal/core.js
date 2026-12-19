// SIGNAL.EXE rules, no screen in here. Runs in the browser and in Node (for tests).
// Every hidden character is broken into pieces. The left dial brings half of them together, the right
// dial the other half. Same seed and level always give the same code.
(function (root, make) { const m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else root.Signal = m; })(typeof self !== 'undefined' ? self : this, function () {
'use strict';
// ---------- characters, as strokes. Each pair of digits is a point, x then y ----------
// Letters, numbers and symbols sit on a grid 4 wide and 6 high. I, O, 0 and 1 are left out, they look too much alike
const LATIN = {
  A: '0602204246 0444', B: '003041423303 3344453606 0006', C: '4130100105163645', D: '00304145360600', E: '40000646 0333', F: '400006 0333', G: '41301001051636454323', H: '0006 4046 0343',
  J: '404536160504', K: '0006 400346', L: '000646', M: '0600234046', N: '06004640', P: '06003041423303', Q: '103041453616050110 2446', R: '06003041423303 2346', S: '413010010213334445361605', T: '0040 2026',
  U: '000516364540', V: '002640', W: '0016233640', X: '0046 4006', Y: '002340 2326', Z: '00400646',
  2: '01103041420646', 3: '0110304142334445361605 1333', 4: '36300444', 5: '4000033344453606', 6: '4130100105163645443303', 7: '004026', 8: '103041423313020110 1304051636454433', 9: '4313020110304145361605',
  '#': '1016 3036 0242 0444', '%': '0001111000 3536464535 4006', '&': '4612112031320405162644', '?': '01103041422324 2526', '+': '2125 0343', '=': '0242 0444', '$': '413010010213334445361605 2026', '*': '2125 0244 0442', '/': '4006', '<': '410345', '>': '014305', '!': '2024 2526'
};
// Katakana on a finer grid, 10 by 10
const KANA = {
  'ア': '018154 434519', 'イ': '7005 4249', 'ウ': '0502828439 4042', 'エ': '1171 4148 0888', 'オ': '0383 606949 6308', 'カ': '02827959 404309', 'キ': '0372 0685 3059', 'ク': '3004 218119', 'ケ': '3005 2282 5239', 'コ': '018188 0888',
  'サ': '0383 2026 606649', 'シ': '0022 0426 095883', 'ス': '117109 4589', 'セ': '048365 303888', 'ソ': '0113 816629', 'タ': '3004 218119 3366', 'チ': '7011 0484 4139', 'ツ': '0113 3143 816629', 'テ': '1171 0484 4429', 'ト': '2029 2375',
  'ナ': '0383 404519', 'ニ': '1272 0888', 'ヌ': '117109 2477', 'ハ': '3109 5189', 'ヒ': '000888 0473', 'フ': '018119', 'ホ': '0282 4049 2508 6588', 'マ': '018145 2467', 'ミ': '1072 1375 0789', 'ム': '400878 6489', 'メ': '7109 1277', 'モ': '1171 0484 414888',
  'ヤ': '048265 2049', 'ユ': '117168 0888', 'ヨ': '018189 0989 0585', 'ラ': '1171 048429', 'リ': '1015 707549', 'ル': '303509 505985', 'レ': '101986', 'ロ': '0181890901', 'ワ': '0502828439', 'ン': '0022 095883'
};
// The dead language: one upright, and seven strokes that are there or not. That makes 128 signs, and a game uses 32
const STROKES = ['0022', '4022', '0343', '2406', '2446', '0040', '0646'], DEAD = {};
for (let i = 0; i < 128; i++) DEAD[String.fromCharCode(0xE000 + i)] = ['2026', ...STROKES.filter((_, b) => i >> b & 1)].join(' ');

const FAMILIES = ['クケタカ', 'コロヨユ', 'シツソンリハ', 'ウワフラ', 'スヌメ', 'チテモキナサ', 'ルレトイ', 'アマム', 'オホ', 'セヤヒ', 'ニエミ']; // katakana that are easy to mix up
const SETS = {
  letters: [...'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'], symbols: [...'ABEFHKNPRSTXYZ234578#%&?+=$*/<>!'],
  kana: [...'アイウエオカキクケコサシスセソチトナニハヒフマミムメモラリルレロ'], twins: FAMILIES.flatMap(f => [...f]), dead: Object.keys(DEAD)
};
const LEVELS = [
  { name: 'FIRST CONTACT', about: 'Letters and numbers. You can\'t lose.', set: 'letters', length: 4, enough: 4, drift: 0, ghost: false, seconds: 0, wrong: 0, noise: 0.35 },
  { name: 'SLIPPING SIGNAL', about: 'Symbols too. Let go and it slips.', set: 'symbols', length: 6, enough: 4, drift: 4, ghost: false, seconds: 100, wrong: 12, noise: 0.7 },
  { name: 'FOREIGN STATION', about: 'Japanese. Match the shape.', set: 'kana', length: 6, enough: 4, drift: 4, ghost: false, seconds: 130, wrong: 12, noise: 0.8 },
  { name: 'LOOKALIKES', about: 'Near twins, a ghost, and no sound.', set: 'twins', deal: true, silent: true, length: 6, enough: 4, drift: 5, ghost: true, seconds: 140, wrong: 12, noise: 0.9 },
  { name: 'DEAD LANGUAGE', about: 'Nobody alive can read it.', set: 'dead', deal: true, silent: true, length: 6, enough: 4, drift: 8, ghost: true, seconds: 140, wrong: 12, noise: 1 }
]; // drift in degrees a second, seconds until the trace finds you, wrong in percent of the trace, deal: new keys every game, silent: no sound to help
const PAY = { 4: 10, 5: 14, 6: 20 }, GRACE = 0.5, CLOSE = 8; // s before a free dial slips, degrees that count as lined up
const wrap = a => ((a % 360) + 540) % 360 - 180; // -180 to 180
function dice(seed) { let a = Math.imul(seed, 2654435761) >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function lines(ch) { // straight lines in one shared size: about 4 wide, 6 high, middle at 2, 3
  const kana = KANA[ch], at = kana ? q => [(q[0] - 4) * 0.6 + 2, q[1] * 6 / 9] : q => [+q[0], +q[1]];
  return (kana || LATIN[ch] || DEAD[ch]).split(' ').flatMap(s => { const p = s.match(/../g).map(at); return p.slice(1).map((b, i) => [p[i], b]); });
}
function twins(ch) { // the characters it is easily mistaken for
  if (DEAD[ch]) return STROKES.map((_, b) => String.fromCharCode(0xE000 + ((ch.charCodeAt(0) - 0xE000) ^ (1 << b)))); // one stroke more or less
  return [...(FAMILIES.find(f => f.includes(ch)) || '')].filter(c => c !== ch);
}
function shatter(ch, r) { // pieces about one unit long, half for each dial
  const out = []; for (const [a, b] of lines(ch)) { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]))); for (let i = 0; i < n; i++) { const at = t => [a[0] + (b[0] - a[0]) * t - 2, a[1] + (b[1] - a[1]) * t - 3]; out.push({ a: at(i / n), b: at((i + 1) / n), gap: n > 2 && i % 3 === 1 && i < n - 1 }); } }
  const order = out.map((_, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  order.forEach((i, n) => { const w = r() * 2 * Math.PI, far = 0.6 + r() * 0.8; Object.assign(out[i], { side: n % 2, push: [Math.cos(w) * far, Math.sin(w) * far * 0.8], spin: (r() - 0.5) * 3 }); });
  return out;
}
const spread = e => Math.sign(e) * Math.pow(Math.abs(e) / 180, 0.8); // 0 when lined up, 1 at the far side of the dial
function place(piece, e) { // where a piece is when its dial is e degrees off
  const k = spread(e), c = Math.cos(piece.spin * k), s = Math.sin(piece.spin * k), mx = (piece.a[0] + piece.b[0]) / 2, my = (piece.a[1] + piece.b[1]) / 2, go = p => [mx + (p[0] - mx) * c - (p[1] - my) * s + piece.push[0] * k * 5, my + (p[0] - mx) * s + (p[1] - my) * c + piece.push[1] * k * 5]; return [go(piece.a), go(piece.b)];
}

const keysOf = level => SETS[LEVELS[level].set]; // everything a level can use
function mix(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function deal(level, r) { // 32 keys in a new order, and each one has a lookalike among them
  const all = mix([...keysOf(level)], r), out = new Set();
  if (LEVELS[level].set === 'dead') { for (const c of all) { if (out.size === 32) break; if (out.has(c)) continue; const t = twins(c).filter(x => !out.has(x)); if (t.length) { out.add(c); out.add(t[Math.floor(r() * t.length)]); } } }
  else { all.forEach(c => out.add(c)); for (const c of all) if (out.size > 32 && twins(c).filter(x => out.has(x)).length > 1) out.delete(c); }
  return mix([...out], r);
}
function start(seed, level) {
  const r = dice(seed), L = LEVELS[level], keys = L.deal ? deal(level, r) : keysOf(level), g = { seed, level, r, keys, code: '', got: 0, dial: [0, 0], free: [0, 0], trace: 0, phase: 'play', misses: 0, time: 0 };
  while (g.code.length < L.length) { const c = keys[Math.floor(r() * keys.length)]; if (!g.code.includes(c)) g.code += c; } next(g); return g;
}
function next(g) { // a new character, always a good turn away on both dials
  const r = g.r, ch = g.code[g.got], away = () => (r() < 0.5 ? 1 : -1) * (60 + r() * 100); g.want = g.dial.map(d => d + away()); g.slip = [r() < 0.5 ? 1 : -1, r() < 0.5 ? 1 : -1]; g.pieces = shatter(ch, r); g.ghost = null;
  if (LEVELS[g.level].ghost) { const t = twins(ch).filter(x => g.keys.includes(x)), c = t[Math.floor(r() * t.length)]; g.ghost = { ch: c, from: g.want.map(() => (r() < 0.5 ? 1 : -1) * (80 + r() * 60)), pieces: shatter(c, r).filter(p => !p.gap) }; } // a lookalike with broken lines
}
const off = (g, i) => wrap(g.dial[i] - g.want[i]); // how far a dial is from the true signal
const ghostOff = (g, i) => wrap(g.dial[i] - g.want[i] - g.ghost.from[i]); // the ghost drifts along with it
function feel(g) { // what the sound and the static follow: the nearest signal, true or false
  const e = [off(g, 0), off(g, 1)]; if (!g.ghost) return e; const q = [ghostOff(g, 0), ghostOff(g, 1)], far = v => Math.abs(v[0]) + Math.abs(v[1]); return far(q) < far(e) ? q : e;
}
function turn(g, i, by) { if (g.phase === 'play') g.dial[i] += by; }
function tick(g, dt, held) { // held: is a thumb on each dial
  if (g.phase !== 'play') return; const L = LEVELS[g.level]; g.time += dt;
  for (const i of [0, 1]) { if (held[i]) g.free[i] = 0; else { g.free[i] += dt; if (g.free[i] > GRACE) g.want[i] += g.slip[i] * L.drift * Math.min(dt, g.free[i] - GRACE); } }
  if (L.seconds) add(g, dt / L.seconds * 100);
}
function add(g, v) { g.trace = Math.min(100, g.trace + v); if (g.trace >= 100 - 1e-9) finish(g, true); }
function tap(g, ch) {
  if (g.phase !== 'play') return null; if (ch !== g.code[g.got]) { g.misses++; add(g, LEVELS[g.level].wrong); return false; }
  g.got++; if (g.got === g.code.length) finish(g, false); else next(g); return true;
}
const canSend = g => g.phase === 'play' && g.got >= LEVELS[g.level].enough;
function send(g) { if (canSend(g)) finish(g, false); }
function finish(g, traced) { g.phase = 'done'; const real = LEVELS[g.level].seconds > 0; g.result = { traced, got: g.got, pay: real ? PAY[g.got] || 0 : 0, heat: traced ? 2 : 0, misses: g.misses, seconds: Math.round(g.time) }; }
return { SETS, LEVELS, PAY, GRACE, CLOSE, wrap, lines, twins, shatter, spread, place, keysOf, start, off, ghostOff, feel, turn, tick, tap, canSend, send };
});
