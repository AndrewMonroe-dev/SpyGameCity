// SpyGame, one day as a spy: the rules. No screen in here. Runs in the browser and in Node (for tests).
// Everything is kept on the phone. No position is ever stored here.
// Version 2 (2026-12-21): every part of the day has someone watching or fooling you. Two stations broadcast, one is the enemy's.
(function (root, make) { const m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else root.SpyDay = m; })(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const KEY = 'spyday', CALL = 'GRANITE SEVEN', WINDOW = 30, REPEAT = 4; // minutes a broadcast stays on air, hours until it repeats
const pad2 = n => String(n).padStart(2, '0');
const dateKey = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function dice(seed) { let a = hash(seed); return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (r, list) => list[Math.floor(r() * list.length)];

// ---------- the sun, so field jobs only run in daylight (degrees above the horizon) ----------
function sunAlt(lat, lon, date) {
  const R = Math.PI / 180, d = date.getTime() / 86400000 - 10957.5, g = (357.529 + 0.98560028 * d) * R, q = 280.459 + 0.98564736 * d, L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * R, e = (23.439 - 0.00000036 * d) * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L)), gmst = (18.697374558 + 24.06570982441908 * d) % 24, ha = ((gmst * 15 + lon) * R - ra);
  return Math.asin(Math.sin(lat * R) * Math.sin(dec) + Math.cos(lat * R) * Math.cos(dec) * Math.cos(ha)) / R;
}
const daylight = (lat, lon, date) => sunAlt(lat, lon, date) > -0.833;

// ---------- the morning: two stations, one real, one the enemy's copy ----------
const ORDERS = ['DROP TODAY', 'LANTERN NEEDS YOUR PACKAGE', 'MOVE BY DUSK', 'TRUST NO DRONE', 'THE WIRE IS HOT', 'STAY QUIET AND DROP', 'EYES ON YOU KEEP MOVING', 'THE COUNCIL IS WAITING'];
const MARKS = ['CIRCLE', 'TRIANGLE', 'SQUARE', 'ZIGZAG'];
const SIGNS = ['THE RAIN IS EARLY', 'GREY GULLS', 'MIND THE KETTLE', 'COLD TEA', 'SLOW CLOCKS', 'NORTH WINDOW', 'PAPER BOATS', 'AN EMPTY CHAIR'];
const GROUPS = 5, DIGITS = 5;
const groupOf = r => Array.from({ length: DIGITS }, () => Math.floor(r() * 10)).join('');
function makeOrders(key, contacts) { // everything the morning needs, the same for the same day
  const r = dice('orders' + key), real = r() < 0.5 ? 0 : 1, at = Math.floor(r() * GROUPS), proof = groupOf(r);
  let near = proof.split(''); const j = Math.floor(r() * DIGITS); near[j] = String((+near[j] + 1 + Math.floor(r() * 9)) % 10); near = near.join(''); // the copy is one digit off
  const stations = [0, 1].map(() => Array.from({ length: GROUPS }, () => groupOf(r)));
  stations[real][at] = proof; stations[1 - real][at] = near;
  const mark = pick(r, MARKS), fakeMark = pick(r, MARKS.filter(m => m !== mark)), sign = pick(r, SIGNS), fakeSign = pick(r, SIGNS.filter(s => s !== sign)), text = pick(r, ORDERS);
  const from = contacts[Math.floor(r() * contacts.length)] || 'HANDLER';
  return { stations, real, proof, at, mark, fakeMark, sign, fakeSign, text, from, trusted: null, done: false, live: false, missed: false };
}
function script(o, s) { // what station s says, in order: tune, call, the groups, repeat, the groups, end
  const out = [{ tune: 1 }, { say: 'att' }, { say: 'call' }, { say: 'call' }, { gap: 1 }], groups = o.stations[s];
  for (let pass = 0; pass < 2; pass++) { if (pass) out.push({ say: 'rep' }, { gap: 1 }); groups.forEach((g, i) => { for (const d of g) out.push({ say: d, group: i }); out.push({ gap: 1 }); }); }
  out.push({ say: 'end' }); return out;
}
const ordersText = o => (o.trusted === o.real ? o.text + '. CHALK A ' + o.mark : o.text + '. CHALK A ' + o.fakeMark); // what your key turns the groups into
const fooled = o => o.trusted !== null && o.trusted !== o.real;

