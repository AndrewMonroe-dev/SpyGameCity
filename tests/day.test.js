// node --test tests/
const test = require('node:test'), assert = require('node:assert'), D = require('../day/day-core.js'), P = require('../live-drop.js');

test('the sun: day and night in DeWitt on the shortest day, and summer in Tokyo', () => {
  const at = (iso) => new Date(iso), dw = (iso) => D.daylight(42.8428, -84.5691, at(iso));
  assert.ok(dw('2026-12-21T17:00:00Z'), 'noon in Michigan'); assert.ok(!dw('2026-12-21T23:30:00Z'), '6:30 pm in Michigan is dark');
  assert.ok(!dw('2026-12-21T11:00:00Z'), '6 am in Michigan is dark'); assert.ok(dw('2026-12-21T13:30:00Z'), '8:30 am in Michigan is light');
  const noon = D.sunAlt(42.8428, -84.5691, at('2026-12-21T17:30:00Z')); assert.ok(noon > 22 && noon < 25, 'winter noon about 23.7 degrees: ' + noon);
  assert.ok(D.daylight(35.66, 139.7, at('2026-06-21T09:00:00Z')) && !D.daylight(35.66, 139.7, at('2026-06-21T12:00:00Z')), 'Tokyo 6 pm light, 9 pm dark in June');
});
test('two stations: only ours carries the partner\'s group, the copy is one digit off in the same place', () => {
  let realA = 0;
  for (let s = 0; s < 500; s++) { const o = D.makeOrders('k' + s, ['WREN', 'MOTH']), real = o.stations[o.real], fake = o.stations[1 - o.real]; if (o.real === 0) realA++;
    assert.equal(real.filter(g => g === o.proof).length, 1); assert.ok(!fake.includes(o.proof), 'the copy never carries the real group');
    const near = fake[o.at]; assert.equal([...near].filter((c, i) => c !== o.proof[i]).length, 1, 'one digit off');
    assert.ok(o.stations.every(st => st.length === D.GROUPS && st.every(g => /^\d{5}$/.test(g)))); assert.notEqual(o.mark, o.fakeMark); assert.notEqual(o.sign, o.fakeSign); assert.ok(D.MARKS.includes(o.mark));
    for (const i of [0, 1]) { const sc = D.script(o, i), digits = sc.filter(x => x.group !== undefined); assert.equal(digits.length, 2 * D.GROUPS * D.DIGITS, 'every group read twice'); assert.equal(digits.slice(0, 25).map(x => x.say).join(''), o.stations[i].join('')); assert.ok(sc[0].tune && sc[sc.length - 1].say === 'end'); } }
  assert.ok(realA > 200 && realA < 300, 'ours is A about half the time: ' + realA);
  assert.equal(JSON.stringify(D.makeOrders('x', ['WREN'])), JSON.stringify(D.makeOrders('x', ['WREN'])), 'the same day gives the same stations');
});
test('the broadcast is on air at station time for 30 minutes, and repeats once four hours later', () => {
  const st = D.fresh(8), at = (h, m) => new Date(2026, 11, 21, h, m).getTime();
  assert.equal(D.onAir(st, at(7, 59)).kind, null); assert.equal(D.onAir(st, at(7, 59)).next, at(8, 0)); assert.equal(D.onAir(st, at(8, 0)).kind, 'live'); assert.equal(D.onAir(st, at(8, 29)).kind, 'live');
  assert.equal(D.onAir(st, at(8, 30)).next, at(12, 0)); assert.equal(D.onAir(st, at(12, 10)).kind, 'repeat'); assert.equal(D.onAir(st, at(13, 0)).next, null);
});
test('a clean day: trust ours, strong desk job, lose the tail, right mark', () => {
  const st = D.fresh(8); let d = D.startDay(st, '2026-12-21'); assert.equal(d.phase, 'orders'); assert.match(d.night[0].text, /Welcome/); assert.equal(st.pad, false);
  assert.equal(d.texts.length, 1); assert.ok(d.texts[0].body.includes(d.orders.proof.split('').join(' ')) && d.texts[0].body.includes(d.orders.sign), 'the morning text carries the group and the sign-off');
  D.trust(st, d.orders.real, 'live'); assert.ok(!D.fooled(d.orders)); assert.match(D.ordersText(d.orders), new RegExp('CHALK A ' + d.orders.mark + '$'));
  D.deskDone(st, { got: 6, of: 6, traced: false }); assert.ok(d.desk.strong); assert.equal(d.phase, 'field'); const p = D.fieldPlan(st); assert.deepEqual([p.mark, p.trap, p.strong, p.sign], [d.orders.mark, 0, 1, d.orders.sign]);
  D.dropDone(st, { name: 'Riverside Park', blown: null, tail: 'shaken', spoof: 'fake-ignored', mark: 'right', seen: 0, texts: [{ from: 'WREN', body: 'They lost you.' }] }); assert.equal(d.phase, 'evening');
  const r = D.evening(st); assert.deepEqual([r.pay, r.op, st.money, st.days, st.pad], [10 + 5 + 25, 8, 60, 1, true]); assert.equal(D.evening(st), r, 'only paid once');
  assert.ok(d.texts.some(t => /lost the tail/.test(t.body)) && d.texts.some(t => /fake text/.test(t.body)));
  d = D.startDay(st, '2026-12-22'); assert.equal(d.phase, 'orders'); assert.ok(!/Welcome/.test(d.night[0].text));
});
test('fooled by their station: the wrong mark, a tail that needs three turns, and a weaker day', () => {
  const st = D.fresh(8), d = D.startDay(st, '2026-12-21'); D.trust(st, 1 - d.orders.real, 'live'); assert.ok(D.fooled(d.orders)); assert.match(D.ordersText(d.orders), new RegExp(d.orders.fakeMark + '$'));
  D.deskDone(st, { got: 4, of: 6, traced: true }); const p = D.fieldPlan(st); assert.equal(p.trap, 1); assert.equal(p.mark, d.orders.fakeMark); assert.equal(p.strong, 0);
  D.dropDone(st, { name: 'Library', blown: null, tail: 'shaken', spoof: 'real-ignored', mark: 'wrong', seen: 1, texts: [] }); const r = D.evening(st);
  assert.equal(r.pay, 4 + 3 + 5, 'weak desk 4, drop 12 halved twice is 3, clean tail +5, no first-broadcast bonus for theirs'); assert.ok(r.lines.some(l => /enemy/.test(l)));
});
test('a blown drop: no key tomorrow, a contact goes dark, heat, and HQ sells a replacement key', () => {
  const st = D.fresh(8); let d = D.startDay(st, '2026-12-21'); D.trust(st, d.orders.real, 'repeat'); D.deskDone(st, { got: 6, of: 6, traced: false });
  D.dropDone(st, { name: 'Park', blown: 'tail', tail: 'stayed', spoof: null, mark: 'wrong', seen: 0, texts: [] }); const r = D.evening(st);
  assert.equal(r.pay, 10); assert.equal(st.contacts.length, 2); assert.equal(st.heat, 3); assert.ok(!st.pad); assert.ok(r.lines.some(l => /tail straight to the drop/.test(l)));
  d = D.startDay(st, '2026-12-22'); assert.equal(d.phase, 'nopad'); assert.ok(d.night.some(e => e.op === -3), 'a blown drop counts as not made'); const m = st.money; assert.ok(D.newPad(st)); assert.equal(st.money, m - 10); assert.equal(d.phase, 'orders');
  st.money = 5; st.day.phase = 'nopad'; assert.ok(!D.newPad(st));
  const lone = D.fresh(8); lone.contacts = ['WREN']; D.startDay(lone, 'a'); lone.day.phase = 'field'; D.dropDone(lone, { name: 'P', blown: 'drone', texts: [] }); D.evening(lone); assert.deepEqual(lone.contacts, ['WREN'], 'the last contact is never taken');
});
test('missed orders: the field job runs without a mark', () => {
  const st = D.fresh(8); D.startDay(st, 'm'); D.missOrders(st); D.deskDone(st, { got: 6, of: 6, traced: false }); assert.equal(D.fieldPlan(st).mark, ''); assert.equal(D.fieldPlan(st).trap, 1);
});
test('the overnight report only ever touches money and heat, never the character, and heat makes raids likelier', () => {
  const raids = heat => { let n = 0; for (let i = 0; i < 2000; i++) { const st = D.fresh(8); st.days = 3; st.heat = heat; if (D.report(st, 'day' + i).some(e => /raided/.test(e.text))) n++; } return n; };
  assert.ok(raids(5) > raids(0) * 2, raids(0) + ' vs ' + raids(5));
  for (let i = 0; i < 500; i++) { const st = D.fresh(8); st.days = 2; for (const e of D.report(st, 'k' + i)) assert.deepEqual(Object.keys(e).filter(k => !['text', 'money', 'heat', 'op'].includes(k)), []); }
});
test('drop spots: public, named, walking distance, never next to a school, and a second choice that is not the first', () => {
  const me = { x: 0, z: 0 }, spots = [{ n: 'Too Close Park', x: 200, z: 0 }, { n: 'Library', x: 0, z: -500 }, { n: 'School Side Park', x: 400, z: 0 }, { n: 'Far Monument', x: 2000, z: 0 }], quiet = [{ x: 430, z: 10 }];
  assert.equal(P.choose(spots, quiet, me, 'd').n, 'Library'); assert.equal(P.choose([spots[0]], [], me, 'd').n, 'Too Close Park', 'wider ring when nothing is near'); assert.equal(P.choose([spots[3]], [], me, 'd'), null);
  assert.equal(P.choose(spots, quiet, me, 'd', spots[1]).n, 'Too Close Park');
  const many = Array.from({ length: 40 }, (_, i) => ({ n: 'P' + i, x: 300 + i * 10, z: 0 })), a = P.choose(many, [], me, 'day1'); assert.equal(P.choose(many, [], me, 'day1'), a); assert.ok(new Set(['d1', 'd2', 'd3', 'd4', 'd5'].map(k => P.choose(many, [], me, k).n)).size > 1, 'a different spot on different days');
  assert.ok(P.isPublic({ class: 'park' }) && P.isPublic({ subclass: 'library' }) && !P.isPublic({ class: 'school' }) && !P.isPublic({ class: 'restaurant' }) && !P.isPublic({ class: 'place_of_worship' }));
  assert.equal(P.compass(0, -10), 'N'); assert.equal(P.compass(10, 0), 'E'); assert.equal(P.compass(-7, 7), 'SW');
});
test('holding still: ten seconds in the spot, paused by a drone, stopped by dark, reset by walking off', () => {
  const h = { t: 0, done: false }; assert.equal(P.hold(h, 1, false, false, false), 'walk'); for (let i = 0; i < 5; i++) assert.equal(P.hold(h, 1, true, false, false), 'hold');
  assert.equal(P.hold(h, 3, true, true, false), 'watched'); assert.equal(h.t, 5); assert.equal(P.hold(h, 1, true, false, true), 'dark'); assert.equal(h.t, 0);
  for (let i = 0; i < 9; i++) P.hold(h, 1, true, false, false); assert.equal(P.hold(h, 1, true, false, false), 'done'); assert.equal(P.hold(h, 1, false, false, false), 'done', 'once left, stays left');
});
test('the tail: picks you up after 40 m, walks your path 26 m back, ignores a straight walk, is lost by two sharp turns', () => {
  const walk = (t, pts) => { let s = null; for (const p of pts) s = P.tailStep(t, p); return s; }, line = (x0, z0, dx, dz, n) => Array.from({ length: n }, (_, i) => ({ x: x0 + dx * (i + 1), z: z0 + dz * (i + 1) }));
  assert.equal(P.tailStep(P.makeTail(false, 2), { x: 0, z: 0 }), 'none');
  const t = P.makeTail(true, 2); assert.equal(walk(t, [{ x: 0, z: 0 }, ...line(0, 0, 0, -2, 15)]), 'waiting'); assert.equal(P.tailAt(t), null, 'not yet behind you');
  walk(t, line(0, -30, 0, -2, 40)); assert.equal(t.turns, 0, 'a straight walk is no turn'); const f = P.tailAt(t); assert.ok(Math.abs(f.x) < 0.01 && Math.abs(f.z - (-110 + P.GAP)) < 2.1, JSON.stringify(f)); assert.ok(f.u[1] < -0.99, 'facing the way you walk');
  const bend = JSON.parse(JSON.stringify(t)); walk(bend, line(0, -110, 1.5, -1.5, 20)); assert.equal(bend.turns, 0, 'a 45 degree bend in the road does not count');
  walk(t, line(0, -110, 2, 0, 20)); assert.equal(t.turns, 1, 'a right angle counts'); assert.ok(!t.lost);
  assert.equal(walk(t, line(40, -110, 0, 2, 20)), 'lost'); assert.equal(P.tailAt(t), null, 'gone');
  const g = P.makeTail(true, 2); walk(g, line(0, 0, 0, -0.4, 200)); assert.ok(g.walked > 70 && g.turns === 0, 'GPS jitter under a metre is not walking');
});
test('what blows a drop: holding with the tail still on you, or a second drone sighting', () => {
  assert.equal(P.judge({ tail: 'on', holding: true, seen: 0 }), 'tail'); assert.equal(P.judge({ tail: 'on', holding: false, seen: 0 }), null, 'walking with a tail is allowed');
  assert.equal(P.judge({ tail: 'lost', holding: true, seen: 1 }), null); assert.equal(P.judge({ tail: 'none', holding: true, seen: 2 }), 'drone');
  let real = 0; for (let i = 0; i < 400; i++) if (P.realChange('d' + i)) real++; assert.ok(real > 160 && real < 240, 'the change of plan is real about half the time: ' + real);
  assert.equal(P.spoofResult(true, false), 'real-ignored'); assert.equal(P.spoofResult(false, true), 'fake-followed');
});
test('the chalk mark: rough drawings of each shape are read right from any start and direction, scribbles never pass', () => {
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const wob = (pts, j) => { const o = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 8; k++) { const t = k / 8; o.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t + (rnd() - 0.5) * j, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t + (rnd() - 0.5) * j]); } o.push(pts[pts.length - 1]); return o; };
  const tf = (pts, sx, sy, r) => pts.map(([x, y]) => [x * sx * Math.cos(r) - y * sy * Math.sin(r), x * sx * Math.sin(r) + y * sy * Math.cos(r)]);
  for (const name of Object.keys(P.SHAPES)) { let ok = 0, other = 0;
    for (let n = 0; n < 200; n++) { let s = P.SHAPES[name]; if (name === 'TRIANGLE' || name === 'SQUARE') { const c = s.slice(0, -1), k = Math.floor(rnd() * c.length); s = c.slice(k).concat(c.slice(0, k + 1)); } if (rnd() < 0.5) s = s.slice().reverse();
      const d = wob(tf(s, 100 * (0.8 + rnd() * 0.4), 100 * (0.8 + rnd() * 0.4), (rnd() - 0.5) * 0.35), 12); if (P.markRight(d, name)) ok++; if (Object.keys(P.SHAPES).some(m => m !== name && P.markRight(d, m))) other++; }
    assert.ok(ok >= 196, name + ' read right ' + ok + ' of 200'); assert.equal(other, 0, name + ' never read as another shape'); }
  for (let n = 0; n < 300; n++) { const pts = Array.from({ length: 30 }, () => [rnd() * 100, rnd() * 100]); assert.ok(!Object.keys(P.SHAPES).some(m => P.markRight(pts, m)), 'scribble ' + n); }
  assert.ok(!P.markRight([[0, 0], [50, 50]], ''), 'no mark known, nothing is right'); assert.equal(P.readMark([[1, 1]]), null);
});
