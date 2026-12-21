// Plays one whole spy day in headless Edge, in test mode: setup, radio, scratch-off pad, SIGNAL.EXE job, dead drop in DeWitt, evening, next days.
// node tools/shoot-day.js      pictures go to shots/day
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('C:/Dev/AccountAtlas/node_modules/playwright-core');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'shots', 'day'); fs.mkdirSync(OUT, { recursive: true });
const TYPE = { '.html': 'text/html', '.js': 'text/javascript' };
const srv = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!p.startsWith(ROOT) || !fs.existsSync(p)) { r.writeHead(204); return r.end(); }
  r.writeHead(200, { 'content-type': TYPE[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r);
});
const checks = [], ok = (n, c, d) => { checks.push(!!c); console.log(c ? 'PASS' : 'FAIL', n, d === undefined ? '' : d); };
(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const BASE = `http://127.0.0.1:${srv.address().port}/`;
  const br = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), p = await ctx.newPage();
  const errs = [], hosts = new Set(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('request', q => { if (/^http/.test(q.url())) hosts.add(new URL(q.url()).hostname); }); p.on('dialog', d => d.accept());
  const shot = n => p.screenshot({ path: path.join(OUT, n + '.png'), fullPage: true }), until = (fn, a, ms) => p.waitForFunction(fn, a, { timeout: ms || 20000 }).then(() => true, () => false);
  const fits = async n => ok(n + ' fits a phone, no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const DAY = BASE + 'day/?fast&test', st = () => p.evaluate(() => __t.st());
  const orders = async (wrong) => { // tune in, listen, scratch, burn
    await p.tap('#tune'); ok('radio opens', await p.locator('#radio').isVisible()); await fits('radio');
    await p.evaluate(() => { __t.T.quick = true; __t.setTune(__t.target()); }); ok('tuning in starts the broadcast', await until(() => __t.playing() === 'over'));
    const s = await st(), order = s.day.orders.pad.order; let first = order[0];
    { const b = await p.locator('#coat').boundingBox(), px = b.width / 10, x = b.x + (first % 10) * px, y = b.y + Math.floor(first / 10) * px; await p.mouse.move(x + px * 0.2, y + px * 0.3); await p.mouse.down(); for (let i = 0; i < 8; i++) await p.mouse.move(x + px * (i % 2 ? 0.8 : 0.2), y + px * (0.3 + i * 0.05)); await p.mouse.up(); }
    ok('rubbing a cell with a finger opens it', (await st()).day.orders.scratched.includes(first));
    if (wrong) { const w = [...Array(100).keys()].find(k => !order.includes(k)); await p.evaluate(k => __t.scratchCell(k), w); }
    for (const k of order) await p.evaluate(k => __t.scratchCell(k), k);
    ok('the message is complete', await p.locator('#burn').isVisible() && (await p.textContent('#msg')).replace(/\s/g, '') === s.day.orders.pad.text.replace(/ /g, ''), s.day.orders.pad.text); await shot('2-pad' + (wrong ? '-wrong' : ''));
    await p.tap('#burn'); ok('burning goes back to HQ with the desk job open', await p.locator('#hq').isVisible() && await p.textContent('#tDesk') === 'READY');
  };
  try {
    await p.goto(DAY); ok('a new agent sees the setup', await p.locator('#setup').isVisible()); await fits('setup'); await shot('0-setup');
    await p.selectOption('#station', '9'); await p.tap('#begin'); ok('HQ after BEGIN', await p.locator('#hq').isVisible() && /Welcome/.test(await p.textContent('#night'))); ok('station time kept', (await st()).station === 9);
    ok('orders on air in test mode', await p.textContent('#tOrders') === 'ON AIR'); await fits('HQ'); await shot('1-hq');
    await orders(true); ok('a wrong cell is counted', (await st()).day.orders.wrong === 1);
    // desk job in SIGNAL.EXE
    const href = await p.getAttribute('#desk a', 'href'); ok('desk job opens SIGNAL.EXE at level 2', /signal\/\?job=2&fast&day=T/.test(href), href);
    await p.setViewportSize({ width: 844, height: 390 }); await p.tap('#desk a').catch(() => p.goto(new URL(href, p.url()).href)); await p.waitForURL(/signal/);
    ok('the job starts straight in level 2, no menu button', await until(() => window.__t && __t.game() && __t.game().level === 1) || await until(() => document.getElementById('menu').hidden));
    await p.goto(p.url() + '&test'); await until(() => window.__t && __t.game() && __t.game().phase === 'play');
    const L = await p.evaluate(() => __t.game().level); ok('job level is 2', L === 1, L); ok('menu button hidden', !(await p.locator('#quit').isVisible()));
    for (let i = 0; i < 6; i++) { const c = await p.evaluate(() => { const g = __t.game(); g.dial = g.want.slice(); return g.code[g.got]; }); const i2 = await p.evaluate(c => __t.game().keys.indexOf(c), c); await p.locator('#keys button').nth(i2).tap(); }
    ok('the job ends with RETURN TO HQ only', await until(() => !document.getElementById('hq').hidden) && !(await p.locator('#again').isVisible()) && !(await p.locator('#onward').isVisible()));
    const sig = JSON.parse(await p.evaluate(() => localStorage.getItem('spyday.signal'))); ok('result handed to HQ', sig && sig.got === 6 && sig.level === 2 && /^T/.test(sig.day), JSON.stringify(sig)); await p.screenshot({ path: path.join(OUT, '3-signal-job.png') });
    await p.tap('#hq'); await p.waitForURL(/day\//); await p.setViewportSize({ width: 390, height: 844 }); if (!/test/.test(p.url())) await p.goto(DAY);
    await until(() => document.getElementById('tField').textContent === 'READY'); ok('strong lead, skill up, field open', await p.textContent('#tDesk') === 'STRONG LEAD' && (await st()).skill === 0.5 && await p.textContent('#tField') === 'READY');
    // the drop in the live view, DeWitt demo
    const drop = await p.getAttribute('#field a', 'href'); ok('drop link', /live\.html\?drop&fast&day=T/.test(drop), drop);
    await p.goto(new URL(drop, p.url()).href + '&test'); await p.click('text=DEWITT');
    ok('a public drop spot is picked', await until(() => window.__t && __t.drop().spot, null, 90000)); const sp = await p.evaluate(() => __t.drop()); console.log('spot', sp.spot.n, Math.round(sp.spot.x), Math.round(sp.spot.z), '|', sp.text);
    const saved = JSON.parse(await p.evaluate(() => localStorage.getItem('spyday.spot'))); ok('spot saved by name and place only', saved && Object.keys(saved).sort().join() === 'day,lat,lon,n', JSON.stringify(saved));
    await shot('4-drop-walk'); await p.evaluate(s => __t.put(s.x, s.z), sp.spot);
    ok('holding still at the spot makes the drop', await until(() => !!__t.drop().stored, null, 90000), (await p.evaluate(() => __t.drop().text))); await shot('5-drop-done');
    ok('return to HQ button', /RETURN TO HQ/.test(await p.textContent('#drop')));
    await p.goto(DAY); await until(() => document.getElementById('tEve').textContent === 'DAY OVER');
    const s1 = await st(); ok('evening pays 35 and the pad is back', s1.day.phase === 'done' && s1.day.result.pay === 35 && s1.pad && s1.money === 55 && s1.op === 8, JSON.stringify(s1.day.result)); ok('drop card names the place', (await p.textContent('#field')).includes(sp.spot.n)); await shot('6-evening');
    // day two: skip the drop
    await p.tap('#nextDay'); ok('next day: new orders and a report', await p.textContent('#tOrders') === 'ON AIR' && !/Welcome/.test(await p.textContent('#night')));
    await orders(false); await p.evaluate(() => { localStorage.setItem('spyday.signal', JSON.stringify({ day: __t.st().day.key, level: 2, got: 4, of: 6, traced: true })); __t.sync(); });
    ok('weak lead and heat when traced', await p.textContent('#tDesk') === 'WEAK LEAD' && (await st()).heat >= 2); await p.tap('#skip'); ok('skipping ends the day without a pad', await p.textContent('#tField') === 'SKIPPED' && !(await st()).pad);
    // day three: no pad
    await p.tap('#nextDay'); ok('no pad means unreadable orders', await p.textContent('#tOrders') === 'NO PAD'); await shot('7-nopad'); const m = (await st()).money;
    await p.tap('#buyPad'); ok('a replacement pad costs 10', (await st()).money === m - 10 && await p.textContent('#tOrders') === 'ON AIR');
    await p.tap('#wipe'); ok('wipe returns to setup', await p.locator('#setup').isVisible() && !(await p.evaluate(() => localStorage.getItem('spyday.test'))));
    // the normal pages are unchanged without the switches
    await p.goto(BASE + 'live.html?test'); ok('live view without ?drop shows no drop panel', !(await p.locator('#drop').isVisible()));
    await p.goto(BASE + 'signal/'); ok('SIGNAL.EXE without ?job opens its menu', await p.locator('#menu').isVisible());
  } catch (e) { ok('run finished', false, e.stack); }
  ok('no page errors', !errs.length, errs.slice(0, 5).join(' | ')); ok('talks only to the page and the map server', [...hosts].every(h => h === '127.0.0.1' || h === 'tiles.openfreemap.org'), [...hosts].join(', '));
  console.log(checks.filter(Boolean).length + ' of ' + checks.length); await br.close(); srv.close();
})();
