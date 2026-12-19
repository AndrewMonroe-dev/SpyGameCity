// node --test "tests/*.test.js"   (needs internet once, for real tiles)
const test = require('node:test'), assert = require('node:assert');
const L = require('../live-core.js'), S = require('../live-style.js'), R = require('../live-patrol.js');
const P = { dewitt: [42.8422, -84.5691], chicago: [41.88265, -87.62786], tokyo: [35.65945, 139.7005] };
const load = async () => { const tj = await (await fetch('https://tiles.openfreemap.org/planet')).json(), out = {};
  await Promise.all(Object.keys(P).map(async k => { const fr = L.makeFrame(...P[k]), [x, y] = fr.tileAt(0, 0).map(Math.floor), r = await fetch(tj.tiles[0].replace('{z}', 14).replace('{x}', x).replace('{y}', y)), T = S.readTile(L.decodeTile(new Uint8Array(await r.arrayBuffer()), ['building', 'transportation']), x, y), o = fr.tileOrigin(x, y); T.me = [-o[0] * T.own / fr.tileM, -o[1] * T.own / fr.tileM]; out[k] = T; })); return out; };
const tiles = load(), routes = T => T.chunks.flatMap((_, i) => Array.from({ length: R.PER }, (_, w) => R.route(T, i, w))).filter(Boolean), NOW = 1797700000;

