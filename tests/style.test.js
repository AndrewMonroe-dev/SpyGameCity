// node --test "tests/*.test.js"   (needs internet once, for real tiles)
const test = require('node:test'), assert = require('node:assert'), vm = require('vm'), fs = require('fs'), path = require('path');
const L = require('../live-core.js'), S = require('../live-style.js'), Ads = require('../ads.js');
const box = { self: {}, console }; box.window = box.self; vm.createContext(box); vm.runInContext(fs.readFileSync(path.join(__dirname, '../vendor/three.min.js'), 'utf8'), box);
const THREE = box.THREE || box.self.THREE, V2 = r => r.map(q => new THREE.Vector2(q[0], q[1])), tri = r => THREE.ShapeUtils.triangulateShape(V2(r[0]), r.slice(1).map(V2));
const P = { dewitt: [42.8422, -84.5691], chicago: [41.8819, -87.6278], tokyo: [35.6595, 139.7005] };
const tiles = (async () => {
  const tj = await (await fetch('https://tiles.openfreemap.org/planet')).json(), out = {};
  await Promise.all(Object.keys(P).map(async k => { const [x, y] = L.makeFrame(...P[k]).tileAt(0, 0).map(Math.floor), r = await fetch(tj.tiles[0].replace('{z}', 14).replace('{x}', x).replace('{y}', y)); out[k] = S.readTile(L.decodeTile(new Uint8Array(await r.arrayBuffer()), ['building', 'transportation']), x, y); }));
  return out;
})();
const all = T => T.chunks.flatMap(c => c.list);

test('every building has whole floors and every wall whole windows', async () => {
  for (const [k, T] of Object.entries(await tiles)) {
    const o = S.makeOut(); let bad = 0, n = 0;
    for (const b of all(T)) { n++; if (Math.abs((b.top - b.y0) / S.FLOOR - b.floors) > 1e-9 || b.floors < 1) bad++; S.shell(T, b, o, tri); }
    for (let i = 0; i < o.wall.length; i += 3) if (!Number.isInteger(o.wall[i]) || !Number.isInteger(o.wall[i + 1])) bad++;
    assert.equal(bad, 0); assert.ok([...o.pos, ...o.ep, ...o.ec].length > 0); for (const a of [o.pos, o.col, o.ep, o.ec, o.bp]) assert.ok(a.every(Number.isFinite), k + ' has a broken number');
    assert.equal(o.pos.length, o.wall.length); assert.equal(o.pos.length, o.col.length);
    const kinds = {}; for (const b of all(T)) kinds[b.kind] = (kinds[b.kind] || 0) + 1; console.log(k, n, 'buildings', JSON.stringify(kinds), 'triangles', o.pos.length / 9, 'lines', o.ep.length / 6);
  }
});
test('doors: every ground building with a usable wall, inside that wall, mostly facing open space', async () => {
  for (const [k, T] of Object.entries(await tiles)) { let ground = 0, doors = 0, free = 0;
    for (const b of all(T)) { if (b.y0 > 0) continue; ground++; const D = S.doorOf(T, b, T.segs.slice(0, 400)); if (!D) continue; doors++; free += D.free; assert.ok(D.s - D.dw / 2 > -0.01 && D.s + D.dw / 2 < D.w + 0.01 || D.w < 2.4 || D.dw > 2, 'door off the wall'); assert.ok(D.s > 0 && D.s < D.w); }
    console.log(k, 'ground', ground, 'with door', doors, 'onto open space', free); assert.ok(doors / ground > 0.97); assert.ok(free / doors > 0.9); }
});
test('ads: none in DeWitt, many in cities, ids unique, an ad can be booked', async () => {
  const T = await tiles, count = {};
  for (const k in T) { const ids = new Map(), kinds = {}, owner = new Map(); let n = 0; for (const c of T[k].chunks) { const o = S.makeOut(); S.detail(T[k], c, o); for (const a of o.ads) { n++; kinds[a.slot.kind] = (kinds[a.slot.kind] || 0) + 1; ids.set(a.slot.id, (ids.get(a.slot.id) || 0) + 1); assert.ok(!owner.has(a.slot.id) || owner.get(a.slot.id) === a.slot, 'two places share slot ' + a.slot.id); owner.set(a.slot.id, a.slot); } } count[k] = n; console.log(k, 'panels', n, 'slots', ids.size, JSON.stringify(kinds)); assert.ok([...ids.values()].every(v => v <= 2), 'slot id used twice'); }
  assert.equal(count.dewitt, 0); assert.ok(count.chicago > 20 && count.tokyo > 20);
  const slot = { id: 'wall-1-2-3' }, i = (Ads.pick(slot) + 1) % Ads.ADS.length; assert.equal(Ads.pick(slot), Ads.pick({ id: 'wall-1-2-3' })); Ads.BOOKED[slot.id] = i; assert.equal(Ads.pick(slot), i); delete Ads.BOOKED[slot.id];
});
test('in DeWitt the shops on Bridge Street open onto a street, not an alley', async () => {
  const T = (await tiles).dewitt, d = (D, s) => { const x = D.m[0], z = D.m[1], dx = s[2] - s[0], dz = s[3] - s[1], t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz))); return [s[0] + dx * t - x, s[1] + dz * t - z]; };
  let n = 0, good = 0; for (const b of all(T)) { if (b.kind !== 'mid') continue; const D = S.doorOf(T, b, T.segs); let m = 1e9, v; for (const s of T.segs) if (!s[4]) { const e = d(D, s), l = Math.hypot(...e); if (l < m) { m = l; v = e; } } if (m > 25) continue; n++; good += v[0] * D.n[0] + v[1] * D.n[1] > 0; }
  console.log('shops near a street', n, 'door toward it', good); assert.ok(good / n > 0.9);
});
