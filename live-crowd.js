// SpyGame live view: people in the streets. All of them are made up from the kind of place and the time of day.
// Nothing comes from real people: no phones are detected and no player's position is used. They have no names,
// they do not gather at homes, schools, clinics or places of worship, and they keep out of buildings.
// Walkers go round their own block on the pavement. No graphics in here.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./live-core.js'), require('./live-style.js'), require('./live-traffic.js')); else root.LiveCrowd = make(root.LiveCore, root.LiveStyle, root.LiveTraffic); })(typeof self !== 'undefined' ? self : this, function (L, ST, TR) {
'use strict';
const hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const WALK = 1.25, PASS = 0.42, BODY = 0.36, GAP = 16, KEEP = 60; // m/s, m to each side when passing, m, m of pavement per walker at the busiest, m kept free of groups round a school

// ---------- what a place is, and when people are there ----------
const KINDS = {
  food: /^(restaurant|fast_food|cafe|bakery|ice_cream|food_court)$/, night: /^(bar|beer|pub|biergarten|nightclub|music|music_venue)$/,
  shop: /^(shop|grocery|clothing_store|alcohol_shop|bank|post|laundry|hairdresser|beauty|furniture|car|fuel|supermarket|mall|pharmacy|butcher|florist|books|jewelry|gift|shoes)$/,
  work: /^(office|town_hall|library)$/, move: /^(bus|railway|subway|entrance|aerialway|ferry_terminal)$/, out: /^(attraction|museum|theatre|cinema|art_gallery|stadium|lodging|monument|castle|aquarium|zoo|park|garden)$/
};
const QUIET = /school|kindergarten|college|university|childcare|nursery|playground|hospital|clinic|doctors|social_facility|shelter|place_of_worship|prison/;
const OPEN = { // hour, share of the busiest
  food: [[0, 0.1], [2, 0], [6, 0.05], [8, 0.35], [10.5, 0.3], [12.5, 0.9], [15, 0.35], [18, 1], [20.5, 0.9], [23, 0.25], [24, 0.1]], night: [[0, 0.9], [2, 0.4], [3, 0], [15, 0], [17, 0.35], [21, 1], [24, 0.9]],
  shop: [[0, 0], [8, 0], [10, 0.6], [13, 0.9], [17, 1], [20, 0.4], [21.5, 0], [24, 0]], work: [[0, 0], [6.5, 0], [8.5, 1], [10, 0.4], [12.3, 0.9], [14, 0.4], [17, 1], [19, 0.1], [20, 0], [24, 0]],
  move: [[0, 0.1], [2, 0.02], [5, 0.1], [8, 1], [10, 0.5], [15, 0.5], [17.5, 1], [20, 0.5], [24, 0.1]], out: [[0, 0.05], [2, 0], [8, 0.05], [11, 0.7], [15, 0.9], [19, 0.8], [22, 0.3], [24, 0.05]]
};
const STROLL = [[0, 0.08], [2, 0.02], [4.5, 0.02], [7, 0.35], [8.5, 0.6], [12, 0.6], [17.5, 0.75], [20, 0.5], [22, 0.25], [24, 0.08]];
const kindOf = p => { const names = [p.subclass, p.class].filter(Boolean); if (names.some(n => QUIET.test(n))) return 'quiet'; for (const n of names) for (const k in KINDS) if (KINDS[k].test(n)) return k; return null; };
function places(T, d) { // kept with the tile: where, and what kind. No names
  T.places = []; if (!d.poi) return; const E = d.poi.extent, s = T.own / E;
  for (const f of d.poi.features) { const g = f.type === 1 && f.geom[0] && f.geom[0][0], k = g && kindOf(f.props); if (k && g[0] >= 0 && g[1] >= 0 && g[0] < E && g[1] < E) T.places.push({ k, x: g[0] * s, z: g[1] * s }); }
}

