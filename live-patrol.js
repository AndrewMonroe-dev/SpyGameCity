// SpyGame live view: where NUA's drones are. City streets only.
// A route is worked out from the map tile, a position from the clock, so two players on the same
// corner see the same drone doing the same thing. No graphics in here.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./live-core.js'), require('./live-style.js')); else root.LivePatrol = make(root.LiveCore, root.LiveStyle); })(typeof self !== 'undefined' ? self : this, function (L, ST) {
'use strict';
const SPEED = 3, CRAWL = 0.25, RAMP = 1, SCAN = 5, BODY = 1.2, ROAM = 260, PER = 3; // m/s, m/s, s, s, m, m, drones per city block
const RAMP_M = (SPEED + CRAWL) / 2 * RAMP, SCAN_M = CRAWL * SCAN, SHORTEST = 2 * RAMP_M + SCAN_M + 0.5;
const hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- the street network of a tile ----------
// Room for the whole body at every height a drone uses
const SPOTS = [3, 4, 6.5, 9].flatMap(y => [[0, 0], [BODY, 0], [-BODY, 0], [0, BODY], [0, -BODY]].map(([i, j]) => [i, j, y]));
function around(T, ax, az, bx, bz) { // the few buildings that could be in the way between two points
  const x0 = Math.min(ax, bx) - BODY, x1 = Math.max(ax, bx) + BODY, z0 = Math.min(az, bz) - BODY, z1 = Math.max(az, bz) + BODY, meets = o => o.x0 <= x1 && o.x1 >= x0 && o.z0 <= z1 && o.z1 >= z0, list = [];
  for (const c of T.chunks) if (meets(c)) for (const b of c.list) if (b.y0 <= 9 && b.top > 3 && meets(b)) list.push(b); return list;
}
function free(T, x, z, list) { for (const b of list || around(T, x, z, x, z)) for (const [i, j, y] of SPOTS) if (ST.inside(b, x + i, z + j, y)) return false; return true; }
function clip(s, M) { // keep the part inside the tile
  let t0 = 0, t1 = 1; const dx = s[2] - s[0], dz = s[3] - s[1];
  for (const [p, q] of [[-dx, s[0]], [dx, M - s[0]], [-dz, s[1]], [dz, M - s[1]]]) { if (p === 0) { if (q < 0) return null; } else { const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); } }
  return t0 < t1 ? [s[0] + dx * t0, s[1] + dz * t0, s[0] + dx * t1, s[1] + dz * t1] : null;
}
function graph(T) { while (!ready(T, 1000)); return T.graph; }
function ready(T, ms) { // works on the network for about ms milliseconds, true once it is finished
  if (T.graph) return true; const end = performance.now() + ms, work = T.graphWork = T.graphWork || build(T);
  do if (work.next().done) { T.graphWork = null; return true; } while (performance.now() < end); return false;
}
function* build(T) { T.graph = yield* network(T, (A, B, l) => {
  const list = around(T, A.x, A.z, B.x, B.z); if (list.length) for (let k = 0, m = Math.ceil(l / 2); k <= m; k++) if (!free(T, A.x + (B.x - A.x) * k / m, A.z + (B.z - A.z) * k / m, list)) return false; return true; }); }
