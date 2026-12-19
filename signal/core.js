// SIGNAL.EXE rules, no screen in here. Runs in the browser and in Node (for tests).
// Every hidden character is broken into pieces. The left dial brings half of them together, the right
// dial the other half. Same seed and level always give the same code.
(function (root, make) { const m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else root.Signal = m; })(typeof self !== 'undefined' ? self : this, function () {
'use strict';
// Lines on a grid 4 wide and 6 high, as pairs of x and y. I, O, 0 and 1 are left out, they look too much alike
const GLYPH = {
  A: '0602204246 0444', B: '003041423303 3344453606 0006', C: '4130100105163645', D: '00304145360600', E: '40000646 0333', F: '400006 0333', G: '41301001051636454323', H: '0006 4046 0343',
  J: '404536160504', K: '0006 400346', L: '000646', M: '0600234046', N: '06004640', P: '06003041423303', Q: '103041453616050110 2446', R: '06003041423303 2346', S: '413010010213334445361605', T: '0040 2026',
  U: '000516364540', V: '002640', W: '0016233640', X: '0046 4006', Y: '002340 2326', Z: '00400646',
  2: '01103041420646', 3: '0110304142334445361605 1333', 4: '36300444', 5: '4000033344453606', 6: '4130100105163645443303', 7: '004026', 8: '103041423313020110 1304051636454433', 9: '4313020110304145361605'
};
const KEYS = [...'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'];
const LEVELS = [
  { name: 'FIRST CONTACT', about: 'Learn the dials. Nothing can go wrong.', length: 4, enough: 4, drift: 0, ghost: false, seconds: 0, wrong: 0, noise: 0.35 },
  { name: 'SLIPPING SIGNAL', about: 'Let go of a dial and it starts to slip.', length: 6, enough: 4, drift: 4, ghost: false, seconds: 100, wrong: 12, noise: 0.7 },
  { name: 'GHOSTS', about: 'A false character hides nearby. It is fainter and full of gaps.', length: 6, enough: 4, drift: 6, ghost: true, seconds: 90, wrong: 12, noise: 1 }
]; // drift in degrees a second, seconds until the trace finds you, wrong in percent of the trace
const PAY = { 4: 10, 5: 14, 6: 20 }, GRACE = 0.5, CLOSE = 8; // s before a free dial slips, degrees that count as lined up
const wrap = a => ((a % 360) + 540) % 360 - 180; // -180 to 180
function dice(seed) { let a = Math.imul(seed, 2654435761) >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function lines(ch) { return GLYPH[ch].split(' ').flatMap(s => { const p = s.match(/../g).map(q => [+q[0], +q[1]]); return p.slice(1).map((b, i) => [p[i], b]); }); }
function shatter(ch, r) { // pieces about one unit long, half for each dial
  const out = []; for (const [a, b] of lines(ch)) { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]))); for (let i = 0; i < n; i++) { const at = t => [a[0] + (b[0] - a[0]) * t - 2, a[1] + (b[1] - a[1]) * t - 3]; out.push({ a: at(i / n), b: at((i + 1) / n) }); } }
  const order = out.map((_, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  order.forEach((i, n) => { const w = r() * 2 * Math.PI, far = 0.6 + r() * 0.8; Object.assign(out[i], { side: n % 2, push: [Math.cos(w) * far, Math.sin(w) * far * 0.8], spin: (r() - 0.5) * 3 }); });
  return out;
}
const spread = e => Math.sign(e) * Math.pow(Math.abs(e) / 180, 0.8); // 0 when lined up, 1 at the far side of the dial
function place(piece, e) { // where a piece is when its dial is e degrees off
  const k = spread(e), c = Math.cos(piece.spin * k), s = Math.sin(piece.spin * k), mx = (piece.a[0] + piece.b[0]) / 2, my = (piece.a[1] + piece.b[1]) / 2, go = p => [mx + (p[0] - mx) * c - (p[1] - my) * s + piece.push[0] * k * 5, my + (p[0] - mx) * s + (p[1] - my) * c + piece.push[1] * k * 5]; return [go(piece.a), go(piece.b)];
}

function start(seed, level) {
  const r = dice(seed), L = LEVELS[level], g = { seed, level, r, code: '', got: 0, dial: [0, 0], free: [0, 0], trace: 0, phase: 'play', misses: 0, time: 0 };
  while (g.code.length < L.length) { const c = KEYS[Math.floor(r() * KEYS.length)]; if (!g.code.includes(c)) g.code += c; } next(g); return g;
}
function next(g) { // a new character, always a good turn away on both dials
  const r = g.r, ch = g.code[g.got], away = () => (r() < 0.5 ? 1 : -1) * (60 + r() * 100); g.want = g.dial.map(d => d + away()); g.slip = [r() < 0.5 ? 1 : -1, r() < 0.5 ? 1 : -1]; g.pieces = shatter(ch, r); g.ghost = null;
  if (LEVELS[g.level].ghost) { let c = ch; while (c === ch) c = KEYS[Math.floor(r() * KEYS.length)]; g.ghost = { ch: c, from: g.want.map(() => (r() < 0.5 ? 1 : -1) * (80 + r() * 60)), pieces: shatter(c, r).filter((_, i) => i % 3 !== 2) }; } // every third piece is missing
}
const off = (g, i) => wrap(g.dial[i] - g.want[i]); // how far a dial is from the true signal
const ghostOff = (g, i) => wrap(g.dial[i] - g.want[i] - g.ghost.from[i]); // the ghost drifts along with it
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
return { GLYPH, KEYS, LEVELS, PAY, GRACE, CLOSE, wrap, lines, shatter, spread, place, start, off, ghostOff, turn, tick, tap, canSend, send };
});