// ---------- pavements ----------
const ROOM = PASS + BODY + 0.05, SPOTS = [0.3, 1.6].flatMap(y => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [0.7, -0.7], [-0.7, 0.7], [-0.7, -0.7]].map(([i, j]) => [i, j, y]));
const GROUND = {
  level: false, apart: false, offsets: (w, tight) => (tight ? [-1.2, -2, -2.8, -4.5] : [1.2, 0.4, 2, -0.4, -1.2, -2, -2.8]).map(d => w + d).filter(d => d > 0.9),
  near(T, A, B) { const r = 8, x0 = Math.min(A.x, B.x) - r, x1 = Math.max(A.x, B.x) + r, z0 = Math.min(A.z, B.z) - r, z1 = Math.max(A.z, B.z) + r, meets = o => o.x0 <= x1 && o.x1 >= x0 && o.z0 <= z1 && o.z1 >= z0, list = []; for (const c of T.chunks) if (meets(c)) for (const b of c.list) if (b.y0 < 2.2 && meets(b)) list.push(b); return list; },
  free: (list, x, z) => room(list, x, z, ROOM)
};
function room(list, x, z, r) { for (const b of list) if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) for (const [i, j, y] of SPOTS) if (ST.inside(b, x + i * r, z + j * r, y)) return false; return true; }
function near(r, x, z) { let m = 1e9; for (let i = 0; i < r.pts.length; i++) { const a = r.pts[i], b = r.pts[(i + 1) % r.pts.length], dx = b[0] - a[0], dz = b[2] - a[2], t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1); m = Math.min(m, hyp(a[0] + dx * t - x, a[2] + dz * t - z)); } return m; }
function* build(T) {
  const all = yield* TR.loops(T, GROUND), G = 20, grid = new Map(), key = (a, b) => a * 4096 + b, groups = [], quiet = T.places.filter(p => p.k === 'quiet');
  for (const r of all) { yield; r.phase = L.hash01(T.tx * 4096 + r.i, T.ty, 400) * r.len; r.n = Math.max(1, Math.floor(r.len / GAP)); r.pull = {}; r.pts.forEach((p, i) => { const k = key(Math.floor(p[0] / G), Math.floor(p[2] / G)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push([r, i]); }); }
  let n = 0; for (const p of T.places) { n++; if (p.k === 'quiet') continue; yield; let best = null, bd = 30; const a = Math.floor(p.x / G), b = Math.floor(p.z / G);
    for (let i = a - 2; i <= a + 2; i++) for (let j = b - 2; j <= b + 2; j++) for (const [r, m] of grid.get(key(i, j)) || []) { const d = hyp(r.pts[m][0] - p.x, r.pts[m][2] - p.z); if (d < bd) { bd = d; best = [r, m]; } }
    if (!best) continue; const [r, m] = best; r.pull[p.k] = (r.pull[p.k] || 0) + 1; // a busy place also brings walkers to its block
    const A = r.pts[m], B = r.pts[(m + 1) % r.pts.length], l = hyp(B[0] - A[0], B[2] - A[2]), v = [-(B[2] - A[2]) / l, (B[0] - A[0]) / l];
    for (const side of [1.75, -1.75]) { const x = A[0] + v[0] * side, z = A[2] + v[1] * side; // beside the walkers, on the building side if there is room
      if (groups.some(g => hyp(g.x - x, g.z - z) < 9) || quiet.some(q => hyp(q.x - x, q.z - z) < KEEP) || !room(GROUND.near(T, { x, z }, { x, z }), x, z, 0.95)) continue;
      if (all.some(q => x > q.x0 - 2 && x < q.x1 + 2 && z > q.z0 - 2 && z < q.z1 + 2 && near(q, x, z) < 1.3)) continue; groups.push({ k: p.k, x, z, i: n, share: 0.15 + 0.2 * r.city }); break; } }
  return { loops: all, groups };
}

// ---------- who is where at a moment (seconds since 1970) ----------
function along(r, d) { const S = r.S; d = ((d % r.len) + r.len) % r.len; let a = 0, b = S.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (S[m] <= d) a = m; else b = m; } const k = (d - S[a]) / (S[b] - S[a] || 1), p = r.pts[a], q = r.pts[b % r.pts.length]; return [p[0] + (q[0] - p[0]) * k, p[2] + (q[2] - p[2]) * k]; }
function busy(T, r, now) { const h = TR.hourAt(T, now); let v = TR.curve(STROLL, h) * (0.07 + 0.2 * r.city); for (const k in r.pull) v += r.pull[k] * TR.curve(OPEN[k], h) * 6 / r.len; return Math.min(0.45, v); }
function walkers(T, r, now, see) {
  const full = busy(T, r, now), out = [];
  for (let i = 0; i < r.n; i++) { const h = s => L.hash01(T.tx * 4096 + r.i, T.ty, 2000 + i * 8 + s), fade = TR.fadeOf(full, h(0)); if (!fade) continue;
    const way = i % 2 ? 1 : -1, d = way * (now * WALK % r.len) + r.phase + i * r.len / r.n, p = along(r, d); if (TR.hidden(see, p[0], p[1])) continue; const a = along(r, d - 0.6), b = along(r, d + 0.6), l = hyp(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / l * way, (b[1] - a[1]) / l * way];
    out.push({ id: `w${T.tx}/${T.ty}/${r.i}/${i}`, x: p[0] - u[1] * PASS, z: p[1] + u[0] * PASS, u, step: (now * WALK % 1.5 / 1.5 + h(1)) * 2 * Math.PI, size: 0.92 + h(2) * 0.16, coat: h(3) < 0.4, tint: Math.floor(h(4) * 3), fade }); }
  return out;
}
function standing(T, g, now) { // one to three people facing each other, far fewer in a small town
  const h = s => L.hash01(T.tx * 4096 + g.i, T.ty, 3000 + s), fade = TR.fadeOf(TR.curve(OPEN[g.k], TR.hourAt(T, now)), 0.05 + h(0) / g.share); if (!fade) return [];
  const n = 1 + Math.floor(h(1) * 3), turn = h(2) * 2 * Math.PI;
  return Array.from({ length: n }, (_, i) => { const a = turn + i * 2 * Math.PI / n, r = n > 1 ? 0.48 : 0; return { id: `s${T.tx}/${T.ty}/${g.i}/${i}`, x: g.x + Math.cos(a) * r, z: g.z + Math.sin(a) * r, u: [-Math.cos(a), -Math.sin(a)], step: null, sway: Math.sin(now % 86400 * 0.7 + h(3 + i) * 6) * 0.03, size: 0.92 + h(6 + i) * 0.16, coat: h(9 + i) < 0.4, tint: Math.floor(h(12 + i) * 3), fade }; });
}