// Corners joined by streets, also used by live-traffic.js. open(A, B, length) says whether a street may be used
function* network(T, open) { // stops for breath at every yield
  const S = T.segs.filter(s => !s[4]).map(s => { const c = clip(s, T.own); return c && [...c, s[5]]; }).filter(Boolean), cut = S.map(() => [0, 1]), G = 40, grid = new Map();
  S.forEach((s, i) => { for (let a = Math.floor((Math.min(s[0], s[2]) - 2) / G); a <= Math.floor((Math.max(s[0], s[2]) + 2) / G); a++) for (let b = Math.floor((Math.min(s[1], s[3]) - 2) / G); b <= Math.floor((Math.max(s[1], s[3]) + 2) / G); b++) { const k = a * 4096 + b; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); } });
  const seen = new Set(); yield;
  for (const list of grid.values()) { yield; for (let m = 0; m < list.length; m++) for (let n = m + 1; n < list.length; n++) {
    const i = list[m], j = list[n], key = i * 65536 + j; if (seen.has(key)) continue; seen.add(key);
    const a = S[i], b = S[j], ux = a[2] - a[0], uz = a[3] - a[1], vx = b[2] - b[0], vz = b[3] - b[1], d = ux * vz - uz * vx, wx = b[0] - a[0], wz = b[1] - a[1];
    if (Math.abs(d) > 1e-6) { const t = (wx * vz - wz * vx) / d, s = (wx * uz - wz * ux) / d; if (t >= 0 && t <= 1 && s >= 0 && s <= 1) { cut[i].push(t); cut[j].push(s); } }
    for (const [p, q, pi] of [[a, b, i], [b, a, j]]) { const px = p[2] - p[0], pz = p[3] - p[1], l = px * px + pz * pz; for (const e of [0, 2]) { const t = ((q[e] - p[0]) * px + (q[e + 1] - p[1]) * pz) / l; if (t > 0 && t < 1 && hyp(p[0] + px * t - q[e], p[1] + pz * t - q[e + 1]) < 1.2) cut[pi].push(t); } }
  } }
  const nodes = [], near = new Map(), node = (x, z) => {
    const a = Math.floor(x / 1.5), b = Math.floor(z / 1.5);
    for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) for (const n of near.get(i * 8192 + j) || []) if (hyp(nodes[n].x - x, nodes[n].z - z) < 1.2) return n;
    const k = a * 8192 + b; if (!near.has(k)) near.set(k, []); near.get(k).push(nodes.length); nodes.push({ x, z, to: [] }); return nodes.length - 1; };
  for (let i = 0; i < S.length; i++) { yield; const s = S[i], at = t => [s[0] + (s[2] - s[0]) * t, s[1] + (s[3] - s[1]) * t], c = cut[i].sort((a, b) => a - b);
    for (let j = 0; j < c.length - 1; j++) { const a = node(...at(c[j])), b = node(...at(c[j + 1])); if (a === b || nodes[a].to.some(e => e.n === b)) continue;
      const A = nodes[a], B = nodes[b], l = hyp(B.x - A.x, B.z - A.z);
      if (open(A, B, l)) { A.to.push({ n: b, l, w: s[4] }); B.to.push({ n: a, l, w: s[4] }); } } }
  return nodes;
}

