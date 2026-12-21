// SpyGame, one day as a spy: the rules. No screen in here. Runs in the browser and in Node (for tests).
// Everything is kept on the phone. No position is ever stored here.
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

// ---------- the orders and the scratch-off pad ----------
const ORDERS = [
  ['COPY THE WIRE', 'THEN DROP'], ['LANTERN NEEDS', 'YOUR PACKAGE'], ['READ THE INTERCEPT', 'MOVE BY DUSK'], ['TRUST NO DRONE', 'DROP TODAY'],
  ['THE WIRE IS HOT', 'DROP FAST'], ['STAY QUIET', 'FILE THE DROP'], ['NEW PAD WAITS', 'AT THE DROP'], ['EYES ON YOU', 'KEEP MOVING']
].map(p => p.join(' '));
function makePad(seed, text) { // 100 cells of letters. The message's letters sit in random cells, the rest are noise
  const r = dice('pad' + seed), cells = Array.from({ length: 100 }, () => String.fromCharCode(65 + Math.floor(r() * 26))), free = [...Array(100).keys()];
  for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [free[i], free[j]] = [free[j], free[i]]; }
  const words = text.split(' '), order = [];
  for (const w of words) for (const c of w) { const k = free.pop(); cells[k] = c; order.push(k); }
  return { text, words: words.map(w => w.length), cells, order };
}
const DIGIT = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
function script(pad) { // what the station says, in order. Each number is read twice, the way real stations did
  const out = [{ tune: 1 }, { say: 'Attention. ' + CALL + '. ' + CALL + '.' }]; let i = 0;
  pad.words.forEach((n, w) => { if (w) out.push({ tone: 1 }); for (let j = 0; j < n; j++, i++) { const c = pad.order[i], s = DIGIT[Math.floor(c / 10)] + ' ' + DIGIT[c % 10]; out.push({ say: s + '.  ' + s + '.', cell: c }); } });
  out.push({ say: 'End of message.' }, { tune: 1 }); return out;
}
function scratch(st, cell) { // returns 'hit', 'miss' or null when already scratched
  const o = st.day.orders; if (o.scratched.includes(cell)) return null; o.scratched.push(cell);
  if (o.pad.order.includes(cell)) return 'hit'; o.wrong++; return 'miss';
}
const decoded = o => o.pad.order.map(c => o.scratched.includes(c));

// ---------- when the station is on air ----------
function onAir(st, now) { // 'live', 'repeat' or null, and the next start
  const at = h => { const d = new Date(now); d.setHours(Math.floor(h), Math.round(h % 1 * 60), 0, 0); return d.getTime(); };
  const times = [[at(st.station), 'live'], [at(st.station + REPEAT), 'repeat']];
  for (const [t, kind] of times) if (now >= t && now < t + WINDOW * 60000) return { kind, ends: t + WINDOW * 60000 };
  const next = times.find(([t]) => t > now); return { kind: null, next: next ? next[0] : null };
}

// ---------- the agent ----------
const CONTACTS = ['WREN', 'MOTH', 'BISHOP', 'LARK', 'TINKER'], HOUSES = ['the laundromat flat', 'the old print shop', 'the boathouse'];
function fresh(station) { return { v: 1, station, money: 20, heat: 0, skill: 0, op: 0, days: 0, pad: true, contacts: CONTACTS.slice(0, 3), houses: HOUSES.slice(0, 2), day: null, last: null }; }
const level = st => Math.min(5, 2 + Math.floor(st.skill)); // SIGNAL.EXE level for the desk job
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
function startDay(st, key) { // the morning: a report, today's orders and pad
  const night = report(st, key), pad = makePad(key, pick(dice('orders' + key), ORDERS));
  for (const e of night) { st.money = Math.max(0, st.money + e.money); st.heat = Math.max(0, st.heat + e.heat); st.op = Math.max(0, st.op + (e.op || 0)); }
  st.day = { key, phase: st.pad ? 'orders' : 'nopad', night, orders: { pad, scratched: [], wrong: 0, done: false, live: false }, desk: null, drop: null, earned: 0 };
  st.pad = false; return st.day;
}
function newPad(st) { if (st.day.phase !== 'nopad' || st.money < 10) return false; st.money -= 10; st.day.phase = 'orders'; return true; } // HQ sends a replacement, at a price
function finishOrders(st, kind) { const o = st.day.orders; o.done = true; o.live = kind === 'live' && decoded(o).every(Boolean); st.day.phase = 'desk'; }
function missOrders(st) { const o = st.day.orders; o.done = true; o.missed = true; st.day.phase = 'desk'; }
function deskDone(st, res) { // res from SIGNAL.EXE: got, of, traced
  const strong = res.got >= 4 && !res.traced; st.day.desk = { ...res, strong }; st.day.phase = 'field';
  if (res.got === res.of) st.skill += 0.5; else if (res.got >= 4) st.skill += 0.25;
  if (res.traced) st.heat += 2; else st.heat = Math.max(0, st.heat - 1); // desk work cools you off
}
function dropDone(st, res) { st.day.drop = res; st.pad = true; st.day.phase = 'evening'; } // tomorrow's pad was waiting at the drop
function evening(st) { // the day's results. Call once
  const d = st.day; if (d.phase === 'done') return d.result; let pay = 0, op = 0;
  if (d.desk) pay += d.desk.strong ? 10 : 4;
  if (d.drop) { pay += d.desk && d.desk.strong ? 20 : 10; op += 8; } else if (d.desk) op += 3;
  if (d.orders.live) pay += 5;
  st.money += pay; st.op = Math.min(100, st.op + op); st.days++; st.last = { key: d.key, drop: !!d.drop };
  const hint = st.op >= 100 ? 'Operation Lantern is complete. The Council will remember your name.' : pick(dice('hint' + d.key), ['The Council is watching the Lantern closely. A clean week would be noticed.', 'Word is the enemy is moving agents into your area. Keep your heat low.', 'Tomorrow\'s broadcast may carry more than orders. Listen closely.', 'Your contacts talk about a shipment through the old rail yard.']);
  d.result = { pay, op, hint, heat: st.heat }; d.phase = 'done'; return d.result;
}
return { KEY, CALL, WINDOW, REPEAT, ORDERS, dateKey, hash, dice, sunAlt, daylight, makePad, script, scratch, decoded, onAir, fresh, level, report, startDay, newPad, finishOrders, missOrders, deskDone, dropDone, evening };
});
