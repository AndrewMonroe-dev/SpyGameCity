// SpyGame live view: the dead drop. Picks a public place to walk to and counts the seconds you hold still there.
// Only parks, monuments, museums, libraries and similar, never within 60 m of a school, clinic or place of worship. No graphics in here.
// Version 2 (2026-12-21): a tail that follows your path and is lost by turns a straight walker would not make, drones that blow the drop
// if they see you twice, a text that may be fake, and a chalk mark drawn with a finger.
(function (root, make) { const m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else root.LiveDrop = m; })(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const PUBLIC = /^(park|garden|monument|memorial|attraction|museum|library|town_hall|art_gallery|castle|viewpoint|fountain|artwork)$/;
const NEAR = [300, 800], WIDE = [150, 1200], AWAY = 60, HOLD = 10; // m, m, m from a quiet place, seconds
const isPublic = p => [p.subclass, p.class].some(n => n && PUBLIC.test(n));
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function choose(spots, quiet, me, seed, not) { // spots: { n, x, z } public and named. quiet: { x, z }. not: a spot to leave out
  for (const [a, b] of [NEAR, WIDE]) {
    const ok = spots.filter(s => { const d = Math.hypot(s.x - me.x, s.z - me.z); return d >= a && d <= b && (!not || s.n !== not.n) && !quiet.some(q => Math.hypot(q.x - s.x, q.z - s.z) < AWAY); });
    if (ok.length) return ok.reduce((m, s) => (hash(seed + s.n + Math.round(s.x)) < hash(seed + m.n + Math.round(m.x)) ? s : m));
  }
  return null;
}
function radius(acc) { return acc ? Math.max(20, Math.min(40, acc)) : 15; } // m. A weak GPS gets more room
function hold(h, dt, at, watched, dark) { // h: { t, done }. Returns what to tell the player
  if (h.done) return 'done'; if (!at) { h.t = 0; return 'walk'; } if (dark) { h.t = 0; return 'dark'; } if (watched) return 'watched';
  h.t += dt; if (h.t >= HOLD) { h.done = true; return 'done'; } return 'hold';
}
const compass = (dx, dz) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((Math.atan2(dx, -dz) * 180 / Math.PI) + 360) % 360 / 45) % 8];

// ---------- the tail: walks your own path some way behind you. Lost by sharp turns, which a straight walker never makes ----------
const LEG = 12, TURN = 60, GAP = 26, STARTS = 40; // m per leg, degrees that count as a turn, m behind you, m walked before they pick you up
function makeTail(on, need) { return { on, need, turns: 0, lost: false, crumbs: [], walked: 0, legA: null, dir: null, last: null }; }
function tailStep(t, me) { // call every frame with your position. Returns 'none', 'waiting', 'on', 'turn' (a turn just counted) or 'lost'
  if (!t.on) return 'none'; if (t.lost) return 'lost';
  if (t.last) { const d = Math.hypot(me.x - t.last.x, me.z - t.last.z); if (d < 1) return t.walked < STARTS ? 'waiting' : 'on'; t.walked += d; }
  t.last = { x: me.x, z: me.z }; t.crumbs.push({ x: me.x, z: me.z, w: t.walked }); if (t.crumbs.length > 400) t.crumbs.shift();
  if (!t.legA) t.legA = { x: me.x, z: me.z };
  let out = t.walked < STARTS ? 'waiting' : 'on';
  const lx = me.x - t.legA.x, lz = me.z - t.legA.z;
  if (Math.hypot(lx, lz) >= LEG) { const a = Math.atan2(lx, lz) * 180 / Math.PI;
    if (t.dir !== null) { const turn = Math.abs(((a - t.dir) % 360 + 540) % 360 - 180); if (turn >= TURN && t.walked >= STARTS) { t.turns++; out = 'turn'; if (t.turns >= t.need) { t.lost = true; return 'lost'; } } }
    t.dir = a; t.legA = { x: me.x, z: me.z }; }
  return out;
}
function tailAt(t) { // where the tail stands now, on your own path GAP metres back, and which way they face
  if (!t.on || t.lost || t.walked < STARTS || t.crumbs.length < 2) return null; const w = t.walked - GAP; let i = t.crumbs.findIndex(c => c.w >= w); if (i < 1) i = 1;
  const a = t.crumbs[i - 1], b = t.crumbs[i], k = b.w > a.w ? Math.max(0, Math.min(1, (w - a.w) / (b.w - a.w))) : 0, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
  return { x: a.x + dx * k, z: a.z + dz * k, u: [dx / l, dz / l] };
}

// ---------- the drop: what blows it ----------
const SEEN_MAX = 2; // drone sightings while holding before the drop is blown
function judge(r) { // r: { tail: state from tailStep, holding, seen }. Returns 'tail' or 'drone' when blown, else null
  if (r.holding && (r.tail === 'on' || r.tail === 'turn')) return 'tail';
  if (r.seen >= SEEN_MAX) return 'drone'; return null;
}