// ---------- one loop through the streets, starting in one city block ----------
function walk(T, N, start, rnd) {
  const path = [start], used = new Map(), edge = (a, b) => a < b ? a * 65536 + b : b * 65536 + a; let cur = start, prev = -1, len = 0, n = 0;
  const go = (b, l) => { used.set(edge(cur, b), (used.get(edge(cur, b)) || 0) + 1); prev = cur; cur = b; len += l; path.push(b); };
  while (len < 700 && n++ < 400) {
    const A = N[cur], P = prev >= 0 ? N[prev] : null, pl = P && hyp(A.x - P.x, A.z - P.z); let best = null, bs = -1e9;
    for (const e of A.to) { const B = N[e.n]; if (hyp(B.x - N[start].x, B.z - N[start].z) > ROAM) continue;
      const ahead = P ? ((A.x - P.x) * (B.x - A.x) + (A.z - P.z) * (B.z - A.z)) / (pl * e.l) : 0, s = (e.n === prev ? -50 : 0) + ahead * 0.5 + rnd() - (used.get(edge(cur, e.n)) || 0) * 1.5; if (s > bs) { bs = s; best = e; } }
    if (!best) break; go(best.n, best.l);
  }
  // shortest way home, rather not over the same street
  const dist = new Map([[cur, 0]]), from = new Map(), open = new Set([cur]);
  while (open.size) { let a = -1, d = 1e18; for (const o of open) if (dist.get(o) < d) { d = dist.get(o); a = o; } open.delete(a); if (a === start) break;
    for (const e of N[a].to) { const w = d + e.l * (1 + 0.5 * (used.get(edge(a, e.n)) || 0)) + (a === cur && e.n === prev ? 100 : 0); if (w < (dist.has(e.n) ? dist.get(e.n) : 1e18)) { dist.set(e.n, w); from.set(e.n, a); open.add(e.n); } } }
  if (cur !== start) { const back = []; for (let a = start; a !== cur; a = from.get(a)) back.push(a); path.push(...back.reverse()); }
  return path;
}
function route(T, ci, w) { // w: which of the block's drones
  const c = T.chunks[ci]; if (!c.city) return null; c.routes = c.routes || []; if (c.routes[w] !== undefined) return c.routes[w];
  const N = graph(T), C = T.own / ST.CHUNKS, x0 = ci % ST.CHUNKS * C, z0 = Math.floor(ci / ST.CHUNKS) * C, here = []; c.routes[w] = null;
  N.forEach((n, i) => { if (n.to.length && n.x >= x0 && n.x < x0 + C && n.z >= z0 && n.z < z0 + C) here.push(i); });
  let k = 0; const rnd = () => L.hash01(T.tx * 64 + ci, T.ty, 1000 + w * 100000 + k++);
  for (let tries = 0; tries < 8 && here.length; tries++) {
    const path = walk(T, N, here[Math.floor(rnd() * here.length)], rnd).slice(0, -1).map(i => [N[i].x, N[i].z]), m = path.length; if (m < 4) continue;
    const pts = [], turns = []; // corners rounded, turn-backs remembered
    for (let i = 0; i < m; i++) {
      const a = path[(i + m - 1) % m], b = path[i], d = path[(i + 1) % m], l1 = hyp(b[0] - a[0], b[1] - a[1]), l2 = hyp(d[0] - b[0], d[1] - b[1]), u = [(b[0] - a[0]) / l1, (b[1] - a[1]) / l1], v = [(d[0] - b[0]) / l2, (d[1] - b[1]) / l2], cs = u[0] * v[0] + u[1] * v[1];
      if (cs > 0.995) { pts.push(b); continue; } if (cs < -0.9) { turns.push(pts.length); pts.push(b); continue; }
      let arc = null; for (const r of [5, 2.5, 1]) { const q = Math.min(r, l1 * 0.45, l2 * 0.45); arc = [0, 0.2, 0.4, 0.6, 0.8, 1].map(t => [0, 1].map(j => (1 - t) ** 2 * (b[j] - u[j] * q) + 2 * t * (1 - t) * b[j] + t * t * (b[j] + v[j] * q))); if (arc.every(p => free(T, p[0], p[1]))) break; }
      pts.push(...arc);
    }
    pts.push(pts[0]); const S = [0]; for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = S[S.length - 1]; if (total < 200) continue;
    // where it slows to look at something: every turn-back, and every 30 to 60 m between
    const must = turns.map(i => S[i]), stops = []; for (let d = 30 + rnd() * 30; d < total - 20; d += 30 + rnd() * 30) if (must.every(q => Math.abs(q - d) > 20)) stops.push(d);
    const all = [...must.filter(q => q > SHORTEST && q < total - SHORTEST), ...stops].sort((a, b) => a - b).filter((d, i, a) => i === 0 || d - a[i - 1] > SHORTEST); all.push(total);
    const legs = []; let t = 0, from = 0; for (const to of all) { const d = to - from, cruise = (d - 2 * RAMP_M - SCAN_M) / SPEED, dur = SCAN + 2 * RAMP + cruise; legs.push({ from, t, cruise, dur, mark: undefined }); t += dur; from = to; }
    c.routes[w] = { T, id: [T.tx, T.ty, ci, w].join('/'), ci, w, pts, S, total, legs, time: t, phase: rnd() * t, seed: rnd() * 100 }; break;
  }
  return c.routes[w];
}

