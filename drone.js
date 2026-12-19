// SpyGame: the body of one small piece of NUA, and the light it scans with.
// Nothing a person would design: no rotors, no front, no hull, no joints. It is the shadow of a
// four-dimensional solid (the 24-cell, which has no three-dimensional relative) turning through itself,
// so parts of it keep swapping inside for outside. A few black facets hang in it, joined to nothing.
// Where it goes is decided in live-patrol.js.
window.makeDrone = function (THREE) {
  'use strict';
  const V = [], SIZE = 0.8, TRAIL = 7;
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) for (const a of [-1, 1]) for (const b of [-1, 1]) { const v = [0, 0, 0, 0]; v[i] = a; v[j] = b; V.push(v); }
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), E = [], F = [];
  for (let i = 0; i < 24; i++) for (let j = i + 1; j < 24; j++) if (dot(V[i], V[j]) === 1) { E.push(i, j); for (let k = j + 1; k < 24; k++) if (dot(V[i], V[k]) === 1 && dot(V[j], V[k]) === 1) F.push([i, j, k]); }
  const some = F.filter((_, i) => i % 8 === 3), faces = some.flat(), edges = some.flatMap(([a, b, c]) => [a, b, b, c, c, a]), P = V.map(() => [0, 0, 0]);
  const buf = (n, col) => { const g = new THREE.BufferGeometry(); for (const k of col ? ['position', 'color'] : ['position']) { const a = new THREE.BufferAttribute(new Float32Array(n * 3), 3); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); } return g; };
  const glow = o => Object.assign({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }, o);
  const lines = new THREE.LineSegments(buf(E.length), new THREE.LineBasicMaterial(glow({ color: 0xc4d2e6, opacity: 0.85 })));
  const facets = new THREE.Mesh(buf(faces.length), new THREE.MeshBasicMaterial({ color: 0x010203, side: THREE.DoubleSide }));
  const rims = new THREE.LineSegments(buf(edges.length), new THREE.LineBasicMaterial({ color: 0xffffff }));
  const body = new THREE.Group(); body.add(facets, lines, rims);
  const fan = new THREE.Mesh(buf(3, true), new THREE.MeshBasicMaterial(glow({ vertexColors: true, side: THREE.DoubleSide })));
  const trace = new THREE.LineSegments(buf((TRAIL + 4 + 2) * 2, true), new THREE.LineBasicMaterial(glow({ vertexColors: true })));
  const light = new THREE.Group(); light.add(fan, trace);
  const group = new THREE.Group(); group.add(body, light); group.visible = false; group.traverse(o => { o.frustumCulled = false; });
  const put = (m, list) => { const a = m.geometry.attributes.position; let n = 0; for (const t of list) { a.array.set(P[t], n); n += 3; } a.needsUpdate = true; };
  const add = (a, b, k, c, m) => [a[0] + b[0] * k + (c ? c[0] * m : 0), a[1] + b[1] * k + (c ? c[1] * m : 0), a[2] + b[2] * k + (c ? c[2] * m : 0)];
  return {
    group,
    hide() { group.visible = false; },
    // pos: where it is. clock: seconds, the same on every phone. scan: 0 to 1 while looking at mark, else -1
    draw(pos, clock, scan, mark) {
      group.visible = true; body.position.set(...pos);
      const t = clock % 100000, a1 = t * 0.42, a2 = t * 0.27, c1 = Math.cos(a1), s1 = Math.sin(a1), c2 = Math.cos(a2), s2 = Math.sin(a2);
      V.forEach((v, n) => { const x = v[0] * c1 - v[3] * s1, w = v[0] * s1 + v[3] * c1, y = v[1] * c2 - v[2] * s2, z = v[1] * s2 + v[2] * c2, k = SIZE / (1.75 - w); P[n][0] = x * k; P[n][1] = y * k; P[n][2] = z * k; });
      put(lines, E); put(facets, faces); put(rims, edges);
      light.visible = !!mark && scan > 0; if (!light.visible) return;
      // the fan sweeps down across the mark and back up, leaving fading lines behind it
      const sweep = s => Math.cos(s * 2 * Math.PI), on = Math.min(1, scan / 0.08, (1 - scan) / 0.08), bar = s => { const k = sweep(s); return [add(mark.c, mark.b, k, mark.a, -1), add(mark.c, mark.b, k, mark.a, 1)]; };
      const p = trace.geometry.attributes.position, c = trace.geometry.attributes.color; let n = 0;
      const seg = (a, b, f) => { p.array.set([...a, ...b], n * 3); c.array.set([0.78 * f, 0.84 * f, f, 0.78 * f, 0.84 * f, f], n * 3); n += 2; };
      const [A, B] = bar(scan); seg(A, B, on); for (let i = 1; i < TRAIL; i++) seg(...bar(Math.max(0, scan - i * 0.018)), on * 0.4 * (1 - i / TRAIL));
      const q = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([i, j]) => add(mark.c, mark.a, i, mark.b, j)); for (let i = 0; i < 4; i++) seg(q[i], q[(i + 1) % 4], on * 0.35);
      seg(pos, A, on * 0.3); seg(pos, B, on * 0.3); while (n < p.count) seg(A, A, 0);
      p.needsUpdate = c.needsUpdate = true;
      fan.geometry.attributes.position.array.set([...pos, ...A, ...B]); fan.geometry.attributes.color.array.set([0.30, 0.33, 0.42, 0.10, 0.12, 0.16, 0.10, 0.12, 0.16].map(v => v * on));
      fan.geometry.attributes.position.needsUpdate = fan.geometry.attributes.color.needsUpdate = true;
    }
  };
};
