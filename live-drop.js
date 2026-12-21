// SpyGame live view: the dead drop. Picks a public place to walk to and counts the seconds you hold still there.
// Only parks, monuments, museums, libraries and similar, never within 60 m of a school, clinic or place of worship. No graphics in here.
(function (root, make) { const m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else root.LiveDrop = m; })(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const PUBLIC = /^(park|garden|monument|memorial|attraction|museum|library|town_hall|art_gallery|castle|viewpoint|fountain|artwork)$/;
const NEAR = [300, 800], WIDE = [150, 1200], AWAY = 60, HOLD = 10; // m, m, m from a quiet place, seconds
const isPublic = p => [p.subclass, p.class].some(n => n && PUBLIC.test(n));
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function choose(spots, quiet, me, seed) { // spots: { n, x, z } public and named. quiet: { x, z }
  for (const [a, b] of [NEAR, WIDE]) {
    const ok = spots.filter(s => { const d = Math.hypot(s.x - me.x, s.z - me.z); return d >= a && d <= b && !quiet.some(q => Math.hypot(q.x - s.x, q.z - s.z) < AWAY); });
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
return { PUBLIC, NEAR, WIDE, AWAY, HOLD, isPublic, choose, radius, hold, compass };
});
