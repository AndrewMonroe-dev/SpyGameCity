// Plays one whole spy day in headless Edge, in test mode: setup, the two stations, SIGNAL.EXE job, the watched dead drop in DeWitt, evening, next days.
// node tools/shoot-day.js      pictures go to shots/day      BASE=https://... node tools/shoot-day.js   to check the live address
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('C:/Dev/AccountAtlas/node_modules/playwright-core');
const P = require('../live-drop.js');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'shots', 'day'); fs.mkdirSync(OUT, { recursive: true });
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.wav': 'audio/wav' };
const srv = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!p.startsWith(ROOT) || !fs.existsSync(p)) { r.writeHead(204); return r.end(); }
  r.writeHead(200, { 'content-type': TYPE[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r);
});
const checks = [], ok = (n, c, d) => { checks.push(!!c); console.log(c ? 'PASS' : 'FAIL', n, d === undefined ? '' : d); };
(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const BASE = process.env.BASE || `http://127.0.0.1:${srv.address().port}/`, HOST = new URL(BASE).hostname;
  const br = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), p = await ctx.newPage();
  const errs = [], hosts = new Set(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('request', q => { if (/^http/.test(q.url())) hosts.add(new URL(q.url()).hostname); }); p.on('dialog', d => d.accept()); p.on('response', r => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url()); });
  const shot = (n, full = true) => p.screenshot({ path: path.join(OUT, n + '.png'), fullPage: full }), until = (fn, a, ms) => p.waitForFunction(fn, a, { timeout: ms || 20000 }).then(() => true, () => false), sleep = ms => p.waitForTimeout(ms);
  const fits = async n => ok(n + ' fits a phone, no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const DAY = BASE + 'day/?fast&test', st = () => p.evaluate(() => __t.st());
  const orders = async (honest) => { // listen to both stations, trust one
    await p.tap('#tune'); ok('radio opens', await p.locator('#radio').isVisible()); await fits('radio');
    ok('the voice clips load and both stations play', await until(() => { const r = __t.radio(); return r && r.clips === 14 && r.lines[0] > 50 && r.lines[1] > 50; }));
    const s = await st(); ok('the partner\'s group is shown on the radio', (await p.textContent('#hint')).includes(s.day.orders.proof.split('').join(' ')));
    await p.tap('#caption'); await p.tap('#pB'); ok('switching to B', await p.getAttribute('#pB', 'aria-pressed') === 'true' && /STATION B/.test(await p.textContent('#trust')));
    ok('captions follow the station', await until(() => document.getElementById('cap').textContent.length > 0, null, 12000), await p.textContent('#cap')); await shot('2-radio');
    const pickIt = honest ? s.day.orders.real : 1 - s.day.orders.real; await p.tap(pickIt ? '#pB' : '#pA'); await p.tap('#trust');
    ok('trusting goes back to HQ with the desk job open', await p.locator('#hq').isVisible() && await p.textContent('#tDesk') === 'READY');
    ok('orders card names the station and the mark', (await p.textContent('#tOrders')) === 'STATION ' + 'AB'[pickIt] && (await p.textContent('#orders')).includes('CHALK A ' + (honest ? s.day.orders.mark : s.day.orders.fakeMark)));
  };
  const deskJob = async () => { // SIGNAL.EXE, opened upright like from HQ, then turned sideways
    const href = await p.getAttribute('#desk a', 'href'); ok('desk job opens SIGNAL.EXE', /signal\/\?job=2&fast&day=T/.test(href), href);
    await p.goto(new URL(href, p.url()).href + '&test'); await sleep(400); await p.setViewportSize({ width: 844, height: 390 });
    await until(() => window.__t && __t.game() && __t.game().phase === 'play'); await sleep(500);
    const fit = await p.evaluate(() => { const c = document.getElementById('scope'), b = c.getBoundingClientRect(); return { w: c.width, h: c.height, bw: b.width, bh: b.height, r: Math.min(devicePixelRatio, 2) }; });
    ok('SIGNAL.EXE screen is not stretched after turning the phone', Math.abs(fit.w - fit.bw * fit.r) <= 2 && Math.abs(fit.h - fit.bh * fit.r) <= 2, JSON.stringify(fit)); await p.screenshot({ path: path.join(OUT, '3-signal-sideways.png') });
    for (let i = 0; i < 6; i++) { const c = await p.evaluate(() => { const g = __t.game(); g.dial = g.want.slice(); return g.code[g.got]; }); const i2 = await p.evaluate(c => __t.game().keys.indexOf(c), c); await p.locator('#keys button').nth(i2).tap(); }
    ok('the job ends with RETURN TO HQ only', await until(() => !document.getElementById('hq').hidden));
    await p.setViewportSize({ width: 390, height: 844 }); await p.goto(DAY); await until(() => document.getElementById('tField').textContent === 'READY');
  };
  const goDrop = async (extra) => { const drop = await p.getAttribute('#field a', 'href'); await p.goto(new URL(drop, p.url()).href + (extra || '') + '&test'); await p.click('text=DEWITT');
    ok('a public drop spot is picked', await until(() => window.__t && __t.drop().spot, null, 90000)); return drop; };
  const stepTo = async (path, wait = 45) => { for (const [x, z] of path) { await p.evaluate(([x, z]) => __t.put(x, z), [x, z]); await sleep(wait); } };
  const leg = (a, b, n) => Array.from({ length: n }, (_, i) => [a[0] + (b[0] - a[0]) * (i + 1) / n, a[1] + (b[1] - a[1]) * (i + 1) / n]);
  try {
    await p.goto(DAY); ok('a new agent sees the setup', await p.locator('#setup').isVisible()); await fits('setup'); await shot('0-setup');
    await p.selectOption('#station', '9'); await p.tap('#begin'); ok('HQ after BEGIN', await p.locator('#hq').isVisible() && /Welcome/.test(await p.textContent('#night')));
    const s0 = await st(); ok('a partner text arrives with the group and the sign-off', (await p.textContent('#texts')).includes(s0.day.orders.proof.split('').join(' ')) && (await p.textContent('#texts')).includes(s0.day.orders.sign));
    ok('orders on air in test mode', await p.textContent('#tOrders') === 'ON AIR'); await fits('HQ'); await shot('1-hq');
    await orders(true); await deskJob();
    ok('strong lead, skill up, field open', await p.textContent('#tDesk') === 'STRONG LEAD' && (await st()).skill === 0.5 && await p.textContent('#tField') === 'READY');
    // day one: a tail forced on, lost with two right-angle turns, the change of plan ignored, the right mark drawn by finger
    const drop = await goDrop('&trap=0'); const plan = await p.evaluate(() => __t.plan); ok('the plan reaches the field', plan.strong && plan.mark && plan.sign, JSON.stringify(plan));
    const d1 = await p.evaluate(() => __t.drop()); console.log('spot', d1.spot.n, Math.round(d1.spot.x), Math.round(d1.spot.z), 'tail', d1.tail.on);
    const stripH = await p.evaluate(() => document.getElementById('drop').getBoundingClientRect().height); ok('the drop strip is slim', stripH > 0 && stripH < 40, Math.round(stripH) + ' px'); await shot('4-drop-strip', false);
    const me = (await p.evaluate(() => __t.state().me)), A = [me.x, me.z], B = [me.x, me.z - 60], C = [me.x + 30, me.z - 60], E = [me.x + 30, me.z - 30];
    await stepTo(leg(A, B, 30)); await stepTo(leg(B, C, 15)); await stepTo(leg(C, E, 15)); const t1 = (await p.evaluate(() => __t.drop())).tail;
    ok(d1.tail.on ? 'two right-angle turns lose the tail' : 'no tail today, turns change nothing', d1.tail.on ? t1.lost && t1.turns === 2 : !t1.on, JSON.stringify({ ...t1, fig: !!t1.fig }));
    if (d1.tail.on) ok('the tail warning came as a text', (await p.evaluate(() => __t.drop().texts)).some(t => /grey coat/i.test(t.body)));
    await stepTo(leg(E, [d1.spot.x, d1.spot.z], 25), 30); ok('the change of plan arrives near the spot', await until(() => __t.drop().sms.includes('Change of plan'), null, 8000) || !(await p.evaluate(() => __t.drop().change)), await p.evaluate(() => __t.drop().sms));
    await shot('5-change-of-plan', false); if (await p.evaluate(() => __t.smsButtons().length)) await p.click('#sms >> text=IGNORE IT');
    ok('holding still opens the chalk mark', await until(() => __t.drop().marking, null, 30000)); await shot('6-mark', false);
    const box = await p.locator('#chalk').boundingBox(), shape = P.SHAPES[plan.mark], pts = P.resample(shape, 40).map(([x, y]) => [box.x + box.width / 2 + x * box.width * 0.33, box.y + box.height / 2 + y * box.height * 0.33]);
    await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q); await p.mouse.up(); await p.click('#mDone');
    const res1 = JSON.parse(await p.evaluate(() => localStorage.getItem('spyday.drop'))); ok('a finger-drawn mark is read right', res1 && res1.mark === 'right' && !res1.blown, JSON.stringify(res1 && { ...res1, texts: res1.texts.length }));
    ok('a handful of texts on the walk, not a flood', res1 && res1.texts.length >= 1 && res1.texts.length <= 5, res1 && res1.texts.map(t => t.body.slice(0, 30)).join(' | ')); ok('the result names a place, never a position', res1 && !('x' in res1) && !('lat' in res1)); ok('return to HQ', /RETURN TO HQ/.test(await p.textContent('#drop')));
    await p.goto(DAY); await until(() => document.getElementById('tEve').textContent === 'DAY OVER');
    const s1 = await st(); ok('evening: paid, key back, texts from the field in the inbox', s1.day.phase === 'done' && s1.pad && s1.day.result.pay >= 21 && s1.day.texts.length >= 3, JSON.stringify(s1.day.result)); await shot('7-evening');
    // day two: fooled by their station, the tail cannot be shaken in time, holding with it blows the drop
    await p.tap('#nextDay'); ok('next day: new orders and a report', await p.textContent('#tOrders') === 'ON AIR' && !/Welcome/.test(await p.textContent('#night')));
    await orders(false); await p.evaluate(() => { localStorage.setItem('spyday.signal', JSON.stringify({ day: __t.st().day.key, level: 2, got: 4, of: 6, traced: true })); __t.sync(); });
    ok('weak lead and heat when traced', await p.textContent('#tDesk') === 'WEAK LEAD' && (await st()).heat >= 2);
    await goDrop(); const d2 = await p.evaluate(() => __t.drop()); ok('their orders put a tail on you that needs three turns', d2.tail.on && d2.tail.need === 3);
    const m2 = await p.evaluate(() => __t.state().me); await stepTo(leg([m2.x, m2.z], [m2.x, m2.z - 60], 30)); await stepTo(leg([m2.x, m2.z - 60], [d2.spot.x, d2.spot.z], 30), 30);
    ok('holding with the tail on you blows the drop', await until(() => __t.drop().finished, null, 15000) && (await p.evaluate(() => __t.drop().blown)) === 'tail'); await shot('8-blown', false);
    await p.goto(DAY); await until(() => document.getElementById('tEve').textContent === 'DAY OVER'); const s2 = await st();
    ok('a blown drop: no key, a contact gone, the field card says so', !s2.pad && s2.contacts.length === 2 && await p.textContent('#tField') === 'BLOWN');
    // day three: no key
    await p.tap('#nextDay'); ok('no key means unreadable orders', await p.textContent('#tOrders') === 'NO KEY'); const m = (await st()).money;
    await p.tap('#buyPad'); ok('a replacement key costs 10', (await st()).money === m - 10 && await p.textContent('#tOrders') === 'ON AIR');
    await p.tap('#wipe'); ok('wipe returns to setup', await p.locator('#setup').isVisible() && !(await p.evaluate(() => localStorage.getItem('spyday.test'))));
    // the normal pages are unchanged without the switches
    await p.goto(BASE + 'live.html?test'); ok('live view without ?drop shows no drop panel', !(await p.locator('#drop').isVisible()) && !(await p.locator('#sms').isVisible()));
    await p.goto(BASE + 'signal/'); ok('SIGNAL.EXE without ?job opens its menu', await p.locator('#menu').isVisible());
  } catch (e) { ok('run finished', false, e.stack); }
  ok('no page errors', !errs.length, errs.slice(0, 5).join(' | ')); ok('talks only to the page and the map server', [...hosts].every(h => h === HOST || h === 'tiles.openfreemap.org'), [...hosts].join(', '));
  console.log(checks.filter(Boolean).length + ' of ' + checks.length); await br.close(); srv.close();
})();
