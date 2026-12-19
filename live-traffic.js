// SpyGame live view: ornamental traffic in the air above the streets, higher than the drones.
// Never at street level: cars that stop for a player would teach that a real road is safe to cross.
// Every side of every street belongs to exactly one closed loop. Craft on a loop are spaced by time and
// loops are kept apart, so nothing ever collides. Map and clock only, so every phone agrees. No graphics.
// live-crowd.js uses the same loops for the pavements.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./live-core.js'), require('./live-style.js'), require('./live-patrol.js')); else root.LiveTraffic = make(root.LiveCore, root.LiveStyle, root.LivePatrol); })(typeof self !== 'undefined' ? self : this, function (L, ST, PT) {
'use strict';
const hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
const LOW = 11.6, STEP = 1.8, HIGH = LOW + 3 * STEP, WIDE = 1.2, TALL = 0.65; // m: lowest and highest lane, half a craft
const SPEED = 11, SLOW = 4.5, PUSH = 3; // m/s, m/s in a tight bend, m/s2
const GAP_CITY = 110, GAP_TOWN = 650, CLEAR_S = 1.4; // m of lane per craft, s kept free where a loop meets itself

// ---------- loops along the sides of streets ----------
// o.offsets(w, tight): distances from the middle of a road of half width w, best first, closer in when tight. o.near(T, A, B): what could be in the way.
// o.free(list, x, z): room here. o.level: fly at different heights. o.apart: keep loops away from each other.
const turnOf = (u, v) => Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]); // positive is a right turn
function lane(A, B, l, w, list, o, tight) { // distance from the middle of the road at every 3 m, or null when there is no way through
  const m = Math.max(1, Math.round(l / 3)), c = o.offsets(w, tight), u = [(B.x - A.x) / l, (B.z - A.z) / l];
  const ok = (k, j) => { const s = (k + 0.5) * l / m; return o.free(list, A.x + u[0] * s - u[1] * c[j], A.z + u[1] * s + u[0] * c[j]); };
  let plain = true; if (list.length) for (let k = 0; k < m && plain; k++) plain = ok(k, 0); if (plain) return new Array(m).fill(c[0]);
  let cost = c.map(() => 0); const back = [];
  for (let k = 0; k < m; k++) { const prev = cost; cost = []; back.push([]);
    for (let j = 0; j < c.length; j++) { let best = 1e9, from = 0; if (ok(k, j)) for (let i = 0; i < c.length; i++) { const jump = Math.abs(c[i] - c[j]); if (k && jump > 1.3) continue; const v = prev[i] + (k ? jump : 0) + Math.abs(c[j] - c[0]) * 0.3; if (v < best) { best = v; from = i; } } cost.push(best); back[k].push(from); } }
  let j = cost.indexOf(Math.min(...cost)); if (cost[j] >= 1e9) return null;
  const out = []; for (let k = m - 1; k >= 0; k--) { out.push(c[j]); j = back[k][j]; } return out.reverse();
}
function trace(T, N, E, o) { // which street follows which. One way in, one way out, so loops never share a side
  const at = N.map(() => []), next = new Map(), height = new Map(), quarter = f => ((f + Math.PI / 4) / (Math.PI / 2) % 4 + 4) % 4;
  E.forEach((e, i) => { if (e.dead) return; const f = Math.atan2(N[e.b].z - N[e.a].z, N[e.b].x - N[e.a].x); at[e.a].push({ out: i * 2, f }); at[e.b].push({ out: i * 2 + 1, f: Math.atan2(-Math.sin(f), -Math.cos(f)) }); });
  at.forEach((list, n) => { const k = list.length; if (!k) return; list.sort((p, q) => p.f - q.f || p.out - q.out);
    const inward = f => quarter(f + Math.PI), bend = (p, q) => Math.abs(Math.abs(p.f - q.f) - Math.PI);
    const cross = o.level && k === 4 && bend(list[0], list[2]) < 0.5 && bend(list[1], list[3]) < 0.5 && L.hash01(T.tx * 4096 + Math.round(N[n].x), T.ty * 4096 + Math.round(N[n].z), 71) < 0.65;
    const order = cross && list.map((p, i) => [inward(p.f), i]).sort((p, q) => p[0] - q[0]).map(p => p[1]);
    // straight over at four different heights, or else the first street on the right, which crosses nobody
    list.forEach((p, i) => { next.set(p.out ^ 1, list[cross ? (i + 2) % 4 : (i + k - 1) % k].out); height.set(p.out ^ 1, cross ? order.indexOf(i) : Math.floor(inward(p.f))); }); });
  const seen = new Set(), cycles = []; for (const s of next.keys()) { if (seen.has(s)) continue; const c = []; for (let d = s; !seen.has(d); d = next.get(d)) { seen.add(d); c.push(d); } cycles.push(c); }
  return { cycles, height };
}
function path(N, E, cyc, height, o) { // one loop as points [x, y, z, street]
  const m = cyc.length, D = cyc.map(d => { const e = E[d >> 1], r = d & 1, A = N[r ? e.b : e.a], B = N[r ? e.a : e.b]; return { A, u: [(B.x - A.x) / e.l, (B.z - A.z) / e.l], l: e.l, off: e.off[r], e: d >> 1, y: o.level ? LOW + STEP * height.get(d) : 0 }; });
  const trim = D.map((d, i) => { const n = D[(i + 1) % m], a = turnOf(d.u, n.u), off = Math.max(d.off[d.off.length - 1], n.off[0]); return Math.min(40, Math.max(Math.min(o.level ? 7 : 2, d.l * 0.3, n.l * 0.3), a > 0.05 ? off * Math.tan(Math.min(a, 2.8) / 2) + 0.8 : 0)); }), runs = [];
  D.forEach((d, i) => { const from = trim[(i + m - 1) % m], to = d.l - trim[i], y0 = D[(i + m - 1) % m].y, k = d.off.length, pts = [];
    for (let j = 0; j < k; j++) { const s = (j + 0.5) * d.l / k; if (s >= from && s <= to) pts.push([d.A.x + d.u[0] * s - d.u[1] * d.off[j], y0 + (d.y - y0) * smooth((s - from) / Math.max(1, to - from)), d.A.z + d.u[1] * s + d.u[0] * d.off[j], d.e]); }
    if (pts.length) runs.push({ pts, u: d.u }); });
  if (!runs.length) return null; const out = [];
  runs.forEach((r, i) => { out.push(...r.pts); const n = runs[(i + 1) % runs.length], P = r.pts[r.pts.length - 1], Q = n.pts[0], far = hyp(Q[0] - P[0], Q[2] - P[2]), back = Math.abs(turnOf(r.u, n.u)) > 2, h = far * (back ? 0.67 : 0.38), parts = Math.max(2, Math.min(12, Math.ceil(far / 1.2)));
    for (let k = 1; k < parts; k++) { const t = k / parts, v = 1 - t, b = [v * v * v, 3 * v * v * t, 3 * v * t * t, t * t * t]; out.push([b[0] * P[0] + b[1] * (P[0] + r.u[0] * h) + b[2] * (Q[0] - n.u[0] * h) + b[3] * Q[0], P[1] + (Q[1] - P[1]) * smooth(t), b[0] * P[2] + b[1] * (P[2] + r.u[1] * h) + b[2] * (Q[2] - n.u[1] * h) + b[3] * Q[2], P[3]]); } });
  const keep = out.filter((p, i) => { const q = out[(i + 1) % out.length]; return hyp(p[0] - q[0], p[2] - q[2]) > 0.05; }); return keep.length > 3 ? keep : null;
}
function* fine(pts, step) { for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], m = Math.ceil(hyp(b[0] - a[0], b[2] - a[2]) / step); for (let k = 0; k < m; k++) yield [a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m, a[2] + (b[2] - a[2]) * k / m, a[3], i + k / m]; } }
const cellOf = (x, z, g) => (Math.floor(x / g) + 64) * 65536 + Math.floor(z / g) + 64;
const SIDE = 2.4, OVER = 2 * TALL + 0.1, ROUNDS = 60, PATIENCE = 8;
function* loops(T, o) {
  const N = yield* PT.network(T, () => true), E = [], known = new Map();
  const sides = (a, b, e, tight) => { const A = N[a], B = N[b], list = o.near(T, A, B), p = lane(A, B, e.l, e.w, list, o, tight), q = p && lane(B, A, e.l, e.w, list, o, tight); return q && [p, q]; };
  for (let a = 0; a < N.length; a++) for (const e of N[a].to) { if (e.n < a) continue; yield; const off = sides(a, e.n, e, false); if (off) E.push({ a, b: e.n, l: e.l, w: e.w, off, tight: false, dead: false }); }
  let good = []; if (o.stats) o.stats.length = 0;
  for (let round = 1; round <= ROUNDS; round++) { // a street that does not work out is kept closer to its middle, then taken away, and the loops are drawn again
    yield; const { cycles, height } = trace(T, N, E, o), bad = new Set(); good = [];
    for (const c of cycles) { const key = c.map(d => d + (E[d >> 1].tight ? 't' : '') + ':' + height.get(d) + ':' + (o.level ? height.get(c[c.length - 1]) : 0)).join(); let k = known.get(key);
      if (!k) { yield; const pts = path(N, E, c, height, o); let wrong = -1, n = 0, by = null, list = null; if (pts) for (const p of fine(pts, 0.7)) { if (++n % 60 === 0) yield; if (!by || hyp(p[0] - by.x, p[2] - by.z) > 6) { by = { x: p[0], z: p[2] }; list = o.near(T, by, by); } if (!o.free(list, p[0], p[2])) { wrong = p[3]; break; } } known.set(key, k = { pts, wrong }); }
      if (k.wrong >= 0) bad.add(k.wrong); else if (k.pts) good.push(k); }
    if (o.apart) { const grid = new Map(), lost = new Set(), list = []; let n = 0; // points 1.5 m apart, kept with the loop: x, y, z, street, distance, loop
      for (const k of good) { const c = list.length; list.push(k); if (!k.dots) { yield; k.dots = []; let d = 0, last = null; for (const p of fine(k.pts, 1.5)) { if (last) d += hyp(p[0] - last[0], p[2] - last[2]); last = p; k.dots.push([p[0], p[1], p[2], p[3], d, 0, cellOf(p[0], p[2], 3)]); } k.round = d; }
        for (const p of k.dots) { if (++n % 400 === 0) yield; p[5] = c; const g = grid.get(p[6]); if (g) g.push(p); else grid.set(p[6], [p]); } }
      for (const [g, here] of grid) { if (++n % 150 === 0) yield; for (const s of [0, 1, 65535, 65536, 65537]) { const there = grid.get(g + s); if (there) for (let i = 0; i < here.length; i++) for (let j = s ? 0 : i + 1; j < there.length; j++) { const p = here[i], q = there[j];
        if (Math.abs(p[1] - q[1]) >= OVER || (p[0] - q[0]) ** 2 + (p[2] - q[2]) ** 2 >= SIDE * SIDE) continue;
        if (p[5] === q[5]) { const d = Math.abs(p[4] - q[4]); if (Math.min(d, list[p[5]].round - d) < 12) continue; } // just its own tail, not a meeting
        const a = E[p[3]], b = E[q[3]], first = a.l < b.l || (a.l === b.l && p[3] < q[3]); bad.add(first ? p[3] : q[3]); if (round > PATIENCE) bad.add(first ? q[3] : p[3]); lost.add(Math.max(p[5], q[5])); } } }
      if (round === ROUNDS) good = good.filter((_, i) => !lost.has(i)); }
    if (o.stats) o.stats.push(bad.size); if (!bad.size) break; for (const i of bad) { const e = E[i], off = !e.tight && round <= PATIENCE && sides(e.a, e.b, e, true); if (off) { e.off = off; e.tight = true; } else e.dead = true; }
  }
  const C = T.own / ST.CHUNKS, out = []; // points, lengths, and how much of it lies in a city
  for (const { pts } of good) { yield; const S = [0]; let city = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; S.push(S[i] + hyp(q[0] - p[0], q[2] - p[2])); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]);
      if (T.chunks[clamp(Math.floor(p[2] / C), 0, ST.CHUNKS - 1) * ST.CHUNKS + clamp(Math.floor(p[0] / C), 0, ST.CHUNKS - 1)].city) city++; });
    out.push({ i: out.length, pts, S, len: S[pts.length], city: city / pts.length, x0, x1, z0, z1 }); }
  return out;
}

