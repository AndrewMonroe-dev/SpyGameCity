// node --test "tests/*.test.js"   (needs internet once, for real tiles)
const test = require('node:test'), assert = require('node:assert');
const L = require('../live-core.js'), S = require('../live-style.js'), TR = require('../live-traffic.js'), R = require('../live-crowd.js');
const P = { dewitt: [42.84275, -84.56913], chicago: [41.88265, -87.62786], tokyo: [35.65945, 139.7005] };
const load = async () => { const tj = await (await fetch('https://tiles.openfreemap.org/planet')).json(), out = {};
  await Promise.all(Object.keys(P).map(async k => { const fr = L.makeFrame(...P[k]), [x, y] = fr.tileAt(0, 0).map(Math.floor), r = await fetch(tj.tiles[0].replace('{z}', 14).replace('{x}', x).replace('{y}', y)), d = L.decodeTile(new Uint8Array(await r.arrayBuffer()), ['building', 'transportation', 'poi']), T = S.readTile(d, x, y), o = fr.tileOrigin(x, y); R.places(T, d); T.me = [-o[0] * T.own / fr.tileM, -o[1] * T.own / fr.tileM]; while (!R.ready(T, 1000)); out[k] = T; })); return out; };
const tiles = load(), at = (T, h) => 1797700000 + (h - TR.hourAt(T, 1797700000)) * 3600;
const walk = (T, now) => T.crowd.loops.flatMap(r => R.walkers(T, r, now)), stand = (T, now) => T.crowd.groups.flatMap(g => R.standing(T, g, now)), all = (T, now) => [...walk(T, now), ...stand(T, now)];

test('people keep out of buildings and walk at walking pace', async () => {
  for (const [k, T] of Object.entries(await tiles)) { let n = 0, hit = 0, fast = 0, before = new Map();
    for (let t = 0; t < 120; t += 0.5) { const now = new Map(); for (const p of all(T, at(T, 18) + t)) { n++; now.set(p.id, p); if ([[0, 0], [0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]].some(([i, j]) => S.at(T, p.x + i, p.z + j, 1))) hit++; const b = before.get(p.id); if (b) fast = Math.max(fast, Math.hypot(p.x - b.x, p.z - b.z) / 0.5); } before = now; }
    console.log(k, 'moments', n, 'in a building', hit, 'fastest', fast.toFixed(2), 'm/s'); assert.ok(n > 1000); assert.equal(hit, 0); assert.ok(fast < 3); }
});
test('crowds follow the place and the hour', async () => {
  for (const [k, T] of Object.entries(await tiles)) { const near = h => { let s = 0; for (let t = 0; t < 600; t += 30) s += all(T, at(T, h) + t).filter(p => Math.hypot(p.x - T.me[0], p.z - T.me[1]) < 160).length; return s / 20; }, c = [3, 8, 12.5, 18, 22].map(near); console.log(k, 'within 160 m at 3, 8, 12:30, 18, 22:', c.map(v => v.toFixed(0)).join(', ')); assert.ok(c[0] < 3); if (k === 'dewitt') assert.ok(c[3] >= 5 && c[3] <= 30); else assert.ok(c[3] >= 30 && c[3] <= 90); }
  const T = (await tiles).chicago, count = (k, h) => T.crowd.groups.filter(g => g.k === k && R.standing(T, g, at(T, h)).length).length; assert.ok(count('food', 18) > count('food', 10)); assert.ok(count('night', 21) > count('night', 12)); assert.ok(count('shop', 13) > 0 && count('shop', 23) === 0);
});
test('nobody gathers at homes, schools, clinics or places of worship', async () => {
  for (const p of [{ class: 'school', subclass: 'school' }, { class: 'school', subclass: 'kindergarten' }, { class: 'college', subclass: 'university' }, { class: 'hospital', subclass: 'clinic' }, { class: 'place_of_worship', subclass: 'christian' }, { class: 'shop', subclass: 'childcare' }]) assert.equal(R.kindOf(p), 'quiet');
  for (const p of [{ class: 'parking' }, { class: 'apartments' }, { subclass: 'residential' }, {}]) assert.equal(R.kindOf(p), null);
  for (const [k, T] of Object.entries(await tiles)) { const q = T.places.filter(p => p.k === 'quiet'); let m = 1e9; for (const g of T.crowd.groups) for (const p of q) m = Math.min(m, Math.hypot(g.x - p.x, g.z - p.z)); console.log(k, 'groups', T.crowd.groups.length, 'quiet places', q.length, 'closest', Math.round(m), 'm'); assert.ok(m >= R.KEEP); }
});
test('only a kind and a spot are kept, no names', async () => { for (const T of Object.values(await tiles)) for (const p of T.places) assert.deepEqual(Object.keys(p).sort(), ['k', 'x', 'z']); });
test('the pavements are worked out in small slices', async () => {
  for (const [k, T] of Object.entries(await tiles)) { T.crowd = null; let n = 0, worst = 0, sum = 0, ok = false; while (!ok) { const t = performance.now(); ok = R.ready(T, 4); const ms = performance.now() - t; worst = Math.max(worst, ms); sum += ms; n++; } console.log(k, Math.round(sum), 'ms in', n, 'slices, worst', worst.toFixed(1), 'ms'); assert.ok(worst < 60); }
});
test('two phones loading the map separately agree', async () => { const a = (await tiles).tokyo, b = (await load()).tokyo; for (const h of [8, 18]) assert.deepEqual(all(a, at(a, h)), all(b, at(a, h))); });
test('walkers pass a standing group without touching it', async () => {
  for (const [k, T] of Object.entries(await tiles)) { let m = 1e9; for (let t = 0; t < 60; t += 0.5) { const now = at(T, 18) + t, grid = new Map(); for (const p of stand(T, now)) { const g = Math.floor(p.x / 2) * 8192 + Math.floor(p.z / 2); if (!grid.has(g)) grid.set(g, []); grid.get(g).push(p); } for (const p of walk(T, now)) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) for (const q of grid.get((Math.floor(p.x / 2) + i) * 8192 + Math.floor(p.z / 2) + j) || []) m = Math.min(m, Math.hypot(p.x - q.x, p.z - q.z)); } console.log(k, 'closest pass', m === 1e9 ? 'over 2 m' : m.toFixed(2) + ' m'); assert.ok(m > 0.3); }
});