// ---------- the shape of a person: right, up, forward ----------
const TINT = [[0.55, 0.85, 0.95], [0.36, 1, 0.82], [1, 0.8, 0.55]];
function draw(put, p) {
  const s = p.size, k = TINT[p.tint], f = p.fade, w = p.step === null ? 0 : 1, at = (x, y, z) => [x * s, y * s, z * s + (p.sway || 0) * y], four = (y, a, b) => [at(-a, y, -b), at(a, y, -b), at(a, y, b), at(-a, y, b)];
  const box = (A, B) => { for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; if (f === 1) { put.tri(A[i], A[j], B[j]); put.tri(A[i], B[j], B[i]); } put.line(A[i], B[i], k, 0.8 * f); put.line(B[i], B[j], k, 0.8 * f); } }, hip = four(0.9, 0.14, 0.09);
  box(hip, four(1.42, 0.21, 0.11)); if (p.coat) box(hip, four(0.52, 0.24, 0.17));
  const c = [at(0, 1.47, 0.02), at(0.115, 1.66, 0), at(0, 1.66, 0.13), at(-0.115, 1.66, 0), at(0, 1.66, -0.13), at(0, 1.8, 0)]; for (const e of [-1, 1]) put.line(at(0.21 * e, 1.42, 0), c[0], k, 0.8 * f); // shoulders up to the chin
  for (let i = 1; i < 5; i++) { const j = i % 4 + 1; for (const e of [c[0], c[5]]) { if (f === 1) put.tri(e, c[i], c[j]); put.line(e, c[i], k, f); } put.line(c[i], c[j], k, f); }
  for (const e of [-1, 1]) { const a = w ? Math.sin(p.step) * e : 0, lift = w ? Math.max(0, Math.cos(p.step) * e) : 0, knee = at(0.09 * e, 0.48 + lift * 0.06, a * 0.17 + 0.04 + lift * 0.1), foot = at(0.09 * e, 0.04 + lift * 0.1, a * 0.34);
    put.line(at(0.09 * e, 0.9, 0), knee, k, 0.9 * f); put.line(knee, foot, k, 0.9 * f); put.line(foot, at(0.09 * e, 0.03 + lift * 0.08, a * 0.34 + 0.16), k, 0.9 * f);
    const elbow = at(0.27 * e, 1.14, -a * 0.12), hand = at(0.26 * e, 0.9, -a * 0.28 + 0.06); put.line(at(0.21 * e, 1.4, 0), elbow, k, 0.8 * f); put.line(elbow, hand, k, 0.8 * f); }
}
return { places, kindOf, ready: TR.slices('crowd', build), busy, walkers, standing, draw, KEEP, WALK };
});
