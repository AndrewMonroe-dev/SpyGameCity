// node --test tests/
const test = require('node:test'), assert = require('node:assert'), D = require('../day/day-core.js'), P = require('../live-drop.js');

test('the sun: day and night in DeWitt on the shortest day, and summer in Tokyo', () => {
  const at = (iso) => new Date(iso), dw = (iso) => D.daylight(42.8428, -84.5691, at(iso));
  assert.ok(dw('2026-12-21T17:00:00Z'), 'noon in Michigan'); assert.ok(!dw('2026-12-21T23:30:00Z'), '6:30 pm in Michigan is dark');
  assert.ok(!dw('2026-12-21T11:00:00Z'), '6 am in Michigan is dark'); assert.ok(dw('2026-12-21T13:30:00Z'), '8:30 am in Michigan is light');
  const noon = D.sunAlt(42.8428, -84.5691, at('2026-12-21T17:30:00Z')); assert.ok(noon > 22 && noon < 25, 'winter noon about 23.7 degrees: ' + noon);
  assert.ok(D.daylight(35.66, 139.7, at('2026-06-21T09:00:00Z')) && !D.daylight(35.66, 139.7, at('2026-06-21T12:00:00Z')), 'Tokyo 6 pm light, 9 pm dark in June');
});
test('a pad hides every letter of its message in its own cell, and the station reads them in order', () => {
  for (let s = 0; s < 300; s++) { const text = D.ORDERS[s % D.ORDERS.length], p = D.makePad('k' + s, text), letters = text.replace(/ /g, '');
    assert.equal(p.cells.length, 100); assert.equal(new Set(p.order).size, letters.length); assert.equal(p.order.map(k => p.cells[k]).join(''), letters);
    const sc = D.script(p), cells = sc.filter(i => i.cell !== undefined); assert.deepEqual(cells.map(i => i.cell), p.order); assert.equal(sc.filter(i => i.tone).length, p.words.length - 1);
    assert.ok(cells.every(i => i.say.split('.')[0] === i.say.split('.')[1].trim()), 'every number read twice'); }
  assert.equal(JSON.stringify(D.makePad('x', 'AB CD')), JSON.stringify(D.makePad('x', 'AB CD'))); assert.ok(D.ORDERS.every(t => t.replace(/ /g, '').length <= 30 && /^[A-Z ]+$/.test(t)));
});
test('the broadcast is on air at station time for 30 minutes, and repeats once four hours later', () => {
  const st = D.fresh(8), at = (h, m) => new Date(2026, 11, 21, h, m).getTime();
  assert.equal(D.onAir(st, at(7, 59)).kind, null); assert.equal(D.onAir(st, at(7, 59)).next, at(8, 0)); assert.equal(D.onAir(st, at(8, 0)).kind, 'live'); assert.equal(D.onAir(st, at(8, 29)).kind, 'live');
  assert.equal(D.onAir(st, at(8, 30)).next, at(12, 0)); assert.equal(D.onAir(st, at(12, 10)).kind, 'repeat'); assert.equal(D.onAir(st, at(13, 0)).next, null);
  assert.equal(D.onAir(D.fresh(7.5), at(7, 45)).kind, 'live');
});
test('a whole day: orders, desk job, drop, evening, then the next morning', () => {
  const st = D.fresh(8); let d = D.startDay(st, '2026-12-21'); assert.equal(d.phase, 'orders'); assert.match(d.night[0].text, /Welcome/); assert.equal(st.pad, false);
  for (const k of d.orders.pad.order) assert.equal(D.scratch(st, k), 'hit'); assert.equal(D.scratch(st, d.orders.pad.order[0]), null);
  const wrong = [...Array(100).keys()].find(k => !d.orders.pad.order.includes(k)); assert.equal(D.scratch(st, wrong), 'miss'); assert.equal(d.orders.wrong, 1);
  D.finishOrders(st, 'live'); assert.ok(d.orders.live); assert.equal(d.phase, 'desk'); assert.equal(D.level(st), 2);
  D.deskDone(st, { got: 6, of: 6, traced: false }); assert.ok(d.desk.strong); assert.equal(st.skill, 0.5); assert.equal(d.phase, 'field');
  D.dropDone(st, { name: 'Riverside Park' }); assert.ok(st.pad); const r = D.evening(st); assert.deepEqual([r.pay, r.op, st.money, st.days], [35, 8, 55, 1]); assert.equal(D.evening(st), r, 'only paid once');
  d = D.startDay(st, '2026-12-22'); assert.equal(d.phase, 'orders'); assert.ok(!/Welcome/.test(d.night[0].text));
});
test('skipping the drop: no pad tomorrow, the operation slips, and a replacement costs 10', () => {
  const st = D.fresh(8); D.startDay(st, '2026-12-21'); D.finishOrders(st, 'repeat'); D.deskDone(st, { got: 4, of: 6, traced: true }); assert.equal(st.heat, 2); const r = D.evening(st); assert.deepEqual([r.pay, r.op], [4, 3]);
  const d = D.startDay(st, '2026-12-22'); assert.equal(d.phase, 'nopad'); assert.ok(d.night.some(e => e.op === -3)); const m = st.money; assert.ok(D.newPad(st)); assert.equal(st.money, m - 10); assert.equal(d.phase, 'orders');
  st.money = 5; st.day.phase = 'nopad'; assert.ok(!D.newPad(st));
});
test('the overnight report only ever touches money and heat, never the character, and heat makes raids likelier', () => {
  const raids = heat => { let n = 0; for (let i = 0; i < 2000; i++) { const st = D.fresh(8); st.days = 3; st.heat = heat; if (D.report(st, 'day' + i).some(e => /raided/.test(e.text))) n++; } return n; };
  assert.ok(raids(5) > raids(0) * 2, raids(0) + ' vs ' + raids(5));
  for (let i = 0; i < 500; i++) { const st = D.fresh(8); st.days = 2; for (const e of D.report(st, 'k' + i)) assert.deepEqual(Object.keys(e).filter(k => !['text', 'money', 'heat', 'op'].includes(k)), []); }
});
test('drop spots: public, named, walking distance, never next to a school', () => {
  const me = { x: 0, z: 0 }, spots = [{ n: 'Too Close Park', x: 200, z: 0 }, { n: 'Library', x: 0, z: -500 }, { n: 'School Side Park', x: 400, z: 0 }, { n: 'Far Monument', x: 2000, z: 0 }], quiet = [{ x: 430, z: 10 }];
  assert.equal(P.choose(spots, quiet, me, 'd').n, 'Library'); assert.equal(P.choose([spots[0]], [], me, 'd').n, 'Too Close Park', 'wider ring when nothing is near'); assert.equal(P.choose([spots[3]], [], me, 'd'), null);
  const many = Array.from({ length: 40 }, (_, i) => ({ n: 'P' + i, x: 300 + i * 10, z: 0 })), a = P.choose(many, [], me, 'day1'); assert.equal(P.choose(many, [], me, 'day1'), a); assert.ok(new Set(['d1', 'd2', 'd3', 'd4', 'd5'].map(k => P.choose(many, [], me, k).n)).size > 1, 'a different spot on different days');
  assert.ok(P.isPublic({ class: 'park' }) && P.isPublic({ subclass: 'library' }) && !P.isPublic({ class: 'school' }) && !P.isPublic({ class: 'restaurant' }) && !P.isPublic({ class: 'place_of_worship' }));
  assert.equal(P.compass(0, -10), 'N'); assert.equal(P.compass(10, 0), 'E'); assert.equal(P.compass(-7, 7), 'SW');
});
test('holding still: ten seconds in the spot, paused by a drone, stopped by dark, reset by walking off', () => {
  const h = { t: 0, done: false }; assert.equal(P.hold(h, 1, false, false, false), 'walk'); for (let i = 0; i < 5; i++) assert.equal(P.hold(h, 1, true, false, false), 'hold');
  assert.equal(P.hold(h, 3, true, true, false), 'watched'); assert.equal(h.t, 5); assert.equal(P.hold(h, 1, true, false, true), 'dark'); assert.equal(h.t, 0);
  for (let i = 0; i < 9; i++) P.hold(h, 1, true, false, false); assert.equal(P.hold(h, 1, true, false, false), 'done'); assert.equal(P.hold(h, 1, false, false, false), 'done', 'once left, stays left');
  assert.equal(P.radius(0), 15); assert.equal(P.radius(8), 20); assert.equal(P.radius(70), 40);
});