test('no drones in a small town', async () => { assert.equal(routes((await tiles).dewitt).length, 0); });
test('drones stay on the street, out of buildings, at a calm speed', async () => {
  for (const k of ['chicago', 'tokyo']) { const T = (await tiles)[k], t0 = performance.now(), all = routes(T), ms = performance.now() - t0, roads = T.segs.filter(s => !s[4]); let hit = 0, n = 0, fast = 0, off = 0, lo = 99, hi = 0;
    for (const r of all) { let p = null; for (let t = 0; t < r.time + 1; t += 0.25) { const s = R.state(r, NOW + t); n++; if ([[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].some(([i, j]) => S.at(T, s.x + i, s.z + j, s.y))) hit++; if (p) fast = Math.max(fast, Math.hypot(s.x - p.x, s.z - p.z) / 0.25); p = s; lo = Math.min(lo, s.y); hi = Math.max(hi, s.y);
      if (n % 9 === 0) { let m = 1e9; for (const q of roads) { const dx = q[2] - q[0], dz = q[3] - q[1], u = Math.max(0, Math.min(1, ((s.x - q[0]) * dx + (s.z - q[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(q[0] + dx * u - s.x, q[1] + dz * u - s.z)); } off = Math.max(off, m); } } }
    const city = T.chunks.filter(c => c.city).length; console.log(k, 'city blocks', city, 'drones', all.length, 'built in', Math.round(ms), 'ms, moments', n, 'in a building', hit, 'top speed', fast.toFixed(2), 'furthest from street', off.toFixed(1), 'm, height', lo.toFixed(1), 'to', hi.toFixed(1), 'loop', Math.round(all.reduce((s, r) => s + r.time, 0) / all.length), 's');
    assert.ok(all.length > city * R.PER * 0.8); assert.equal(hit, 0); assert.ok(fast < R.SPEED + 0.05); assert.ok(off < 3); assert.ok(lo > 3.9 && hi < 8.5); }
});
test('usually a few within a couple of blocks, wherever you stand in a city', async () => {
  for (const k of ['chicago', 'tokyo']) { const T = (await tiles)[k], C = T.own / S.CHUNKS, all = routes(T), seen = []; let stray = 0;
    const inner = v => v > 200 && v < T.own - 200, spots = T.segs.filter(s => !s[4]).map(s => [(s[0] + s[2]) / 2, (s[1] + s[3]) / 2]).filter(([x, z]) => inner(x) && inner(z) && T.chunks[Math.floor(z / C) * S.CHUNKS + Math.floor(x / C)].city).filter((_, i) => i % 7 === 0);
    for (let t = 0; t < 3600; t += 97) { const at = all.map(r => R.state(r, NOW + t)); for (const [x, z] of spots) seen.push(at.filter(s => Math.hypot(s.x - x, s.z - z) < 200).length); }
    for (const r of all) for (const p of r.pts) stray = Math.max(stray, Math.hypot(p[0] - (r.ci % S.CHUNKS + 0.5) * C, p[1] - (Math.floor(r.ci / S.CHUNKS) + 0.5) * C));
    seen.sort((a, b) => a - b); const q = f => seen[Math.floor(f * seen.length)], few = seen.filter(n => n < 2).length / seen.length;
    console.log(k, 'within 200 m of', spots.length, 'street spots: middle', q(0.5), 'lowest tenth', q(0.1), 'highest tenth', q(0.9), 'under two', (few * 100).toFixed(1) + '%', 'furthest from own block', Math.round(stray), 'm');
    assert.ok(q(0.5) >= 2 && q(0.5) <= 8); assert.ok(few < 0.1); assert.ok(stray < 400, 'live.html looks STRAY = 400 m beyond sight'); }
});
test('someone standing still at a demo start soon sees one', async () => {
  for (const k of ['chicago', 'tokyo']) { const T = (await tiles)[k], all = routes(T), [mx, mz] = T.me; let seen = 0, n = 0, gap = 0, longest = 0;
    const clear = s => { for (let i = 1; i < 40; i++) if (S.at(T, mx + (s.x - mx) * i / 40, mz + (s.z - mz) * i / 40, 1.7 + (s.y - 1.7) * i / 40)) return false; return true; };
    for (let t = 0; t < 1800; t += 3) { const v = all.some(r => { const s = R.state(r, NOW + t); return Math.hypot(s.x - mx, s.z - mz) < 150 && clear(s); }); n++; if (v) { seen++; gap = 0; } else longest = Math.max(longest, gap += 3); }
    console.log(k, 'demo start: a drone in plain sight', Math.round(seen / n * 100) + '% of the time, longest wait', longest, 's'); assert.ok(seen / n > 0.6); assert.ok(longest < 90); }
});
test('they scan different things, all in reach', async () => {
  for (const k of ['chicago', 'tokyo']) { const T = (await tiles)[k], kinds = {}; let n = 0; for (const r of routes(T).slice(0, 25)) r.legs.forEach((g, i) => { const m = R.target(r, i); n++; kinds[m.kind] = (kinds[m.kind] || 0) + 1; assert.ok([...m.c, ...m.a, ...m.b].every(Number.isFinite)); }); console.log(k, 'scans', n, JSON.stringify(kinds)); assert.ok(Object.keys(kinds).length >= 4); assert.ok(kinds.road / n < 0.5); }
});
test('two phones loading the map separately agree', async () => {
  const a = (await tiles).tokyo, b = (await load()).tokyo, ra = routes(a), rb = routes(b).reverse(), by = new Map(rb.map(r => [r.id, r])); assert.equal(ra.length, rb.length);
  for (const r of ra) for (const t of [0, 77, 1234]) assert.deepEqual(R.state(r, NOW + t), R.state(by.get(r.id), NOW + t)); assert.deepEqual(R.target(ra[0], 2), R.target(by.get(ra[0].id), 2));
});
test('the street network is worked out in small slices', async () => {
  for (const [k, T] of Object.entries(await load())) { if (k === 'dewitt') continue; let n = 0, worst = 0, all = 0, done = false; while (!done) { const t = performance.now(); done = R.ready(T, 4); const ms = performance.now() - t; worst = Math.max(worst, ms); all += ms; n++; }
    let slow = 0; T.chunks.forEach((_, i) => { for (let w = 0; w < R.PER; w++) { const t = performance.now(); R.route(T, i, w); slow = Math.max(slow, performance.now() - t); } }); console.log(k, 'network', Math.round(all), 'ms in', n, 'slices, worst', worst.toFixed(1), 'ms, slowest route', slow.toFixed(1), 'ms'); assert.ok(worst < 30); assert.ok(slow < 30); }
});
test('being scanned yourself is rare, and rolled once per stop', async () => {
  let hits = 0; for (let i = 0; i < 100000; i++) hits += R.reads((i + 0.5) / 100000); assert.equal(hits, 100); // 0.1%
  assert.ok(R.couldRead(0, 24) && !R.couldRead(0, 24.1) && !R.couldRead(0.5, 5) && !R.couldRead(-1, 5));
  const r = routes((await tiles).chicago)[0], seen = new Map(); let last = null, stops = 0;
  for (let t = 0; t < r.time * 3; t += 0.1) { const s = R.state(r, NOW + t), k = R.stop(r, NOW + t, s.leg); if (k !== last) { assert.ok(!seen.has(k)); seen.set(k, 1); stops++; last = k; } }
  assert.ok(Math.abs(stops - r.legs.length * 3) <= 1, stops + ' stops'); // every stop has its own number, lap after lap
  for (const pos of [[10, 6, 0], [0, 5, 0]]) { const m = R.playerMark({ x: 0, z: 0 }, pos); assert.ok([...m.c, ...m.a, ...m.b].every(Number.isFinite)); assert.ok(Math.hypot(m.c[0], m.c[2]) < 1); }
});