// ---------- where a drone is at a moment (seconds since 1970) ----------
function along(R, d) {
  const S = R.S; let a = 0, b = S.length - 1; d = clamp(d, 0, R.total); while (b - a > 1) { const m = (a + b) >> 1; if (S[m] <= d) a = m; else b = m; }
  const k = S[b] > S[a] ? (d - S[a]) / (S[b] - S[a]) : 0; return [R.pts[a][0] + (R.pts[b][0] - R.pts[a][0]) * k, R.pts[a][1] + (R.pts[b][1] - R.pts[a][1]) * k];
}
const height = (R, now) => 6.2 + 1.9 * Math.sin(now % 86400 * 0.21 + R.seed) + 0.2 * Math.sin(now % 86400 * 1.3 + R.seed); // 4.1 to 8.3 m
function state(R, now) { // each leg: look at something while crawling, speed up, cruise, slow down
  const t = (now + R.phase) % R.time; let a = 0, b = R.legs.length; while (b - a > 1) { const m = (a + b) >> 1; if (R.legs[m].t <= t) a = m; else b = m; }
  const g = R.legs[a], u = t - g.t; let d;
  if (u < SCAN) d = CRAWL * u;
  else if (u < SCAN + RAMP) { const w = u - SCAN; d = SCAN_M + CRAWL * w + (SPEED - CRAWL) * w * w / 2 / RAMP; }
  else if (u < SCAN + RAMP + g.cruise) d = SCAN_M + RAMP_M + SPEED * (u - SCAN - RAMP);
  else { const w = u - SCAN - RAMP - g.cruise; d = SCAN_M + RAMP_M + SPEED * g.cruise + SPEED * w - (SPEED - CRAWL) * w * w / 2 / RAMP; }
  const [x, z] = along(R, g.from + d); return { x, z, y: height(R, now), leg: a, scan: u < SCAN ? u / SCAN : -1 };
}
// What it looks at: a door, a building front, an advert or a patch of road, whichever the dice pick
// among the things in plain sight. A mark is a centre and two half-sizes.
function target(R, i) {
  const g = R.legs[i]; if (g.mark !== undefined) return g.mark;
  const T = R.T, [x, z] = along(R, g.from + SCAN_M / 2), y = 6.2, h = s => L.hash01(T.tx * 64 + R.ci, T.ty, 5000 + R.w * 100000 + i * 7 + s), kinds = {};
  for (const c of T.chunks) { if (x < c.x0 - 25 || x > c.x1 + 25 || z < c.z0 - 25 || z > c.z1 + 25) continue;
    for (const m of ST.marks(T, c)) { const dx = m.c[0] - x, dy = m.c[1] - y, dz = m.c[2] - z, d = hyp(dx, dy, dz); if (d < 4 || d > 24 || -(dx * m.n[0] + dz * m.n[1]) / d < 0.25) continue;
      let clear = true; for (let k = 1; k < 12 && clear; k++) clear = !ST.at(T, x + (dx + m.n[0] * 0.5) * k / 12, z + (dz + m.n[1] * 0.5) * k / 12, y + dy * k / 12); if (clear) (kinds[m.kind] = kinds[m.kind] || []).push(m); } }
  const [x2, z2] = along(R, Math.min(R.total, g.from + SCAN_M + 5)), l = hyp(x2 - x, z2 - z) || 1, f = [(x2 - x) / l, (z2 - z) / l]; // the road just ahead
  kinds.road = [{ kind: 'road', c: [x + f[0] * 4, 0.2, z + f[1] * 4], a: [-f[1] * 1.6, 0, f[0] * 1.6], b: [f[0] * 1.6, 0, f[1] * 1.6] }];
  const names = Object.keys(kinds).sort(), pickable = names.length > 1 && h(0) > 0.15 ? names.filter(n => n !== 'road') : names, list = kinds[pickable[Math.floor(h(1) * pickable.length)]];
  return (g.mark = list[Math.floor(h(2) * list.length)]);
}
// ---------- now and then it looks at the player instead ----------
// One roll per stop, on the player's own phone. Rare on purpose: about once in 18 hours on the street
// in Chicago, 36 in Tokyo. Everyone else sees the drone scan its usual target.
const CHANCE = 0.001, REACH = 24, EARLY = 0.15; // EARLY: the roll comes as the stop begins, so the sweep is seen whole
const stop = (R, now, leg) => Math.floor((now + R.phase) / R.time) * 1000 + leg; // a number for this one stop
const couldRead = (scan, dist) => scan >= 0 && scan < EARLY && dist <= REACH;
const reads = roll => roll < CHANCE;
function playerMark(p, pos) { // head to toe, just in front of the player on the drone's side
  const dx = pos[0] - p.x, dz = pos[2] - p.z, l = hyp(dx, dz), u = l > 0.01 ? [dx / l, dz / l] : [0, -1];
  return { c: [p.x + u[0] * 0.6, 1, p.z + u[1] * 0.6], a: [-u[1] * 0.55, 0, u[0] * 0.55], b: [0, 0.95, 0] };
}
return { network, ready, route, state, target, stop, couldRead, reads, playerMark, PER, SPEED, CHANCE, REACH };
});
