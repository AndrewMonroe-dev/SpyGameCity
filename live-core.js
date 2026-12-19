// SpyGame live view, the parts with no graphics: map tile decoding, map math,
// compass and motion fusion, GPS smoothing. Runs in the browser and in Node (for tests).
(function (root, make) { const m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else root.LiveCore = m; })(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const RAD = Math.PI / 180, EARTH = 40075016.686, Z = 14, N = 1 << Z;

// ---------- vector tile decoder (Mapbox Vector Tile 2.1, only what we need) ----------
const utf8 = new TextDecoder();
function reader(buf) {
  let p = 0;
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const r = {
    get pos() { return p; }, set pos(v) { p = v; }, len: buf.length,
    varint() { let v = 0, m = 1, b; do { b = buf[p++]; v += (b & 127) * m; m *= 128; } while (b > 127); return v; },
    skip(w) { if (w === 0) r.varint(); else if (w === 1) p += 8; else if (w === 2) { const n = r.varint(); p += n; } else if (w === 5) p += 4; else throw new Error('bad wire type ' + w); },
    str(n) { const s = utf8.decode(buf.subarray(p, p + n)); p += n; return s; },
    f32() { const v = dv.getFloat32(p, true); p += 4; return v; },
    f64() { const v = dv.getFloat64(p, true); p += 8; return v; }
  };
  return r;
}
function readValue(r, end) {
  let v = null;
  while (r.pos < end) {
    const t = r.varint(), f = t >> 3;
    if (f === 1) v = r.str(r.varint());
    else if (f === 2) v = r.f32();
    else if (f === 3) v = r.f64();
    else if (f === 4 || f === 5) v = r.varint();
    else if (f === 6) { const n = r.varint(); v = n % 2 ? -(n + 1) / 2 : n / 2; }
    else if (f === 7) v = !!r.varint();
    else r.skip(t & 7);
  }
  return v;
}
function readGeom(r, end) {
  const parts = []; let cur = null, x = 0, y = 0;
  const zz = () => { const n = r.varint(); return n % 2 ? -(n + 1) / 2 : n / 2; };
  while (r.pos < end) {
    const c = r.varint(), id = c & 7, n = c >> 3;
    if (id === 1) for (let i = 0; i < n; i++) { x += zz(); y += zz(); cur = [[x, y]]; parts.push(cur); }
    else if (id === 2) for (let i = 0; i < n; i++) { x += zz(); y += zz(); cur.push([x, y]); }
    // id 7 closes a ring, rings are treated as closed everywhere
  }
  return parts;
}
// wanted: list of layer names. Returns { layer: { extent, features: [{ type, props, geom }] } }
function decodeTile(buf, wanted) {
  const r = reader(buf), out = {};
  while (r.pos < r.len) {
    const t = r.varint();
    if (t >> 3 !== 3) { r.skip(t & 7); continue; }
    const n = r.varint(), end = r.pos + n, start = r.pos;
    let name = '', extent = 4096; const feats = [], keys = [], vals = [];
    while (r.pos < end) {
      const u = r.varint(), f = u >> 3;
      if (f === 1) { name = r.str(r.varint()); if (wanted && !wanted.includes(name)) break; }
      else if (f === 2) { const l = r.varint(); feats.push([r.pos, r.pos + l]); r.pos += l; }
      else if (f === 3) keys.push(r.str(r.varint()));
      else if (f === 4) { const l = r.varint(); vals.push(readValue(r, r.pos + l)); }
      else if (f === 5) extent = r.varint();
      else r.skip(u & 7);
    }
    if (!wanted || wanted.includes(name)) {
      out[name] = { extent, features: feats.map(([a, b]) => {
        r.pos = a; const props = {}; let type = 0, geom = [];
        while (r.pos < b) {
          const u = r.varint(), f = u >> 3;
          if (f === 2) { const e = r.varint() + r.pos; while (r.pos < e) { const k = r.varint(), v = r.varint(); props[keys[k]] = vals[v]; } }
          else if (f === 3) type = r.varint();
          else if (f === 4) { const e = r.varint() + r.pos; geom = readGeom(r, e); }
          else r.skip(u & 7);
        }
        return { type, props, geom };
      }) };
    }
    r.pos = start + n;
  }
  return out;
}

// ---------- map math ----------
// World is metres from an origin: x east, z south (north is -z), y up.
const mx = lon => (lon + 180) / 360 * N;
const my = lat => (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * N;
function makeFrame(lat, lon) {
  const ox = mx(lon), oy = my(lat), s = EARTH / N * Math.cos(lat * RAD); // metres per tile here
  return {
    lat, lon, tileM: s,
    toLocal: (la, lo) => [(mx(lo) - ox) * s, (my(la) - oy) * s],
    toGeo: (x, z) => [Math.atan(Math.sinh(Math.PI * (1 - 2 * (z / s + oy) / N))) / RAD, (x / s + ox) / N * 360 - 180],
    tileOrigin: (tx, ty) => [(tx - ox) * s, (ty - oy) * s],
    tileAt: (x, z) => [x / s + ox, z / s + oy]
  };
}
// Tiles touched by a circle of r metres round (x, z)
function tilesAround(fr, x, z, r) {
  const [a, b] = fr.tileAt(x - r, z - r), [c, d] = fr.tileAt(x + r, z + r), out = [];
  for (let ty = Math.max(0, Math.floor(b)); ty <= Math.min(N - 1, Math.floor(d)); ty++)
    for (let tx = Math.floor(a); tx <= Math.floor(c); tx++) out.push([tx, ty]);
  return out;
}
const CELL_M = 500;
// The 500 m safety cell. Same answer for every phone, depends only on the place.
function coarseCell(lat, lon) {
  const dLat = CELL_M / (EARTH / 360), row = Math.floor(lat / dLat);
  const dLon = dLat / Math.max(0.01, Math.cos((row + 0.5) * dLat * RAD)), col = Math.floor(lon / dLon);
  return { row, col, s: row * dLat, n: (row + 1) * dLat, w: col * dLon, e: (col + 1) * dLon };
}
function ringArea(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; }
function inRing(p, x, y) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
}
// MVT rings: positive area starts a new polygon, negative is a hole in the last one
function polygons(rings) {
  const out = [];
  for (const g of rings) { if (g.length < 3) continue; const a = ringArea(g); if (a > 0) out.push([g]); else if (a < 0 && out.length) out[out.length - 1].push(g); }
  return out;
}
function hash01(a, b, c) { let h = 2166136261; for (const v of [a, b, c]) { h ^= v | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; } h = Math.imul(h ^ (h >>> 16), 2246822507); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; }
// The tiles fill a missing height with exactly 5 m. Those get a made-up height
// that depends only on the place and the footprint, so every phone agrees.
function buildingHeight(rh, area, a, b, c) {
  if (rh && rh !== 5) return { h: rh, real: true };
  const k = hash01(a, b, c);
  return { h: area < 45 ? 2.8 + k * 1 : area < 350 ? 4.8 + k * 3.4 : 5.5 + k * 5, real: false };
}

// ---------- compass plus motion sensors ----------
// iPhone: alpha is smooth but starts at a random zero, webkitCompassHeading knows
// north but is jumpy. Learn the offset between them, then steer by alpha.
// The compass reading describes the top edge of the phone, which has no clear
// direction when the phone is upright, so it is only trusted below 75 degrees.
function makeHeading() {
  let s = 0, c = 0, n = 0;
  return {
    reset() { s = c = n = 0; },
    get ready() { return n >= 8; },
    // Returns alpha measured from true compass zero, or null while north is unknown
    feed(e, absolute) {
      if (absolute) { n = 99; return e.alpha; }
      const w = e.webkitCompassHeading;
      if (typeof w === 'number' && !isNaN(w) && !(e.webkitCompassAccuracy < 0) && Math.abs(e.beta) < 75) {
        const off = (360 - w - e.alpha) * RAD, k = n < 20 ? 1 / (n + 1) : 0.01;
        s += (Math.sin(off) - s) * k; c += (Math.cos(off) - c) * k; n++;
      }
      return n >= 8 ? e.alpha + Math.atan2(s, c) / RAD : null;
    }
  };
}

// ---------- GPS smoothing (one-number Kalman filter) ----------
function makeGps() {
  let x = 0, z = 0, v = -1, t = 0;
  return {
    reset() { v = -1; x = z = 0; },
    feed(nx, nz, acc, speed, now) {
      acc = Math.max(3, acc || 30);
      const jump = Math.hypot(nx - x, nz - z);
      if (v < 0 || jump > Math.max(60, acc * 3)) { x = nx; z = nz; v = acc * acc; t = now; return { x, z, jumped: true }; }
      const dt = Math.min(30, Math.max(0, (now - t) / 1000)), q = Math.max(1, speed || 0); t = now;
      v += dt * q * q; const k = v / (v + acc * acc);
      x += (nx - x) * k; z += (nz - z) * k; v *= 1 - k;
      return { x, z, jumped: false };
    }
  };
}
return { Z, N, decodeTile, makeFrame, tilesAround, coarseCell, ringArea, inRing, polygons, buildingHeight, hash01, makeHeading, makeGps };
});