// ---------- a job that is done in slices of about ms milliseconds, true once it is finished ----------
function slices(name, work) { const job = name + 'Work'; return (T, ms) => { if (T[name]) return true; const g = T[job] = T[job] || work(T), end = performance.now() + ms; do { const r = g.next(); if (r.done) { T[name] = r.value; T[job] = null; return true; } } while (performance.now() < end); return false; }; }

// ---------- time of day, from the sun's position over the place, so phones in other time zones agree ----------
const hourAt = (T, now) => (((now / 3600 + ((T.tx + 0.5) / L.N * 360 - 180) / 15) % 24) + 24) % 24;
function curve(table, h) { for (let i = 1; i < table.length; i++) if (h <= table[i][0]) { const [a, v] = table[i - 1], [b, w] = table[i]; return v + (w - v) * (h - a) / (b - a); } return table[0][1]; }
const FLOW = [[0, 0.3], [3, 0.15], [5, 0.25], [7.5, 1], [9.5, 0.8], [15, 0.85], [17, 1], [19, 0.8], [22, 0.5], [24, 0.3]];
const fadeOf = (busy, rank) => clamp((busy - rank) / 0.02, 0, 1); // comes and goes over minutes, never in a blink

// ---------- traffic ----------
const SPOTS = [LOW, LOW + 3, HIGH].flatMap(y => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [0.7, -0.7], [-0.7, 0.7], [-0.7, -0.7]].map(([i, j]) => [i * WIDE, j * WIDE, y]));
const AIR = {
  level: true, apart: true, offsets: (w, tight) => tight ? [1.8, 2.6, 3.6, 4.6, 5.7, 6.8] : [2.6, 1.8, 3.6, 4.6, 5.7, 6.8],
  near(T, A, B) { const r = 9, x0 = Math.min(A.x, B.x) - r, x1 = Math.max(A.x, B.x) + r, z0 = Math.min(A.z, B.z) - r, z1 = Math.max(A.z, B.z) + r, meets = o => o.x0 <= x1 && o.x1 >= x0 && o.z0 <= z1 && o.z1 >= z0, list = [];
    for (const c of T.chunks) if (meets(c)) for (const b of c.list) if (b.y0 < HIGH + TALL && b.top > LOW - TALL && meets(b)) list.push(b);
    for (const p of T.panels) if (meets(p)) list.push(p); return list; },
  free(list, x, z) { for (const b of list) { if (b.half) { const t = clamp(((x - b.x) * b.half[0] + (z - b.z) * b.half[1]) / (b.half[0] ** 2 + b.half[1] ** 2), -1, 1); if (hyp(x - b.x - b.half[0] * t, z - b.z - b.half[1] * t) < WIDE + 0.2) return false; }
    else if (x > b.x0 - WIDE && x < b.x1 + WIDE && z > b.z0 - WIDE && z < b.z1 + WIDE) for (const [i, j, y] of SPOTS) if (ST.inside(b, x + i, z + j, y)) return false; } return true; }
};
function* build(T) {
  T.panels = []; // adverts hanging at the height of the lanes
  for (const c of T.chunks) if (c.city) { yield; const o = ST.makeOut(); ST.detail(T, c, o); if (!c.marks) c.marks = ST.marksOf(o);
    for (const { quad: q, slot } of o.ads) { if (slot.kind === 'ground' || slot.kind === 'wall' || q[3][1] > HIGH + TALL + 0.3 || q[0][1] < LOW - TALL - 0.3) continue; const h = [(q[1][0] - q[0][0]) / 2, (q[1][2] - q[0][2]) / 2], x = (q[0][0] + q[1][0]) / 2, z = (q[0][2] + q[1][2]) / 2; T.panels.push({ x, z, half: h, x0: x - Math.abs(h[0]), x1: x + Math.abs(h[0]), z0: z - Math.abs(h[1]), z1: z + Math.abs(h[1]) }); } }
  const all = yield* loops(T, AIR), out = [];
  for (const r of all) { yield; const m = r.pts.length, v = [], P = r.pts, rnd = s => L.hash01(T.tx * 4096 + r.i, T.ty, 300 + s); // slower where it bends, and no sudden braking
    for (let i = 0; i < m; i++) { let a = i, b = i; while (a > 0 && r.S[i] - r.S[a] < 4) a--; while (b < m - 1 && r.S[b] - r.S[i] < 4) b++; const A = P[a], B = P[(a + 1) % m], D = P[b], F = P[(b + 1) % m]; v.push(clamp(SPEED * (1 - Math.abs(turnOf([B[0] - A[0], B[2] - A[2]], [F[0] - D[0], F[2] - D[2]])) * 0.5), SLOW, SPEED)); }
    const gap = i => r.S[i + 1] - r.S[i]; for (let k = 0; k < 2 * m; k++) { const i = k % m, j = (i + 1) % m; v[j] = Math.min(v[j], Math.sqrt(v[i] ** 2 + 2 * PUSH * gap(i))); } for (let k = 2 * m - 1; k >= 0; k--) { const i = k % m, j = (i + 1) % m; v[i] = Math.min(v[i], Math.sqrt(v[j] ** 2 + 2 * PUSH * gap(i))); }
    const t = [0]; for (let i = 0; i < m; i++) t.push(t[i] + 2 * gap(i) / (v[i] + v[(i + 1) % m])); r.t = t; r.time = t[m];
    const meet = [], grid = new Map(); let seen = 0; // where the loop comes close to itself, as differences in time
    for (const p of fine(P, 1.5)) { if (++seen % 200 === 0) yield; const g = cellOf(p[0], p[2], 3), i = Math.floor(p[4]), at = t[i] + (t[i + 1] - t[i]) * (p[4] - i); for (const s of [-65537, -65536, -65535, -1, 0, 1, 65535, 65536, 65537]) for (const [q, w] of grid.get(g + s) || []) { const d = at - w; if (Math.min(d, r.time - d) > 1.5 && Math.abs(p[1] - q[1]) < OVER && hyp(p[0] - q[0], p[2] - q[2]) < SIDE) meet.push(d); } if (!grid.has(g)) grid.set(g, []); grid.get(g).push([p, at]); }
    const want = Math.floor(r.len * (r.city / GAP_CITY + (1 - r.city) / GAP_TOWN) + rnd(0)); let n = 0;
    for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4].map(d => want + d)) if (want && k > 0 && r.time / k > 3.5 && meet.every(d => { const e = d % (r.time / k); return e > CLEAR_S && e < r.time / k - CLEAR_S; })) { n = k; break; }
    r.n = n; r.phase = rnd(1) * r.time; if (n) out.push(r); }
  return out;
}
function along(r, t) { const A = r.t; t = ((t % r.time) + r.time) % r.time; let a = 0, b = A.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (A[m] <= t) a = m; else b = m; }
  const k = (t - A[a]) / (A[b] - A[a] || 1), p = r.pts[a], q = r.pts[b % r.pts.length]; return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k]; }
