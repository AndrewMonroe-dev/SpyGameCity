// node --test "tests/*.test.js"   (needs internet once, for real tiles)
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const L = require('../live-core.js');
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`);
const fetched = (async () => {
  const tj = await (await fetch('https://tiles.openfreemap.org/planet')).json();
  const get = async (lat, lon) => { const [a, b] = L.makeFrame(lat, lon).tileAt(0, 0), x = Math.floor(a), y = Math.floor(b);
    const r = await fetch(tj.tiles[0].replace('{z}', 14).replace('{x}', x).replace('{y}', y)); return { x, y, t: L.decodeTile(new Uint8Array(await r.arrayBuffer())) }; };
  const P = { dewitt: [42.8422024, -84.5691278], chicago: [41.8819, -87.6278], tokyo: [35.6595, 139.7005], chad: [13.83, 20.83] }, out = {};
  await Promise.all(Object.keys(P).map(async k => { out[k] = await get(...P[k]); }));
  return out;
})();

test('decoder agrees with the reference library on every feature', async () => {
  const base = 'C:/Dev/Sally/node_modules/';
  const { VectorTile } = await import('file:///' + base + '@mapbox/vector-tile/index.js');
  const pbf = await import('file:///' + base + 'pbf/index.js');
  const tj = await (await fetch('https://tiles.openfreemap.org/planet')).json();
  const { x, y } = (await fetched).chicago;
  const buf = new Uint8Array(await (await fetch(tj.tiles[0].replace('{z}', 14).replace('{x}', x).replace('{y}', y))).arrayBuffer());
  const ref = new VectorTile(new (pbf.PbfReader || pbf.default)(buf)), mine = L.decodeTile(buf);
  let n = 0;
  for (const k of Object.keys(ref.layers)) { const l = ref.layers[k]; assert.equal(mine[k].features.length, l.length, k);
    for (let i = 0; i < l.length; i++) { const f = l.feature(i), g = f.loadGeometry().map(r => r.map(p => [p.x, p.y])), m = mine[k].features[i];
      assert.deepEqual({ ...m.props }, { ...f.properties });
      if (f.type === 3) for (const r of g) r.pop(); // reference repeats the first point of a ring
      if (f.type === 1) assert.deepEqual(m.geom.flat(), g.flat()); else assert.deepEqual(m.geom, g); n++; } }
  console.log('features compared', n);
});

test('DeWitt buildings land where the first city build put them', async () => {
  global.window = {}; eval(fs.readFileSync(path.join(__dirname, '../city.js'), 'utf8'));
  const C = window.CITY, fr = L.makeFrame(...C.origin), k = fr.tileM / 4096;
  const tj = await (await fetch('https://tiles.openfreemap.org/planet')).json();
  const mid = p => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const q of p) { a = Math.min(a, q[0]); b = Math.max(b, q[0]); c = Math.min(c, q[1]); d = Math.max(d, q[1]); } return [(a + b) / 2, (c + d) / 2]; };
  const tb = (await Promise.all(L.tilesAround(fr, 0, 0, 450).map(async ([x, y]) => {
    const r = await fetch(tj.tiles[0].replace('{z}', 14).replace('{x}', x).replace('{y}', y)), t = L.decodeTile(new Uint8Array(await r.arrayBuffer())), [ox, oz] = fr.tileOrigin(x, y);
    return t.building.features.flatMap(f => L.polygons(f.geom)).map(p => mid(p[0].map(q => [ox + q[0] * k, oz + q[1] * k]))); }))).flat();
  // city.js used its own metres per degree, so go back to latitude and longitude first
  const KX = Math.cos(C.origin[0] * Math.PI / 180) * 111320, back = m => fr.toLocal(C.origin[0] - m[1] / 110540, C.origin[1] + m[0] / KX);
  const ds = C.buildings.map(b => mid(b.p)).filter(m => Math.hypot(...m) < 400).map(back).map(m => Math.min(...tb.map(q => Math.hypot(q[0] - m[0], q[1] - m[1])))).sort((a, b) => a - b);
  console.log('buildings', ds.length, 'median off', ds[ds.length >> 1].toFixed(2), 'm, 95%', ds[Math.floor(ds.length * .95)].toFixed(2), 'm, worst', ds[ds.length - 1].toFixed(1), 'm, over 2 m:', ds.filter(d => d > 2).length);
  assert.ok(ds[ds.length >> 1] < 0.5); assert.ok(ds[Math.floor(ds.length * .95)] < 2);
});

test('coverage report', async () => {
  const f = await fetched;
  for (const k in f) { const b = f[k].t.building ? f[k].t.building.features : []; console.log(k, 'buildings', b.length, 'polys', b.reduce((s, q) => s + L.polygons(q.geom).length, 0), 'real height', b.filter(q => q.props.render_height && q.props.render_height !== 5).length, 'hide_3d', b.filter(q => q.props.hide_3d).length, 'layers', Object.keys(f[k].t).join(',')); }
});

test('frame: north is -z, east is +x, round trip', () => {
  const f = L.makeFrame(42.8422, -84.5691), [x, z] = f.toLocal(42.8432, -84.5681);
  near(x, 0.001 * Math.cos(42.8422 * Math.PI / 180) * 111320, 0.2); near(z, -111.3, 0.5);
  const g = f.toGeo(x, z); near(g[0], 42.8432, 1e-9); near(g[1], -84.5681, 1e-9);
});
test('safety cell is about 500 m and contains the point', () => {
  for (const [a, b] of [[42.8422, -84.5691], [-33.9, 151.2], [65, 20], [0.001, -0.001]]) { const c = L.coarseCell(a, b);
    assert.ok(a >= c.s && a < c.n && b >= c.w && b < c.e); const f = L.makeFrame((c.s + c.n) / 2, b); const [x0, z0] = f.toLocal(c.s, c.w), [x1, z1] = f.toLocal(c.n, c.e); near(x1 - x0, 500, 4); near(z0 - z1, 500, 4); }
});
test('compass offset learned across north, kept when phone goes upright', () => {
  const h = L.makeHeading(); let a;
  for (let i = 0; i < 200; i++) { const w = (358 + (i % 2 ? 6 : 0)) % 360; a = h.feed({ alpha: 100, beta: 45, gamma: 0, webkitCompassHeading: w, webkitCompassAccuracy: 10 }); }
  near(((360 - a) % 360 + 540) % 360 - 180, 1, 1); // average of 358 and 4
  const b = h.feed({ alpha: 70, beta: 90, gamma: 0, webkitCompassHeading: 211, webkitCompassAccuracy: 10 });
  near((((360 - b) % 360) + 360) % 360, 31, 1); // bad upright reading ignored, gyro turn of 30 kept
});
test('compass: no north until it has been seen', () => {
  const h = L.makeHeading(); for (let i = 0; i < 50; i++) assert.equal(h.feed({ alpha: 5, beta: 88, gamma: 0, webkitCompassHeading: 10, webkitCompassAccuracy: 10 }), null);
  assert.equal(h.feed({ alpha: 12, beta: 88, gamma: 0 }, true), 12);
});
test('gps: standing still is calm, walking keeps up, big jump snaps', () => {
  const g = L.makeGps(); let seed = 1, r; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 * 2 - 1;
  let worst = 0; for (let i = 0; i < 60; i++) { r = g.feed(rnd() * 8, rnd() * 8, 8, 0, i * 1000); if (i > 20) worst = Math.max(worst, Math.hypot(r.x, r.z)); }
  console.log('still wobble', worst.toFixed(1), 'm from 11 m noise'); assert.ok(worst < 4);
  for (let i = 0; i < 60; i++) r = g.feed(i * 1.4 + rnd() * 5, rnd() * 5, 6, 1.4, (60 + i) * 1000);
  console.log('walk lag', (59 * 1.4 - r.x).toFixed(1)); near(r.x, 59 * 1.4, 9);
  assert.ok(g.feed(900, 0, 8, 0, 130000).jumped);
});