// ---------- the change of plan text, real or theirs ----------
const realChange = seed => hash('change' + seed) % 2 === 0;
const spoofResult = (real, followed) => (real ? 'real-' : 'fake-') + (followed ? 'followed' : 'ignored');

// ---------- the chalk mark, drawn with one finger. Shapes are matched after squeezing into a box, from any start point and direction ----------
const N = 32;
function resample(pts, n = N) {
  if (pts.length < 2) return null; let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (len < 1e-6) return null;
  const step = len / (n - 1), out = [pts[0].slice()]; let acc = 0, p = pts[0].slice();
  for (let i = 1; i < pts.length; i++) { const q = pts[i]; let d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    while (acc + d >= step && out.length < n) { const k = (step - acc) / d; p = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; out.push(p.slice()); d = Math.hypot(q[0] - p[0], q[1] - p[1]); acc = 0; }
    acc += d; p = q.slice(); }
  while (out.length < n) out.push(pts[pts.length - 1].slice()); return out;
}
function squeeze(pts) { const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), s = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) || 1, cx = xs.reduce((a, b) => a + b) / pts.length, cy = ys.reduce((a, b) => a + b) / pts.length; return pts.map(p => [(p[0] - cx) / s, (p[1] - cy) / s]); }
const SHAPES = { // y grows downward, as on a screen. Closed shapes end where they start
  CIRCLE: Array.from({ length: 41 }, (_, i) => [Math.cos(i / 40 * 2 * Math.PI), Math.sin(i / 40 * 2 * Math.PI)]),
  TRIANGLE: [[0, -1], [0.95, 0.75], [-0.95, 0.75], [0, -1]],
  SQUARE: [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]],
  ZIGZAG: [[-1, -0.6], [-0.5, 0.6], [0, -0.6], [0.5, 0.6], [1, -0.6]]
};
const CLOSED = { CIRCLE: true, TRIANGLE: true, SQUARE: true, ZIGZAG: false };
const dist = (a, b) => a.reduce((s, p, i) => s + Math.hypot(p[0] - b[i][0], p[1] - b[i][1]), 0) / a.length;
const TEMPLATES = Object.entries(SHAPES).flatMap(([name, raw]) => { // every start point and both directions, worked out once
  const out = [], ring = resample(raw, 64); for (const dir of [ring, ring.slice().reverse()]) {
    if (!CLOSED[name]) { out.push([name, squeeze(resample(dir))]); continue; }
    const loop = dir.slice(0, -1); for (let s = 0; s < loop.length; s += 4) out.push([name, squeeze(resample(loop.slice(s).concat(loop.slice(0, s + 1))))]); }
  return out; });
function corners(r) { // sharp bends along the drawing. A closed drawing is walked all the way round
  const closed = Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) < 0.25, n = r.length, at = i => r[closed ? ((i % (n - 1)) + (n - 1)) % (n - 1) : Math.max(0, Math.min(n - 1, i))];
  const bend = i => { const a = at(i - 3), b = at(i), c = at(i + 3), u = Math.atan2(b[1] - a[1], b[0] - a[0]), v = Math.atan2(c[1] - b[1], c[0] - b[0]); return Math.abs(((v - u) * 180 / Math.PI + 540) % 360 - 180); };
  const list = Array.from({ length: closed ? n - 1 : n }, (_, i) => bend(i)); let count = 0;
  for (let i = 0; i < list.length; i++) { const p = list[(i - 1 + list.length) % list.length], q = list[(i + 1) % list.length]; if (list[i] > 60 && list[i] >= p && list[i] > q) count++; }
  return { closed, count };
}
function readMark(pts) { // returns { shape, score } for the closest shape, or null when there is too little to read
  const r = resample(pts); if (!r) return null; const me = squeeze(r); let best = null;
  for (const [shape, t] of TEMPLATES) { const d = dist(me, t); if (!best || d < best.score) best = { shape, score: d }; }
  if (best.shape !== 'ZIGZAG') { const c = corners(me); if (c.closed) { const by = c.count <= 1 ? 'CIRCLE' : c.count <= 3 ? 'TRIANGLE' : 'SQUARE'; // corners decide between the closed shapes
    if (by !== best.shape) { const s = Math.min(...TEMPLATES.filter(t => t[0] === by).map(t => dist(me, t[1]))); best = { shape: by, score: s }; } } }
  return best;
}
const MARK_OK = 0.2; // average distance, in box widths, below which a drawing counts
const markRight = (pts, want) => { const m = readMark(pts); return !!(m && want && m.shape === want && m.score < MARK_OK); };

return { PUBLIC, NEAR, WIDE, AWAY, HOLD, LEG, TURN, GAP, STARTS, SEEN_MAX, SHAPES, MARK_OK, isPublic, choose, radius, hold, compass, makeTail, tailStep, tailAt, judge, realChange, spoofResult, resample, readMark, markRight };
});
