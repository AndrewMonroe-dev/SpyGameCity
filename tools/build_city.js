// Converts an OpenStreetMap map.json download into city.js for the wireframe city.
// Usage: node tools/build_city.js <osm map.json> <out city.js>
// Coordinates: metres from Bridge St and Main St, x east, z south (Three.js ground plane).
const fs = require('fs');
const [, , inPath, outPath] = process.argv;
const osm = JSON.parse(fs.readFileSync(inPath, 'utf8'));

const LAT0 = 42.8422024, LON0 = -84.5691278;
const KX = Math.cos(LAT0 * Math.PI / 180) * 111320, KZ = 110540;
const N = {}, W = {};
for (const e of osm.elements) {
  if (e.type === 'node') N[e.id] = e;
  else if (e.type === 'way') W[e.id] = e;
}
const r1 = v => Math.round(v * 10) / 10;
const pt = id => { const n = N[id]; return n ? [r1((n.lon - LON0) * KX), r1(-(n.lat - LAT0) * KZ)] : null; };
const line = w => w.nodes.map(pt).filter(Boolean);
function ring(w) { const p = line(w); if (p.length > 1 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1]) p.pop(); return p; }

// Small stable hash so the same building always gets the same made-up height.
function hash(n) { let x = n % 2147483647; x = (x * 16807) % 2147483647; return x / 2147483647; }
function centroid(p) { let x = 0, z = 0; for (const q of p) { x += q[0]; z += q[1]; } return [x / p.length, z / p.length]; }

function height(t, id, c) {
  const h = hash(id);
  if (t.height) return parseFloat(t.height) || 6;
  if (t['building:levels']) return parseFloat(t['building:levels']) * 3.4 + 1.2;
  const b = t.building;
  if (['garage', 'garages', 'shed', 'carport', 'roof', 'hut'].includes(b)) return 2.6 + h * 0.8;
  if (b === 'church') return 11 + h * 2;
  if (['school', 'apartments', 'commercial', 'office', 'public', 'civic'].includes(b)) return 7 + h * 3;
  const d = Math.hypot(c[0], c[1]);
  if (b === 'retail' || (d < 220 && (b === 'yes' || t.shop || t.amenity))) return 6 + h * 4;
  return 5 + h * 2.5; // houses
}

const out = { origin: [LAT0, LON0], buildings: [], roads: [], water: [], rivers: [], parks: [], pois: [] };

for (const w of Object.values(W)) {
  const t = w.tags || {};
  if (t.building) {
    const p = ring(w); if (p.length < 3) continue;
    const c = centroid(p);
    const b = { p, h: r1(height(t, w.id, c)) };
    if (t.name) { b.n = t.name; out.pois.push({ n: t.name, x: r1(c[0]), z: r1(c[1]), h: b.h, k: t.shop || t.amenity || t.building }); }
    out.buildings.push(b);
  } else if (t.highway) {
    const cls = { tertiary: 'main', secondary: 'main', primary: 'main', residential: 'street', unclassified: 'street', service: 'service', footway: 'foot', path: 'foot', cycleway: 'foot', steps: 'foot' }[t.highway];
    if (!cls) continue;
    const p = line(w); if (p.length < 2) continue;
    const r = { p, c: cls }; if (t.name) r.n = t.name;
    out.roads.push(r);
  } else if (t.waterway) {
    const p = line(w); if (p.length > 1) out.rivers.push({ p, n: t.name || '' });
  } else if (t.natural === 'water') {
    const p = ring(w); if (p.length > 2) out.water.push(p);
  } else if (t.leisure === 'park' || t.leisure === 'playground' || t.leisure === 'pitch' || t.landuse === 'grass') {
    const p = ring(w); if (p.length > 2) { const o = { p, k: t.leisure || t.landuse }; if (t.name) o.n = t.name; out.parks.push(o); }
  }
}

// Water and park multipolygons: join the outer ways into closed rings.
function joinRings(ways) {
  const segs = ways.map(w => w.nodes.slice());
  const rings = [];
  while (segs.length) {
    let cur = segs.shift();
    let grew = true;
    while (cur[0] !== cur[cur.length - 1] && grew) {
      grew = false;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i], end = cur[cur.length - 1];
        if (s[0] === end) { cur = cur.concat(s.slice(1)); }
        else if (s[s.length - 1] === end) { cur = cur.concat(s.slice(0, -1).reverse()); }
        else continue;
        segs.splice(i, 1); grew = true; break;
      }
    }
    if (cur[0] === cur[cur.length - 1]) rings.push(cur.slice(0, -1).map(pt).filter(Boolean));
  }
  return rings;
}
for (const e of osm.elements) {
  if (e.type !== 'relation') continue;
  const t = e.tags || {};
  const outers = e.members.filter(m => m.type === 'way' && m.role === 'outer' && W[m.ref]).map(m => W[m.ref]);
  if (!outers.length) continue;
  const rings = joinRings(outers).filter(r => r.length > 2);
  if (t.natural === 'water') out.water.push(...rings);
  else if (t.leisure === 'park') for (const r of rings) out.parks.push({ p: r, k: 'park', n: t.name || '' });
}
for (const p of out.parks) if (p.n) { const c = centroid(p.p); out.pois.push({ n: p.n, x: r1(c[0]), z: r1(c[1]), h: 0, k: 'park' }); }

fs.writeFileSync(outPath, 'window.CITY=' + JSON.stringify(out) + ';\n');
console.log({ buildings: out.buildings.length, roads: out.roads.length, water: out.water.length, rivers: out.rivers.length, parks: out.parks.length, pois: out.pois.length, kb: Math.round(fs.statSync(outPath).size / 1024) });
