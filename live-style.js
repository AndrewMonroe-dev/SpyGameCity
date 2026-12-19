// SpyGame live view: what buildings look like. Footprints and streets are real, everything above
// the ground is invented: floors, windows, doors, roofs, tower crowns and advertising slots.
// Every choice comes from the map tile alone (never from where the player stands), so every phone
// sees the same door, roof and slot. No graphics library in here, it only fills plain number lists.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./live-core.js')); else root.LiveStyle = make(root.LiveCore); })(typeof self !== 'undefined' ? self : this, function (L) {
'use strict';
const FLOOR = 3.2, CHUNKS = 8, CITY_DENSITY = 0.8; // floor area divided by ground area that counts as "in a city"
const rgb = h => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
const CYAN = rgb(0x36e6ff), VIOLET = rgb(0x9a7bff), MINT = rgb(0x5dffd0), AMBER = rgb(0xffbe6e), BOT = rgb(0x02080b), TOP = rgb(0x0b2f3a), ROOF = rgb(0x08252e), SLOPE = rgb(0x0a2c37), DOOR = rgb(0x3a2410), PANEL = rgb(0x03090c);
const TOWER_TOP = [TOP, rgb(0x1a1f45), rgb(0x0b3a36)], ACCENT = [CYAN, VIOLET, MINT];
const rnd = (b, salt) => L.hash01(b.k[0], b.k[1], b.k[2] * 97 + salt);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

function roadClass(p) {
  if (p.brunnel === 'tunnel') return null;
  const c = p.class;
  if (/^(motorway|trunk|primary|secondary|tertiary)$/.test(c)) return 'main';
  if (c === 'minor') return 'street';
  if (c === 'service' || c === 'track') return 'service';
  if (c === 'path') return 'foot';
  if (c === 'rail' || c === 'transit') return 'rail';
  return null;
}