// ---------- when the station is on air ----------
function onAir(st, now) { // 'live', 'repeat' or null, and the next start
  const at = h => { const d = new Date(now); d.setHours(Math.floor(h), Math.round(h % 1 * 60), 0, 0); return d.getTime(); };
  const times = [[at(st.station), 'live'], [at(st.station + REPEAT), 'repeat']];
  for (const [t, kind] of times) if (now >= t && now < t + WINDOW * 60000) return { kind, ends: t + WINDOW * 60000 };
  const next = times.find(([t]) => t > now); return { kind: null, next: next ? next[0] : null };
}

// ---------- the agent ----------
const CONTACTS = ['WREN', 'MOTH', 'BISHOP', 'LARK', 'TINKER'], HOUSES = ['the laundromat flat', 'the old print shop', 'the boathouse'];
function fresh(station) { return { v: 2, station, money: 20, heat: 0, skill: 0, op: 0, days: 0, pad: true, contacts: CONTACTS.slice(0, 3), houses: HOUSES.slice(0, 2), day: null, last: null }; }
const level = st => Math.min(5, 2 + Math.floor(st.skill)); // SIGNAL.EXE level for the desk job
function text(st, from, body, urgent) { st.day.texts.push({ from, body, urgent: !!urgent, n: st.day.texts.length }); }
function report(st, key) { // what happened to your network overnight. Your character is never touched
  if (!st.days) return [{ text: 'Welcome to the Granite Shield, agent. Your handler has left you a network: safehouses at ' + st.houses.join(' and ') + ', contacts ' + st.contacts.join(', ') + '.', money: 0, heat: 0 }];
  const r = dice('night' + key), out = [], c = pick(r, st.contacts), h = pick(r, st.houses), roll = r() + st.heat * 0.08;
  if (roll > 0.85) out.push({ text: 'Enemy agents raided ' + h + ' overnight. Replacing what they took cost you.', money: -8, heat: 0 });
  else if (roll > 0.6) out.push({ text: 'Someone has been watching ' + h + '. Lie low and the heat will pass.', money: 0, heat: 1 });
  else if (roll > 0.4) out.push({ text: 'Your contact ' + c + ' went quiet last night. No word yet.', money: 0, heat: 0 });
  else if (roll > 0.2) out.push({ text: c + ' left a tip in ' + h + ': a payment from a grateful source.', money: 5, heat: 0 });
  else out.push({ text: 'A quiet night. Your network held.', money: 0, heat: -1 });
  if (st.last && !st.last.drop) out.push({ text: 'Yesterday\'s drop was never made. The Lantern operation slipped back.', money: 0, heat: 0, op: -3 });
  return out;
}
function startDay(st, key) { // the morning: a report, two stations and a text from a partner
  if (!st.contacts.length) st.contacts = [CONTACTS.find(c => !st.lost || !st.lost.includes(c)) || 'WREN']; // HQ never leaves you alone
  const night = report(st, key), orders = makeOrders(key, st.contacts);
  for (const e of night) { st.money = Math.max(0, st.money + e.money); st.heat = Math.max(0, st.heat + e.heat); st.op = Math.max(0, st.op + (e.op || 0)); }
  st.day = { key, phase: st.pad ? 'orders' : 'nopad', night, orders, texts: [], desk: null, drop: null, earned: 0 };
  text(st, orders.from, 'Two stations on our band this morning. One is theirs, copying ours. Ours carries ' + orders.proof.split('').join(' ') + '. Today we sign off with ' + orders.sign + '. Anything without it is not from us.', true);
  st.pad = false; return st.day;
}
function newPad(st) { if (st.day.phase !== 'nopad' || st.money < 10) return false; st.money -= 10; st.day.phase = 'orders'; return true; } // HQ sends a replacement key, at a price
function trust(st, s, kind) { const o = st.day.orders; o.trusted = s; o.done = true; o.live = kind === 'live'; st.day.phase = 'desk'; }
function missOrders(st) { const o = st.day.orders; o.done = true; o.missed = true; st.day.phase = 'desk'; }
function deskDone(st, res) { // res from SIGNAL.EXE: got, of, traced. A strong lead shows you the drones in the field
  const strong = res.got >= 4 && !res.traced; st.day.desk = { ...res, strong }; st.day.phase = 'field';
  if (res.got === res.of) st.skill += 0.5; else if (res.got >= 4) st.skill += 0.25;
  if (res.traced) st.heat += 2; else st.heat = Math.max(0, st.heat - 1); // desk work cools you off
  text(st, 'HANDLER', strong ? 'Good read. The intercept says NUA is sweeping near your drop, and they have a watcher out. You will see how far the drones are.' : 'Not enough to read the threat. You go in blind on the drones today.');
}
function fieldPlan(st) { // what the live view needs to run the drop. Kept in the address, nothing about your position
  const o = st.day.orders, f = fooled(o) || o.missed;
  return { sign: o.sign, fakeSign: o.fakeSign, mark: o.missed ? '' : o.trusted === o.real ? o.mark : o.fakeMark, trap: f ? 1 : 0, strong: st.day.desk && st.day.desk.strong ? 1 : 0, from: st.contacts.join(','), heat: st.heat };
}
function dropDone(st, res) { // res from the live view: blown, tail, spoof, mark, seen, name, texts
  st.day.drop = res; st.day.phase = 'evening'; for (const t of res.texts || []) text(st, t.from, t.body, t.urgent);
}
function evening(st) { // the day's results. Call once
  const d = st.day; if (d.phase === 'done') return d.result; let pay = 0, op = 0, heat = 0; const r = d.drop, o = d.orders, lines = [];
  if (d.desk) pay += d.desk.strong ? 10 : 4;
  if (o.live && o.trusted === o.real) pay += 5;
  if (fooled(o)) lines.push('The station you trusted this morning was the enemy\'s. Their orders sent you out with the wrong mark.');
  if (r && r.blown) {
    const lost = st.contacts.length > 1 ? st.contacts[st.contacts.length - 1] : null; if (lost) { st.contacts = st.contacts.filter(c => c !== lost); st.lost = (st.lost || []).concat(lost); }
    heat += 3; op -= 2; st.pad = false;
    lines.push({ tail: 'You led your tail straight to the drop.', drone: 'NUA drones logged you at the drop twice.', spoof: 'The text you followed was theirs. They were waiting at the new spot.' }[r.blown] + ' The package is gone' + (lost ? ', and ' + lost + ' has gone dark to protect the network.' : '.') + ' No key for tomorrow.');
  } else if (r) {
    let p = d.desk && d.desk.strong ? 20 : 12; op += 8; st.pad = true;
    if (r.mark !== 'right') { p = Math.round(p / 2); op -= 5; lines.push('Your handler never saw the right mark, so the package sat there half the day.'); }
    if (r.spoof === 'real-ignored') { p = Math.round(p / 2); lines.push('The change of plan was real. Your handler waited at the new spot and had to double back.'); }
    if (r.spoof === 'fake-ignored') lines.push('You ignored the fake text. Good. It was them.');
    if (r.tail === 'shaken') { p += 5; lines.push('You lost the tail cleanly. Bonus for clean work.'); }
    heat += r.seen || 0; pay += p;
  } else if (d.desk) op += 3;
  st.money += pay; st.heat = Math.max(0, st.heat + heat); st.op = Math.max(0, Math.min(100, st.op + op)); st.days++; st.last = { key: d.key, drop: !!(r && !r.blown) };
  const hint = st.op >= 100 ? 'Operation Lantern is complete. The Council will remember your name.' : pick(dice('hint' + d.key), ['The Council is watching the Lantern closely. A clean week would be noticed.', 'Word is the enemy is moving agents into your area. Keep your heat low.', 'Tomorrow they may copy our station again. Listen closely.', 'Your contacts talk about a shipment through the old rail yard.']);
  for (const l of lines) text(st, 'HANDLER', l);
  d.result = { pay, op, hint, heat: st.heat, lines }; d.phase = 'done'; return d.result;
}
return { KEY, CALL, WINDOW, REPEAT, ORDERS, MARKS, SIGNS, GROUPS, DIGITS, dateKey, hash, dice, sunAlt, daylight, makeOrders, script, ordersText, fooled, onAir, fresh, level, report, startDay, newPad, trust, missOrders, deskDone, fieldPlan, dropDone, evening };
});
