// node --test "tests/*.test.js"   (needs internet once, for real tiles)
const test = require('node:test'), assert = require('node:assert');
const L = require('../live-core.js'), S = require('../live-style.js'), R = require('../live-traffic.js'), D = require('../live-patrol.js');
const P = { dewitt: [42.84275, -84.56913], chicago: [41.88265, -87.62786], tokyo: [35.65945, 139.7005] };
const load = async () => { const tj = await (await fetch('https://tiles.openfreemap.org/planet')).json(), out = {};
  await Promise.all(Object.keys(P).map(async k => { const fr = L.makeFrame(...P[k]), [x, y] = fr.tileAt(0, 0).map(Math.floor), r = await fetch(tj.tiles[0].replace('{z}', 14).replace('{x}', x).replace('{y}', y)), T = S.readTile(L.decodeTile(new Uint8Array(await r.arrayBuffer()), ['building', 'transportation']), x, y), o = fr.tileOrigin(x, y); T.me = [-o[0] * T.own / fr.tileM, -o[1] * T.own / fr.tileM]; out[k] = T; })); return out; };
const done = T => { while (!R.ready(T, 1000)); return T; }, tiles = load().then(all => { Object.values(all).forEach(done); return all; });
const at = (T, h) => 1797700000 + (h - R.hourAt(T, 1797700000)) * 3600, all = (T, now) => T.traffic.flatMap(r => R.state(T, r, now));

test('flies above the drones, round buildings and hanging adverts, and never jumps', async () => {
  for (const [k, T] of Object.entries(await tiles)) { const t0 = at(T, 17); let n = 0, hit = 0, ad = 0, lo = 99, hi = 0, fast = 0, sink = 0, before = new Map();
    for (let t = 0; t < 400; t += 0.5) { const now = new Map(); for (const c of all(T, t0 + t)) { n++; lo = Math.min(lo, c.y); hi = Math.max(hi, c.y); now.set(c.id, c);
      if ([[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]].some(([i, j]) => S.at(T, c.x + i, c.z + j, c.y))) hit++;
      if (T.panels.some(p => { const u = Math.max(-1, Math.min(1, ((c.x - p.x) * p.half[0] + (c.z - p.z) * p.half[1]) / (p.half[0] ** 2 + p.half[1] ** 2))); return Math.hypot(c.x - p.x - p.half[0] * u, c.z - p.z - p.half[1] * u) < 1.1; })) ad++;
      const b = before.get(c.id); if (b) { fast = Math.max(fast, Math.hypot(c.x - b.x, c.z - b.z) / 0.5); sink = Math.max(sink, Math.abs(c.y - b.y) / 0.5); } } before = now; }
    console.log(k, 'moments', n, 'in a building', hit, 'in an advert', ad, 'height', lo.toFixed(1), 'to', hi.toFixed(1), 'top speed', fast.toFixed(1), 'fastest climb', sink.toFixed(1));
    assert.ok(n > 1000); assert.equal(hit, 0); assert.equal(ad, 0); assert.ok(lo - R.TALL > 8.5 + 1.2, 'clear of the drones'); assert.ok(hi < R.HIGH + 0.01); assert.ok(fast < R.SPEED + 0.1); }
});
test('never two in the same place', async () => {
  for (const [k, T] of Object.entries(await tiles)) { let close = 0, worst = 99, n = 0; for (const h of [8, 17]) for (let t = 0; t < 900; t += 0.4) { const grid = new Map(); for (const c of all(T, at(T, h) + t)) { n++; const a = Math.floor(c.x / 4), b = Math.floor(c.z / 4);
      for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) for (const q of grid.get(i * 4096 + j) || []) { if (Math.abs(q.y - c.y) >= 2 * R.TALL) continue; const d = Math.hypot(q.x - c.x, q.z - c.z); worst = Math.min(worst, d); if (d < 2) close++; }
      const g = a * 4096 + b; if (!grid.has(g)) grid.set(g, []); grid.get(g).push(c); } }
    console.log(k, 'moments', n, 'touching', close, 'closest pass at the same height', worst === 99 ? 'over 4 m' : worst.toFixed(1) + ' m'); assert.equal(close, 0); }
});
test('busy in a city, a few in a small town, quieter at night', async () => {
  for (const [k, T] of Object.entries(await tiles)) { const near = h => { let s = 0; for (let t = 0; t < 600; t += 20) s += all(T, at(T, h) + t).filter(c => Math.hypot(c.x - T.me[0], c.z - T.me[1]) < 300).length; return s / 30; }, day = near(17), night = near(3); console.log(k, 'within 300 m at 17:00', day.toFixed(1), 'at 3:00', night.toFixed(1)); if (k === 'dewitt') assert.ok(day >= 3 && day <= 12); else assert.ok(day >= 20 && day <= 55); assert.ok(night < day * 0.5); }
});
test('two phones loading the map separately agree', async () => {
  const a = (await tiles).chicago, b = done((await load()).chicago); for (const h of [3, 12, 17]) assert.deepEqual(all(a, at(a, h)), all(b, at(a, h)));
});
test('the loops are worked out in small slices', async () => {
  for (const [k, T] of Object.entries(await load())) { let n = 0, worst = 0, sum = 0, ok = false; while (!ok) { const t = performance.now(); ok = R.ready(T, 4); const ms = performance.now() - t; worst = Math.max(worst, ms); sum += ms; n++; } console.log(k, Math.round(sum), 'ms in', n, 'slices, worst', worst.toFixed(1), 'ms'); assert.ok(worst < 60); }
});
test('the drones still fly their own loops', async () => { const T = (await tiles).chicago; let n = 0; T.chunks.forEach((c, i) => { if (D.route(T, i, 0)) n++; }); assert.ok(n > 10); });