// ---------- reading a tile ----------
// Positions are metres from the tile's own corner, at the tile's own scale.
function ownScale(ty) { return 40075016.686 / L.N * Math.cos(Math.atan(Math.sinh(Math.PI * (1 - 2 * (ty + 0.5) / L.N)))); }
function readTile(d, tx, ty) {
  const own = ownScale(ty), C = own / CHUNKS;
  const T = { own, tx, ty, segs: [], chunks: Array.from({ length: CHUNKS * CHUNKS }, () => ({ list: [], slots: [], city: false, density: 0, x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9 })) };
  const chunkAt = (x, z) => T.chunks[clamp(Math.floor(z / C), 0, CHUNKS - 1) * CHUNKS + clamp(Math.floor(x / C), 0, CHUNKS - 1)];
  if (d.building) {
    const E = d.building.extent, s = own / E;
    for (const f of d.building.features) {
      if (f.type !== 3 || f.props.hide_3d) continue;
      for (const poly of L.polygons(f.geom)) {
        const r = poly[0]; let a = 1e9, b = -1e9, c = 1e9, e = -1e9;
        for (const q of r) { a = Math.min(a, q[0]); b = Math.max(b, q[0]); c = Math.min(c, q[1]); e = Math.max(e, q[1]); }
        const cx = (a + b) / 2, cy = (c + e) / 2;
        if (cx < 0 || cy < 0 || cx >= E || cy >= E) continue; // the neighbouring tile owns it
        const area = L.ringArea(r) * s * s, k = [tx * E + Math.round(cx), ty * E + Math.round(cy), r.length];
        const ht = L.buildingHeight(f.props.render_height, area, ...k);
        // whole floors only, so no window is ever cut by a roof
        const y0 = Math.round((f.props.render_min_height || 0) / FLOOR) * FLOOR, top = Math.max(y0 + FLOOR, Math.round(ht.h / FLOOR) * FLOOR), stories = Math.round(top / FLOOR);
        // an edge lying on the tile's cut line is not a real wall
        const cut = (p, q) => (p[0] === q[0] && (p[0] < 0 || p[0] > E)) || (p[1] === q[1] && (p[1] < 0 || p[1] > E));
        const cuts = poly.map(g => g.map((p, i) => cut(p, g[(i + 1) % g.length])));
        const B = { rings: poly.map(g => g.map(p => [p[0] * s, p[1] * s])), cuts, isCut: cuts.some(g => g.includes(true)), k, area, y0, top, floors: Math.round((top - y0) / FLOOR), stories, real: ht.real,
          kind: stories > 10 ? 'tower' : area < 260 && stories <= 3 ? 'house' : 'mid', x0: a * s, z0: c * s, x1: b * s, z1: e * s };
        const ch = chunkAt(cx * s, cy * s); ch.list.push(B); ch.density += area * B.floors / (C * C);
        ch.x0 = Math.min(ch.x0, B.x0); ch.z0 = Math.min(ch.z0, B.z0); ch.x1 = Math.max(ch.x1, B.x1); ch.z1 = Math.max(ch.z1, B.z1);
      }
    }
  }
  for (const c of T.chunks) c.city = c.density >= CITY_DENSITY;
  if (d.transportation) {
    const E = d.transportation.extent, s = own / E, taken = [];
    for (const f of d.transportation.features) {
      const c = f.type === 2 && roadClass(f.props); if (c !== 'main' && c !== 'street' && c !== 'service') continue;
      for (const g of f.geom) for (let i = 0; i < g.length - 1; i++) {
        const a = [g[i][0] * s, g[i][1] * s], b = [g[i + 1][0] * s, g[i + 1][1] * s], l = len(a, b); if (l < 0.01) continue;
        T.segs.push([a[0], a[1], b[0], b[1], c === 'service' ? 30 : 0, c === 'main' ? 5.5 : 3.75]); // the last is half the road's width. An alley counts as 30 m further away when choosing a front door
        // street advertising: projected on the road or hanging in the air above it
        if (c === 'service' || l < 20) continue;
        const m = lerp(a, b, 0.5), kx = tx * E + g[i][0] + g[i + 1][0], ky = ty * E + g[i][1] + g[i + 1][1];
        if (m[0] < 0 || m[1] < 0 || m[0] >= own || m[1] >= own || !chunkAt(...m).city || L.hash01(kx, ky, 5) > 0.5 || taken.some(q => len(q, m) < 70)) continue;
        const dir = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], kind = L.hash01(kx, ky, 6) < 0.55 ? 'float' : 'ground', y = 12.5 + L.hash01(kx, ky, 7) * 6; // above the drones
        if (kind === 'float' && [-4.5, 0, 4.5].some(o => at(T, m[0] - dir[1] * o, m[1] + dir[0] * o, y))) continue;
        taken.push(m); chunkAt(...m).slots.push({ id: `${kind}-${kx}-${ky}`, kind, m, dir, y });
      }
    }
  }
  return T;
}
// The building (other than skip) that fills the point (x, z) at height y
const inside = (b, x, z, y) => y >= b.y0 && y < b.top && x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && L.inRing(b.rings[0], x, z) && !b.rings.slice(1).some(h => L.inRing(h, x, z));
function at(T, x, z, y, skip) {
  for (const c of T.chunks) { if (x < c.x0 || x > c.x1 || z < c.z0 || z > c.z1) continue;
    for (const b of c.list) if (b !== skip && inside(b, x, z, y)) return b; }
  return null;
}

// ---------- drawing helpers ----------
// pos, col, wall: solid triangles. ep, ec: glowing lines. bp: blinking beacon lines. ads: advertising panels.
const makeOut = () => ({ pos: [], col: [], wall: [], ep: [], ec: [], bp: [], ads: [], marks: [], doors: 0 });
function tri(o, a, b, c, k) { o.pos.push(...a, ...b, ...c); o.col.push(...k, ...k, ...k); o.wall.push(0, -1, 0, 0, -1, 0, 0, -1, 0); }
function quad(o, a, b, c, d, k) { tri(o, a, b, c, k); tri(o, a, c, d, k); }
function line(o, a, b, k, f, g) { if (g === undefined) g = f; o.ep.push(...a, ...b); o.ec.push(k[0] * f, k[1] * f, k[2] * f, k[0] * g, k[1] * g, k[2] * g); }
const up = (p, y) => [p[0], y, p[1]];
function ngon(x, z, r, n, a) { return Array.from({ length: n }, (_, i) => [x + Math.cos(a + i / n * 2 * Math.PI) * r, z + Math.sin(a + i / n * 2 * Math.PI) * r]); }
function loop(o, ring, y, k, f) { for (let i = 0; i < ring.length; i++) line(o, up(ring[i], y), up(ring[(i + 1) % ring.length], y), k, f); }
function prism(o, r0, y0, r1, y1, k, f) { // convex, may narrow toward the top
  for (let i = 0; i < r0.length; i++) { const j = (i + 1) % r0.length; quad(o, up(r0[i], y0), up(r0[j], y0), up(r1[j], y1), up(r1[i], y1), SLOPE); line(o, up(r0[i], y0), up(r1[i], y1), k, f * 0.3, f); if (i > 1) tri(o, up(r1[0], y1), up(r1[i - 1], y1), up(r1[i], y1), ROOF); }
  loop(o, r1, y1, k, f); loop(o, r0, y0 + 0.05, k, f * 0.4);
}
function dome(o, x, z, r, y, k, f, squash) {
  const n = 10, m = 3, ring = j => ngon(x, z, r * Math.cos(j / m * Math.PI / 2), n, 0).map(p => up(p, y + r * squash * Math.sin(j / m * Math.PI / 2)));
  for (let j = 0; j < m; j++) { const a = ring(j), b = ring(j + 1); for (let i = 0; i < n; i++) { const q = (i + 1) % n; quad(o, a[i], a[q], b[q], b[i], SLOPE); line(o, a[i], a[q], k, f * (j ? 0.5 : 1)); line(o, a[i], b[i], k, f * 0.5); } }
}
function gem(o, x, z, y, r, h, k, f, beacon) { const p = ngon(x, z, r, 4, 0.4), t = [x, y + h, z], b = [x, y - h, z];
  for (let i = 0; i < 4; i++) { const a = up(p[i], y), c = up(p[(i + 1) % 4], y);
    if (beacon) o.bp.push(...a, ...c, ...a, ...t, ...a, ...b); else { tri(o, a, c, t, SLOPE); tri(o, a, c, b, SLOPE); line(o, a, c, k, f); line(o, a, t, k, f); line(o, a, b, k, f); } } }
