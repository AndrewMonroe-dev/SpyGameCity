// SpyGame: one small piece of NUA passing through a city.
// Nothing a person would design: no rotors, no front, no hull, no joints. It is the shadow of a
// four-dimensional solid (the 24-cell, which has no three-dimensional relative) turning through itself,
// so parts of it keep swapping inside for outside. A few black facets hang in it, joined to nothing.
// It does not fly. It is in one place, then it is in the next.
window.makeDrone = function (THREE) {
  'use strict';
  const V = [];
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) for (const a of [-1, 1]) for (const b of [-1, 1]) { const v = [0, 0, 0, 0]; v[i] = a; v[j] = b; V.push(v); }
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), E = [], F = [];
  for (let i = 0; i < 24; i++) for (let j = i + 1; j < 24; j++) if (dot(V[i], V[j]) === 1) { E.push([i, j]); for (let k = j + 1; k < 24; k++) if (dot(V[i], V[k]) === 1 && dot(V[j], V[k]) === 1) F.push([i, j, k]); }
  const shards = F.filter((_, i) => i % 8 === 3), P = V.map(() => [0, 0, 0]);
  const buf = n => { const g = new THREE.BufferGeometry(), a = new THREE.BufferAttribute(new Float32Array(n * 3), 3); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', a); return g; };
  const lines = new THREE.LineSegments(buf(E.length * 2), new THREE.LineBasicMaterial({ color: 0xc4d2e6, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
  const facets = new THREE.Mesh(buf(shards.length * 3), new THREE.MeshBasicMaterial({ color: 0x010203, side: THREE.DoubleSide }));
  const rims = new THREE.LineSegments(buf(shards.length * 6), new THREE.LineBasicMaterial({ color: 0xffffff }));
  const group = new THREE.Group(); group.add(facets, lines, rims); group.visible = false; for (const m of group.children) m.frustumCulled = false;
  let stops = null, i = 0, at = 0, a1 = 0, a2 = 0;
  const pos = new THREE.Vector3();
  function shape(size) {
    const c1 = Math.cos(a1), s1 = Math.sin(a1), c2 = Math.cos(a2), s2 = Math.sin(a2);
    V.forEach((v, n) => { const x = v[0] * c1 - v[3] * s1, w = v[0] * s1 + v[3] * c1, y = v[1] * c2 - v[2] * s2, z = v[1] * s2 + v[2] * c2, k = size / (1.75 - w); P[n][0] = x * k; P[n][1] = y * k; P[n][2] = z * k; });
    const put = (m, list) => { const a = m.geometry.attributes.position; let n = 0; for (const t of list) { a.array.set(P[t], n); n += 3; } a.needsUpdate = true; };
    put(lines, E.flat()); put(facets, shards.flat()); put(rims, shards.flatMap(([a, b, c]) => [a, b, b, c, c, a]));
  }
  return {
    group, get active() { return !!stops; },
    // stops: places it will hang, as [x, y, z]
    start(list, now) { stops = list; i = 0; at = now; pos.set(...list[0]); group.visible = true; },
    stop() { stops = null; group.visible = false; },
    update(now, dt) {
      if (!stops) return;
      const t = (now - at) / 1000, hold = 1 + (i * 7 % 5) * 0.35, jump = 0.16; let size = 0.62;
      a1 += dt * 0.9; a2 += dt * 0.53;
      if (i === 0 && t < 0.5) size *= t / 0.5; // opens out of nothing
      if (t > hold) { // folds small, is elsewhere, unfolds
        const k = Math.min(1, (t - hold) / jump), next = stops[i + 1]; a1 += dt * 14;
        if (!next) { if (k >= 1) { this.stop(); return; } size *= 1 - k; }
        else { pos.set(...stops[i]).lerp(new THREE.Vector3(...next), k); size *= 0.35 + 0.65 * Math.abs(2 * k - 1); if (k >= 1) { i++; at = now; } }
      }
      group.position.copy(pos); shape(size);
    }
  };
};