// Every craft of a loop at a moment (seconds since 1970). fade: 0 is not there, 1 is all there.
// see: { x, z, r }, when only the ones within r metres of a spot are wanted
const hidden = (see, x, z) => see && (Math.abs(x - see.x) > see.r || Math.abs(z - see.z) > see.r);
function state(T, r, now, see) {
  const busy = curve(FLOW, hourAt(T, now)), out = [];
  for (let i = 0; i < r.n; i++) { const h = s => L.hash01(T.tx * 4096 + r.i, T.ty, 1000 + i * 8 + s), fade = fadeOf(busy, h(0) * 0.98); if (!fade) continue;
    const t = now + r.phase + i * r.time / r.n, p = along(r, t); if (hidden(see, p[0], p[2])) continue; const a = along(r, t - 0.3), b = along(r, t + 0.3), l = hyp(b[0] - a[0], b[2] - a[2]) || 1; out.push({ id: `${T.tx}/${T.ty}/${r.i}/${i}`, x: p[0], y: p[1], z: p[2], u: [(b[0] - a[0]) / l, (b[2] - a[2]) / l], kind: Math.floor(h(1) * 3), tint: Math.floor(h(2) * 3), fade }); }
  return out;
}

// ---------- the shape of a craft: right, up, forward ----------
const TINT = [[0.21, 0.9, 1], [0.6, 0.48, 1], [1, 0.75, 0.43]], LAMP = [1, 0.96, 0.85], TAIL = [1, 0.2, 0.2];
const hull = s => { const e = [], f = []; s.forEach((c, i) => c.forEach((p, j) => { const n = (j + 1) % c.length; e.push([p, c[n]]); if (i) { const a = s[i - 1][j], b = s[i - 1][n]; e.push([a, p]); f.push([a, b, c[n]], [a, c[n], p]); } })); for (const c of [s[0], s[s.length - 1]]) for (let i = 2; i < c.length; i++) f.push([c[0], c[i - 1], c[i]]); return { e, f, nose: s[0], tail: s[s.length - 1] }; };
const ring = (w, lo, hi, z) => [[-w, lo, z], [-w * 0.6, hi, z], [w * 0.6, hi, z], [w, lo, z]];
const CRAFT = [[ring(0.25, -0.1, 0.05, 2.3), ring(0.9, -0.3, 0.45, 0.2), ring(1, -0.2, 0.35, -1.8)], [ring(0.5, -0.3, 0.1, 1.5), ring(0.85, -0.5, 0.6, 0.5), ring(0.85, -0.5, 0.6, -0.7), ring(0.45, -0.25, 0.25, -1.5)], [ring(0.7, -0.5, 0.2, 2.7), ring(1, -0.6, 0.6, 1.7), ring(1, -0.6, 0.6, -2.5)]].map(hull);
function draw(put, c) {
  const m = CRAFT[c.kind], k = TINT[c.tint], f = c.fade, [p, , , q] = m.nose, [r, , , s] = m.tail;
  if (f === 1) for (const [a, b, d] of m.f) put.tri(a, b, d);
  for (const [a, b] of m.e) put.line(a, b, k, 0.75 * f);
  put.line(p, q, LAMP, f); put.line(r, s, TAIL, f); for (const a of [r, s]) put.line(a, [a[0], a[1], a[2] - 1.6], TAIL, 0.8 * f, 0); // fading light behind it
}
return { hidden, loops, slices, hourAt, curve, fadeOf, ready: slices('traffic', build), state, draw, LOW, HIGH, TALL, SPEED, SLOW };
});