function mast(o, x, z, y, h, k) { line(o, [x, y, z], [x, y + h, z], k, 0.4, 1); for (const t of [0.45, 0.7]) line(o, [x - h * 0.06, y + h * t, z], [x + h * 0.06, y + h * t, z], k, 0.7); gem(o, x, z, y + h + 0.5, 0.45, 0.6, null, 1, true); }

// ---------- shapes ----------
function corners(p) { return p.filter((q, i) => { const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length], u = [q[0] - a[0], q[1] - a[1]], v = [b[0] - q[0], b[1] - q[1]]; return Math.abs(u[0] * v[1] - u[1] * v[0]) > 0.14 * Math.hypot(...u) * Math.hypot(...v); }); }
// The roomiest point of a footprint, with the radius that is free around it
function pole(b) {
  const d = (x, z) => { let m = 1e18; for (const p of b.rings) for (let i = 0; i < p.length; i++) { const a = p[i], q = p[(i + 1) % p.length], dx = q[0] - a[0], dz = q[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); m = Math.min(m, (a[0] + dx * t - x) ** 2 + (a[1] + dz * t - z) ** 2); } return Math.sqrt(m); };
  let best = { x: b.rings[0][0][0], z: b.rings[0][0][1], r: 0 };
  for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) { const x = b.x0 + (b.x1 - b.x0) * i / 8, z = b.z0 + (b.z1 - b.z0) * j / 8;
    if (!L.inRing(b.rings[0], x, z) || b.rings.slice(1).some(h => L.inRing(h, x, z))) continue; const r = d(x, z); if (r > best.r + 1e-6) best = { x, z, r }; }
  return best;
}
function longAngle(p) { let m = 0, a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length], l = len(p[i], q); if (l > m + 1e-6) { m = l; a = Math.atan2(q[1] - p[i][1], q[0] - p[i][0]); } } return a; }
// A wall gets a whole number of windows, evenly spread
function windowCells(b, w) { return b.kind === 'tower' ? Math.max(1, Math.round(w / 4)) : w < 2.4 ? 0 : Math.max(1, Math.round(w / 4)); }

// ---------- walls and roofs, drawn at any distance ----------
function shell(T, b, o, triangulate) {
  const tower = b.kind === 'tower', tint = tower ? Math.floor(rnd(b, 21) * 3) : 0, k = ACCENT[tint], hi = TOWER_TOP[tint], style = tower ? 1 + Math.floor(rnd(b, 22) * 3) : 0, y0 = b.y0, h = b.top;
  b.rings.forEach((p, ri) => { for (let i = 0; i < p.length; i++) {
    if (b.cuts[ri][i]) continue;
    const a = p[i], q = p[(i + 1) % p.length], n = windowCells(b, len(a, q)), u0 = n ? 0 : -1, u1 = n || -1, F = b.floors;
    o.pos.push(a[0], y0, a[1], q[0], y0, q[1], q[0], h, q[1], a[0], y0, a[1], q[0], h, q[1], a[0], h, a[1]);
    o.col.push(...BOT, ...BOT, ...hi, ...BOT, ...hi, ...hi); o.wall.push(u0, 0, style, u1, 0, style, u1, F, style, u0, 0, style, u1, F, style, u0, F, style);
    line(o, up(a, h), up(q, h), k, 1); line(o, up(a, y0 + 0.1), up(q, y0 + 0.1), k, 0.25); line(o, up(a, y0), up(a, h), k, 0.1, 0.7);
  } });
  const P = pole(b), covered = !!at(T, P.x, P.z, h + 0.5, b);
  if (b.kind === 'house' && !covered && !b.isCut && b.rings.length === 1 && pitched(o, b, P)) return;
  const pts = b.rings.flat(); for (const t of triangulate(b.rings)) tri(o, up(pts[t[0]], h), up(pts[t[1]], h), up(pts[t[2]], h), ROOF);
  if (covered) return;
  if (b.kind === 'house') { if (P.r > 1.5) dome(o, P.x, P.z, P.r * 0.85, h, k, 0.7, 0.55); return; }
  b.rings.forEach((p, ri) => { for (let i = 0; i < p.length; i++) { if (b.cuts[ri][i]) continue; const a = p[i], q = p[(i + 1) % p.length]; quad(o, up(a, h), up(q, h), up(q, h + 0.7), up(a, h + 0.7), SLOPE); line(o, up(a, h + 0.7), up(q, h + 0.7), k, 0.8); } });
  if (tower) crown(o, b, P, k);
}
function pitched(o, b, P) {
  const h = b.top, k = CYAN, t = rnd(b, 11); let p = corners(b.rings[0]);
  const u = (i, j) => { const l = len(p[i], p[j]) || 1; return [(p[j][0] - p[i][0]) / l, (p[j][1] - p[i][1]) / l]; };
  if (p.length === 4 && Math.abs(u(0, 1)[0] * u(2, 3)[0] + u(0, 1)[1] * u(2, 3)[1]) > 0.95 && Math.abs(u(1, 2)[0] * u(3, 0)[0] + u(1, 2)[1] * u(3, 0)[1]) > 0.95) {
    if (len(p[0], p[1]) < len(p[1], p[2])) p = [p[1], p[2], p[3], p[0]];
    const short = len(p[1], p[2]), long = len(p[0], p[1]), rise = clamp(short * 0.32, 0.8, 3.2), lo = p.map(q => up(q, h)), ri = p.map(q => up(q, h + rise));
    if (t > 0.85 && short > 4) return false; // flat with a dome
    let m1 = lerp(p[1], p[2], 0.5), m2 = lerp(p[3], p[0], 0.5);
    if (t < 0.5 && b.area > 20) { // ridge roof, with or without sloped ends
      const s = t < 0.28 ? 0 : clamp(short / long * 0.45, 0.1, 0.45); [m1, m2] = [lerp(m1, m2, s), lerp(m2, m1, s)]; const A = up(m1, h + rise), B = up(m2, h + rise);
      quad(o, lo[0], lo[1], A, B, SLOPE); quad(o, lo[2], lo[3], B, A, SLOPE); tri(o, lo[1], lo[2], A, SLOPE); tri(o, lo[3], lo[0], B, SLOPE);
      line(o, A, B, k, 1); for (const [q, e] of [[lo[1], A], [lo[2], A], [lo[3], B], [lo[0], B]]) line(o, q, e, k, 0.8);
      for (const s2 of [0.25, 0.5, 0.75]) line(o, lerp(lo[0], lo[1], s2), lerp(B, A, s2), k, 0.25);
    } else if (t < 0.7 || b.area <= 20) { // single slope
      quad(o, lo[0], lo[1], ri[2], ri[3], SLOPE); quad(o, lo[2], lo[3], ri[3], ri[2], SLOPE); tri(o, lo[1], lo[2], ri[2], SLOPE); tri(o, lo[3], lo[0], ri[3], SLOPE);
      line(o, ri[2], ri[3], k, 1); line(o, lo[1], ri[2], k, 0.8); line(o, lo[0], ri[3], k, 0.8); line(o, lo[2], ri[2], k, 0.6); line(o, lo[3], ri[3], k, 0.6);
      for (const s2 of [0.33, 0.66]) line(o, lerp(lo[0], lo[1], s2), lerp(ri[3], ri[2], s2), k, 0.25);
    } else { // wings tilted up, valley in the middle
      const A = up(m1, h), B = up(m2, h); quad(o, ri[0], ri[1], A, B, SLOPE); quad(o, ri[2], ri[3], B, A, SLOPE); quad(o, lo[0], lo[1], ri[1], ri[0], SLOPE); quad(o, lo[2], lo[3], ri[3], ri[2], SLOPE);
      for (const [i, e] of [[0, B], [1, A], [2, A], [3, B]]) { tri(o, lo[i], ri[i], e, SLOPE); line(o, ri[i], e, k, 0.8); line(o, lo[i], ri[i], k, 0.6); }
      line(o, ri[0], ri[1], k, 1); line(o, ri[2], ri[3], k, 1); line(o, A, B, k, 0.5);
    }
    return true;
  }
  // odd footprint: one peak, if the peak can see every corner
  if (P.r < 1 || p.length > 14 || p.some((q, i) => { const e = p[(i + 1) % p.length]; return (e[0] - q[0]) * (P.z - q[1]) - (e[1] - q[1]) * (P.x - q[0]) <= 0.01; })) return false;
  const apex = [P.x, h + clamp(P.r * 0.55, 0.8, 3), P.z]; p.forEach((q, i) => { tri(o, up(q, h), up(p[(i + 1) % p.length], h), apex, SLOPE); line(o, up(q, h), apex, k, 0.7); });
  return true;
}
// Over ten stories: nothing up there needs to make sense to a builder of today
function crown(o, b, P, k) {
  const { x, z, r } = P, y = b.top, S = clamp(b.stories * 0.7, 9, 42), a = longAngle(b.rings[0]) + Math.PI / 4, t = rnd(b, 31);
  if (b.floors > 7 && !b.isCut) { // light collars standing clear of the walls
    const p = corners(b.rings[0]), off = p.map((q, i) => { const e = p[(i + p.length - 1) % p.length], g = p[(i + 1) % p.length], l1 = len(e, q) || 1, l2 = len(q, g) || 1, n1 = [(q[1] - e[1]) / l1, -(q[0] - e[0]) / l1], n2 = [(g[1] - q[1]) / l2, -(g[0] - q[0]) / l2], c = Math.max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]); return [q[0] + (n1[0] + n2[0]) / c * 1.2, q[1] + (n1[1] + n2[1]) / c * 1.2]; });
    const step = 5 + Math.floor(rnd(b, 32) * 5); for (let f = step; f < b.floors - 1; f += step) { loop(o, off, b.y0 + f * FLOOR, k, 0.75); loop(o, off, b.y0 + f * FLOOR + 0.5, k, 0.35); p.forEach((q, i) => line(o, up(q, b.y0 + f * FLOOR), up(off[i], b.y0 + f * FLOOR), k, 0.4)); }
  }
  if (r < 3) return mast(o, x, z, y, S * 0.5, k);
  if (t < 0.24) { let yy = y; [0.9, 0.62, 0.36].forEach((s, i) => { const g = ngon(x, z, r * s, 4, a + i * 0.35), hh = S * [0.22, 0.28, 0.2][i]; prism(o, g, yy, g, yy + hh, k, 0.9); yy += hh; }); mast(o, x, z, yy, S * 0.35, k); }
  else if (t < 0.46) { const g = ngon(x, z, r * 0.6, 6, a), n = ngon(x, z, 0.25, 6, a + 0.9); prism(o, g, y, n, y + S, k, 0.9); for (const s of [0.35, 0.55, 0.72]) loop(o, ngon(x, z, r * 0.6 * (1.5 - s), 16, 0), y + S * s, k, 0.8); gem(o, x, z, y + S + 1, 0.6, 1, null, 1, true); }
  else if (t < 0.68) { // rings that hang in the air with nothing holding them
    [[0.95, 0.18], [0.75, 0.38], [0.52, 0.6], [0.28, 0.85]].forEach(([s, e]) => { const g = ngon(x, z, r * s, 20, 0); for (let i = 0; i < 20; i++) quad(o, up(g[i], y + S * e), up(g[(i + 1) % 20], y + S * e), up(g[(i + 1) % 20], y + S * e + 0.8), up(g[i], y + S * e + 0.8), SLOPE); loop(o, g, y + S * e, k, 0.9); loop(o, g, y + S * e + 0.8, k, 0.9); });
    line(o, [x, y, z], [x, y + S, z], k, 0.8, 0.1); gem(o, x, z, y + S + 1, 0.6, 1, null, 1, true); }
  else if (t < 0.84) { for (const s of [-1, 1]) { const c = Math.cos(a - Math.PI / 4), d = Math.sin(a - Math.PI / 4), w = r * 0.62, e = r * 0.18, m = [x - d * s * r * 0.42, z + c * s * r * 0.42], g = [[-w, -e], [w, -e], [w, e], [-w, e]].map(([i, j]) => [m[0] + c * i - d * j, m[1] + d * i + c * j]), hs = g.map((_, i) => y + S * ((i === 1 || i === 2) === (s > 0) ? 1 : 0.35)); // two slanted blades
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(o, up(g[i], y), up(g[j], y), up(g[j], hs[j]), up(g[i], hs[i]), SLOPE); line(o, up(g[i], hs[i]), up(g[j], hs[j]), k, 1); line(o, up(g[i], y), up(g[i], hs[i]), k, 0.3, 0.9); } quad(o, ...g.map((q, i) => up(q, hs[i])), ROOF); } }
  else { gem(o, x, z, y + S * 0.6, r * 0.6, S * 0.4, k, 1); loop(o, ngon(x, z, r * 0.85, 24, 0), y + S * 0.6, k, 0.6); gem(o, x, z, y + S + 1.2, 0.6, 1, null, 1, true); }
}

// ---------- doors, rooftop equipment and advertising, drawn only near the player ----------
function adPanel(o, slot, c, n, w, h, both) { // c centre, n direction it faces
  const R = [n[1], -n[0]], p = (i, j) => [c[0] + R[0] * w * i, c[1] + h * j, c[2] + R[1] * w * i];
  const q = [p(-0.5, 0.5), p(0.5, 0.5), p(0.5, -0.5), p(-0.5, -0.5)]; o.ads.push({ slot, quad: q, tall: h > w });
  if (both) o.ads.push({ slot, quad: [q[1], q[0], q[3], q[2]], tall: h > w });
  for (let i = 0; i < 4; i++) line(o, q[i], q[(i + 1) % 4], MINT, 0.9);
}
function wallsOf(T, b, reach, y) { // outside walls with their outward direction, blocked when another building stands against them
  const p = b.rings[0], out = [];
  for (let i = 0; i < p.length; i++) { if (b.cuts[0][i]) continue; const a = p[i], q = p[(i + 1) % p.length], w = len(a, q); if (w < 1.6) continue;
    const u = [(q[0] - a[0]) / w, (q[1] - a[1]) / w], n = [u[1], -u[0]], m = lerp(a, q, 0.5); out.push({ a, w, u, n, m, free: !at(T, m[0] + n[0] * reach, m[1] + n[1] * reach, y, b) }); }
  return out;
}
function doorOf(T, b, segs) {
  if (b.y0 > 0) return null;
  let best = null, bs = 1e18;
  for (const W of wallsOf(T, b, 1.2, 1)) {
    const x = W.m[0] + W.n[0] * 2, z = W.m[1] + W.n[1] * 2; let d = W.free ? 0 : 1e9, m = 1000;
    for (const s of segs) { const dx = s[2] - s[0], dz = s[3] - s[1], t = clamp(((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz), 0, 1); m = Math.min(m, Math.hypot(s[0] + dx * t - x, s[1] + dz * t - z) + s[4]); }
    d += m - Math.min(W.w, 8) * 0.4; // a little preference for a wider wall
    if (d < bs) { bs = d; best = W; }
  }
  if (!best) return null;
  const n = windowCells(b, best.w), big = b.kind === 'tower' ? 2 : b.area > 600 || b.stories > 4 ? 1 : 0;
  return { ...best, s: n ? (Math.floor(rnd(b, 41) * n) + 0.5) / n * best.w : best.w / 2, dw: Math.min(best.w - 0.4, [1.1, 2.6, 4][big]), dh: [2.3, 2.5, 2.8][big], pane: n ? best.w / n * 0.5 : 0, big };
}
function detail(T, c, o) {
  const pad = 70, segs = T.segs.filter(s => Math.max(s[0], s[2]) > c.x0 - pad && Math.min(s[0], s[2]) < c.x1 + pad && Math.max(s[1], s[3]) > c.z0 - pad && Math.min(s[1], s[3]) < c.z1 + pad);
  for (const b of c.list) {
    const D = doorOf(T, b, segs), h = b.top;
    if (D) {
      const at3 = (s, y, off) => [D.a[0] + D.u[0] * (D.s + s) + D.n[0] * off, y, D.a[1] + D.u[1] * (D.s + s) + D.n[1] * off], pw = Math.min(Math.min(D.s, D.w - D.s) * 2 - 0.05, Math.max(D.dw + 0.3, D.pane)) / 2, w = Math.min(D.dw / 2, pw), H = D.dh;
      quad(o, at3(-pw, 0, 0.05), at3(pw, 0, 0.05), at3(pw, 2.95, 0.05), at3(-pw, 2.95, 0.05), PANEL); // covers the window behind it
      const f = [[-w, 0], [-w, H * 0.8], [-w * 0.6, H], [w * 0.6, H], [w, H * 0.8], [w, 0]].map(([s, y]) => at3(s, y, 0.1));
      for (let i = 1; i < 5; i++) tri(o, f[0], f[i], f[i + 1], DOOR); for (let i = 0; i < 5; i++) line(o, f[i], f[i + 1], AMBER, 1);
      if (D.big) line(o, at3(0, 0, 0.12), at3(0, H, 0.12), AMBER, 0.8); else line(o, at3(w * 0.55, 0.9, 0.12), at3(w * 0.55, 1.3, 0.12), AMBER, 1);
      for (const s of [-1, 1]) line(o, at3(w * s, 0.1, 0.1), at3(w * s * 1.5, 0.1, 1.8), AMBER, 0.6, 0); // light spilling out
      if (D.big === 2) for (const e of [0.5, 1]) line(o, at3(-w - e, 0.1, 0.1), at3(-w - e, 2.9, 0.1), AMBER, 0.6, 0.1), line(o, at3(w + e, 0.1, 0.1), at3(w + e, 2.9, 0.1), AMBER, 0.6, 0.1);
      o.doors++; o.marks.push({ kind: 'door', c: at3(0, 1.4, 0.15), n: D.n, a: [D.u[0] * (w + 0.3), 0, D.u[1] * (w + 0.3)], b: [0, 1.4, 0] });
      if (b.floors > 1 && D.w > 5) { const r = Math.min(D.w / 2 - 0.3, 3.5); o.marks.push({ kind: 'front', c: [D.m[0] + D.n[0] * 0.15, FLOOR * 1.5, D.m[1] + D.n[1] * 0.15], n: D.n, a: [D.u[0] * r, 0, D.u[1] * r], b: [0, 1.5, 0] }); }
    }
    const P = b.kind === 'mid' || c.city ? pole(b) : null, open = P && !at(T, P.x, P.z, h + 0.5, b);
    if (b.kind === 'mid' && open && P.r > 1.8) {
      const t = rnd(b, 51), a = longAngle(b.rings[0]), r = P.r * 0.85, cs = Math.cos(a), sn = Math.sin(a), loc = (i, j) => [P.x + cs * i - sn * j, P.z + sn * i + cs * j];
      if (t < 0.28) { const g = [loc(-r * 0.6, -r * 0.4), loc(0, -r * 0.4), loc(0, r * 0.4), loc(-r * 0.6, r * 0.4)]; prism(o, g, h, g, h + 2.2, CYAN, 0.7); const q = ngon(...loc(r * 0.5, 0), Math.min(r * 0.3, 2), 8, 0); prism(o, q, h, q, h + 1.4, CYAN, 0.6); }
      else if (t < 0.55) for (let i = -2; i <= 2; i++) { const A = loc(-r * 0.6, i * r * 0.28), B = loc(r * 0.6, i * r * 0.28), C = loc(r * 0.6, i * r * 0.28 + r * 0.16), E = loc(-r * 0.6, i * r * 0.28 + r * 0.16), hh = clamp(r * 0.2, 0.6, 1.8); quad(o, up(A, h + 0.2), up(B, h + 0.2), up(C, h + hh), up(E, h + hh), SLOPE); line(o, up(A, h + 0.2), up(B, h + 0.2), MINT, 0.5); line(o, up(E, h + hh), up(C, h + hh), MINT, 0.9); line(o, up(A, h + 0.2), up(E, h + hh), MINT, 0.6); line(o, up(B, h + 0.2), up(C, h + hh), MINT, 0.6); }
      else if (t < 0.75) { const R = Math.min(r, 9), g = ngon(P.x, P.z, R, 8, a); prism(o, g, h + 0.4, g, h + 1, CYAN, 0.8); loop(o, ngon(P.x, P.z, R * 0.65, 20, 0), h + 1.05, AMBER, 0.8); for (let i = 0; i < 4; i++) { const v = a + i * Math.PI / 2; line(o, [P.x + Math.cos(v) * R * 0.3, h + 1.05, P.z + Math.sin(v) * R * 0.3], [P.x + Math.cos(v) * R * 0.65, h + 1.05, P.z + Math.sin(v) * R * 0.65], AMBER, 0.7); } }
      else if (t < 0.9) dome(o, P.x, P.z, Math.min(r, 8), h, MINT, 0.6, 0.6);
      else mast(o, P.x, P.z, h, clamp(h * 0.4, 4, 10), CYAN);
    }
    // advertising on buildings, only in dense places
    if (!c.city || b.stories < 3 || rnd(b, 61) > 0.4) continue;
    const t = rnd(b, 62), tall = b.floors >= 7, W = wallsOf(T, b, 2.5, Math.max(b.y0, h - 4)).filter(w => w.free && w.w > 7).sort((p, q) => q.w - p.w)[0]; if (!W) continue;
    const id = k => ({ id: `${k}-${b.k[0]}-${b.k[1]}-${b.k[2]}-${Math.round(b.y0 / FLOOR)}-${b.stories}`, kind: k });
    if (t < 0.5) { const hh = tall ? clamp((h - b.y0) * 0.45, 8, Math.min(26, W.w * 1.5)) : clamp((h - b.y0) * 0.4, 3, W.w * 0.4), y = Math.max(b.y0 + 4 + hh / 2, h - 1 - hh / 2 - rnd(b, 63) * Math.max(0, h - b.y0 - hh - 6)); adPanel(o, id('wall'), [W.m[0] + W.n[0] * 0.3, y, W.m[1] + W.n[1] * 0.3], W.n, tall ? hh / 2 : hh * 2, hh, false); }
    else if (t < 0.78) { const hh = Math.min(clamp((h - b.y0) * 0.5, 5, 16), h - 11.5), s = hh / 2, off = s / 2 + 0.5, x = W.m[0] + W.n[0] * off, z = W.m[1] + W.n[1] * off, y = h - 1 - hh / 2; // fin sticking out over the street
      if (!at(T, x + W.n[0] * s / 2, z + W.n[1] * s / 2, y, b) && hh > 4) adPanel(o, id('fin'), [x, y, z], W.u, s, hh, true); }
    else if (open) { const w = Math.min(W.w * 0.8, 16), x = W.m[0] - W.n[0] * 0.6, z = W.m[1] - W.n[1] * 0.6; adPanel(o, id('roof'), [x, h + 1.4 + w / 4, z], W.n, w, w / 2, true); for (const s of [-0.35, 0.35]) line(o, [x + W.u[0] * w * s, h, z + W.u[1] * w * s], [x + W.u[0] * w * s, h + 1.4, z + W.u[1] * w * s], MINT, 0.6); }
  }
  for (const s of c.slots) {
    if (s.kind === 'float') adPanel(o, s, [s.m[0], s.y, s.m[1]], s.dir, 8, 4, true);
    else { const f = s.dir, R = [-f[1], f[0]], p = (i, j) => [s.m[0] + R[0] * 6 * i + f[0] * 12 * j, 0.2, s.m[1] + R[1] * 6 * i + f[1] * 12 * j], q = [p(-0.5, 0.5), p(0.5, 0.5), p(0.5, -0.5), p(-0.5, -0.5)]; o.ads.push({ slot: s, quad: q, tall: true }); for (let i = 0; i < 4; i++) line(o, q[i], q[(i + 1) % 4], MINT, 0.6); }
  }
}
// The doors, fronts and adverts of a square, as things that can be looked at
function marks(T, c) {
  if (c.marks) return c.marks;
  const o = makeOut(); detail(T, c, o); return (c.marks = marksOf(o));
}
function marksOf(o) {
  for (const { quad: q, slot } of o.ads) { if (slot.kind === 'ground') continue; // the panel's own size, at most 5 m of it
    const ctr = [0, 1, 2].map(i => (q[0][i] + q[2][i]) / 2), a = [0, 1, 2].map(i => (q[1][i] - q[0][i]) / 2), b = [0, 1, 2].map(i => (q[0][i] - q[3][i]) / 2), la = Math.hypot(...a), lb = Math.hypot(...b), n = [-a[2] / la, a[0] / la];
    o.marks.push({ kind: 'advert', c: [ctr[0] + n[0] * 0.1, ctr[1], ctr[2] + n[1] * 0.1], n, a: a.map(v => v * Math.min(1, 2.5 / la)), b: b.map(v => v * Math.min(1, 2.5 / lb)) }); }
  return o.marks;
}
return { FLOOR, CHUNKS, readTile, inside, at, makeOut, shell, detail, marks, marksOf, doorOf, windowCells, pole, roadClass };
});
