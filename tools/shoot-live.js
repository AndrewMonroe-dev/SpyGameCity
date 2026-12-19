// Drives live.html in headless Edge: demo places, then fake phone sensors and fake GPS.
// node tools/shoot-live.js      pictures go to shots/live
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('C:/Dev/AccountAtlas/node_modules/playwright-core');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'shots', 'live'); fs.mkdirSync(OUT, { recursive: true });
const TYPE = { '.html': 'text/html', '.js': 'text/javascript' };
const srv = http.createServer((q, r) => {
  const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(204); return r.end(); }
  r.writeHead(200, { 'content-type': TYPE[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r);
});
const RAD = Math.PI / 180, checks = [], ok = (n, c, d) => { checks.push(!!c); console.log(c ? 'PASS' : 'FAIL', n, d === undefined ? '' : d); };
// Independent answer: where the back camera points, straight from the W3C rotation Rz(a)Rx(b)Ry(g), as east, north, up
function truth(hdg, b, g) {
  const a = -hdg * RAD, B = b * RAD, G = g * RAD, x0 = -Math.sin(G), z0 = -Math.cos(G), y1 = -Math.sin(B) * z0, z1 = Math.cos(B) * z0;
  return [x0 * Math.cos(a) - y1 * Math.sin(a), x0 * Math.sin(a) + y1 * Math.cos(a), z1];
}
(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const URL0 = `http://127.0.0.1:${srv.address().port}/live.html?test`;
  const br = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = []; let home = null;
  const hosts = new Set(), open = async (opt, init, extra) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ...opt }), p = await ctx.newPage();
    if (init) await p.addInitScript(init);
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    p.on('request', q => { if (/^http/.test(q.url())) hosts.add(new URL(q.url()).hostname); }); await p.goto(URL0 + (extra || '')); return p;
  };
  const st = p => p.evaluate(() => window.__t.state());
  const until = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms || 20000 }).then(() => true, () => false);
  const settled = p => p.waitForFunction(() => { const s = window.__t.state(); return s.built > 0 && s.pending === 0 && s.tiles.every(t => t.endsWith('ready')) && /UPLINK/.test(document.getElementById('link').textContent); }, null, { timeout: 60000 });
  const frames = (p, n) => p.evaluate(n => new Promise(r => { const f = () => n-- > 0 ? requestAnimationFrame(f) : r(); f(); }), n);
  const shot = async (p, n) => { await frames(p, 12); await p.screenshot({ path: path.join(OUT, n + '.png') }); };
  try {
    let p = await open(); await shot(p, '0-start');
    for (const c of ['DEWITT', 'CHICAGO', 'TOKYO']) {
      await p.click(`text=${c}`); await settled(p); await shot(p, c.toLowerCase() + '-eye');
      const s = await st(p), seen = await p.evaluate(() => window.__t.seen()); if (c === 'DEWITT') home = await p.evaluate(() => window.__t.sums()); console.log(JSON.stringify(seen)); ok('doors near the player', seen.doors > 5); ok(c === 'DEWITT' ? 'no ads in a small town' : 'ads in a city', (seen.ads > 0) === (c !== 'DEWITT')); console.log(c, 'structures', s.built, 'triangles', s.info.triangles, 'lines', s.info.lines, 'draw calls', s.info.calls);
      await p.click('#bHigh'); await shot(p, c.toLowerCase() + '-high'); await p.click('#bEye');
      if (c === 'DEWITT') {
        const a = (await st(p)).shown; await p.locator('#bWalk').dispatchEvent('pointerdown');
        ok('walk moves the view', await until(p, a => { const s = window.__t.state().shown; return Math.hypot(s.x - a.x, s.z - a.z) > 12; }, a));
        await p.evaluate(() => dispatchEvent(new PointerEvent('pointerup')));
      }
      if (c !== 'DEWITT') {
        // nobody calls them: they have to be there by themselves, moving smoothly
        const w = await p.evaluate(() => new Promise(done => { const t = window.__t, r = { near: 0, sum: 0, n: 0, inside: 0, fastest: 0, clear: 0, kinds: {} }, last = {}; let at = performance.now(); const end = at + 25000;
          (function look() { const now = performance.now(), list = t.flying(); r.n++; const close = list.filter(f => f.d < 200).length; r.sum += close; if (close) r.near++; if (list.some(f => f.d < 150 && t.sight(f.pos))) r.clear++;
            for (const f of list) { r.inside += f.inside; if (f.looking) r.kinds[f.looking] = 1; const l = last[f.id]; if (l && now - l.t > 400) { r.fastest = Math.max(r.fastest, Math.hypot(f.pos[0] - l.p[0], f.pos[2] - l.p[2]) / (now - l.t) * 1000); last[f.id] = { t: now, p: f.pos }; } else if (!l) last[f.id] = { t: now, p: f.pos }; }
            now < end ? setTimeout(look, 100) : done(r); })(); }));
        console.log('drones watched for 25 s:', JSON.stringify(w), 'route built in', await p.evaluate(() => window.__t.patrolMs()), 'ms'); ok('working out routes does not freeze the view', await p.evaluate(() => window.__t.patrolMs()) < 50);
        ok('a drone is close by without being called', w.near / w.n > 0.5, Math.round(w.near / w.n * 100) + '% of the time, ' + (w.sum / w.n).toFixed(1) + ' within 200 m, in plain sight ' + Math.round(w.clear / w.n * 100) + '%');
        ok('drones glide, no jumps', w.fastest > 1 && w.fastest < 4.5, 'fastest ' + w.fastest.toFixed(1) + ' m/s'); ok('no drone inside a building', w.inside === 0); ok('drones scan things', Object.keys(w.kinds).length > 0, Object.keys(w.kinds).join(', '));
        if (await until(p, () => { const t = window.__t, f = t.flying().find(f => f.looking && f.d > 12 && f.d < 70 && t.sight(f.pos)); if (f) t.face(f.pos); return !!f; }, null, 120000)) { await frames(p, 30); await p.screenshot({ path: path.join(OUT, c.toLowerCase() + '-drone.png') }); console.log('picture of a scan taken'); } else console.log('no scan in plain sight for a picture');
      }
      { // traffic overhead and people, at half past five in the afternoon and at three in the morning
        const town = c === 'DEWITT'; ok('traffic and people get worked out', await until(p, () => window.__t.life().ready, null, 90000), 'longest bite ' + await p.evaluate(() => window.__t.life().ms) + ' ms');
        await p.evaluate(() => { window.__t.hour(17.5); window.__t.put(0, 0); }); await frames(p, 3);
        const v = await p.evaluate(() => new Promise(done => { const t = window.__t, r = { craft: 0, folk: 0, low: 99, inside: 0, drop: 0, fastAir: 0, fastFoot: 0, n: 0 }, last = {}, end = performance.now() + 8000;
          (function look() { const now = performance.now(), l = t.life(); r.n++; r.craft += l.craft.length; r.folk += l.folk.length; for (const s of [...l.craft, ...l.folk]) { if (!s.pos.every(Number.isFinite)) r.drop++; const q = last[s.id], air = s.pos[1] > 0; if (air) r.low = Math.min(r.low, s.pos[1]); else r.inside += s.inside; if (!q) last[s.id] = { t: now, p: s.pos }; else if (now - q.t > 900) { const v = Math.hypot(s.pos[0] - q.p[0], s.pos[2] - q.p[2]) / (now - q.t) * 1000; if (air) r.fastAir = Math.max(r.fastAir, v); else r.fastFoot = Math.max(r.fastFoot, v); last[s.id] = { t: now, p: s.pos }; } }
            now < end ? setTimeout(look, 100) : done(r); })(); }));
        const nc = v.craft / v.n, nf = v.folk / v.n; ok('craft overhead', town ? nc >= 2 && nc <= 14 : nc >= 20 && nc <= 50, nc.toFixed(1) + ' within 300 m'); ok('all of it high above the street', v.low > 11.5, 'lowest ' + v.low.toFixed(1) + ' m'); ok('people in the streets', town ? nf >= 4 && nf <= 30 : nf >= 25 && nf <= 60, nf.toFixed(1) + ' within 160 m'); ok('nobody inside a building', v.inside === 0 && v.drop === 0); ok('craft and people glide, no jumps', v.fastAir > 3 && v.fastAir < 13 && v.fastFoot > 0.8 && v.fastFoot < 3, v.fastAir.toFixed(1) + ' and ' + v.fastFoot.toFixed(1) + ' m/s');
        await p.evaluate(() => { const t = window.__t, s = t.life().folk.filter(s => s.d > 5 && s.d < 45 && t.sight([s.pos[0], 1.5, s.pos[2]]))[0]; if (s) t.face([s.pos[0], 2.6, s.pos[2]]); }); await shot(p, c.toLowerCase() + '-people');
        await p.evaluate(() => { const t = window.__t, s = t.life().craft.filter(s => s.d > 14 && s.d < 120 && t.sight(s.pos))[0]; if (s) t.face(s.pos); }); await shot(p, c.toLowerCase() + '-traffic');
        await p.evaluate(() => window.__t.hour(3)); await frames(p, 3); const q = await p.evaluate(() => { const l = window.__t.life(); return [l.craft.length, l.folk.length]; }); ok('quiet at three in the morning', q[0] < nc * 0.6 + 1 && q[1] <= 3, q.join(' craft, ') + ' people');
      }
      await p.click('#bOff'); const z = await st(p); ok('OFF wipes traffic and people', await p.evaluate(() => { const t = window.__t, l = t.life(); return !t.lifeTraces() && !l.craft.length && !l.folk.length; }));
      ok('OFF wipes position and map', z.me === null && z.tiles.length === 0 && z.shown.x === 0 && z.mode === 'off', JSON.stringify(z.mem));
    }
    await p.context().close();

    // being scanned: the switch takes every chance, so walk behind a drone until it stops
    p = await open({}, null, '=scan'); await p.click('text=CHICAGO'); await settled(p); await until(p, () => window.__t.flying().length > 3);
    const trail = await p.evaluate(() => new Promise(done => { const t = window.__t, path = [], end = performance.now() + 90000; let id = null;
      (function go() { const f = id ? t.flying().find(f => f.id === id) : t.flying()[0]; if (f) { id = f.id; path.push(f.pos); if (!t.reading()) { const b = path.find(q => Math.hypot(q[0] - f.pos[0], q[2] - f.pos[2]) < 9); t.put(b[0], b[2]); } }
        const r = t.reading(); if (r) { const w = t.flying().find(f => f.id === r); if (w) { t.face(w.pos); return done({ d: w.d, looking: w.looking }); } } performance.now() < end ? setTimeout(go, 50) : done(null); })(); }));
    ok('a drone scans the player', trail && trail.looking === 'player' && trail.d <= 24, JSON.stringify(trail));
    const box = () => p.evaluate(() => { const e = document.getElementById('read'); return e.style.display === 'block' ? e.textContent : ''; });
    ok('the alert shows', await box() === 'NUA SCAN // YOU HAVE BEEN READ', await box()); await frames(p, 8); await p.screenshot({ path: path.join(OUT, 'chicago-player-scan.png') });
    ok('then the result', await until(p, () => /NOTHING ILLICIT FOUND/.test(document.getElementById('read').textContent) && !window.__t.reading(), null, 10000)); await p.screenshot({ path: path.join(OUT, 'chicago-player-result.png') });
    ok('then it goes away', await until(p, () => document.getElementById('read').style.display === 'none' || window.__t.reading(), null, 15000));
    ok('nothing stored by a scan', await p.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length) === 0);
    await p.click('#bOff'); ok('OFF clears every trace of a scan', await box() === '' && await p.evaluate(() => !window.__t.reading() && window.__t.traces() === 0)); await p.context().close();

    // live, like an iPhone: alpha has a random zero, the compass gives north
    p = await open({ geolocation: { latitude: 42.8424, longitude: -84.56885, accuracy: 6 }, permissions: ['geolocation'] }, () => {
      window.fire = (h, b, g, n) => { for (let i = 0; i < (n || 1); i++) { const e = new Event('deviceorientation'); Object.assign(e, { alpha: (((37 - h) % 360) + 360) % 360, beta: b, gamma: g, absolute: false, webkitCompassHeading: h, webkitCompassAccuracy: 12 }); dispatchEvent(e); } };
      DeviceOrientationEvent.requestPermission = async () => 'granted';
    });
    await p.click('#bLive'); await p.waitForFunction(() => window.__t.state().me); await p.evaluate(() => fire(90, 88, 0, 20));
    ok('asks for north when started upright', await until(p, () => /FLAT/.test(document.getElementById('note').textContent)));
    await p.evaluate(() => fire(0, 40, 0, 60)); await settled(p);
    const here = await p.evaluate(() => window.__t.sums()), both = Object.keys(here).filter(k => home[k]), differ = both.filter(k => home[k] !== here[k]); ok('another phone standing elsewhere sees the same buildings', both.length > 10 && !differ.length, both.length + ' blocks compared, ' + differ.length + ' differ');
    for (const [h, b, g] of [[0, 90, 0], [90, 90, 0], [180, 90, 0], [270, 90, 0], [45, 70, 0], [200, 110, 0], [310, 80, 12], [120, 60, -25]]) {
      await p.evaluate(([h, b, g]) => fire(h, b, g), [h, b, g]);
      const t = truth(h, b, g), good = await until(p, t => { const v = new THREE.Vector3(); window.__t.camera.getWorldDirection(v); return v.x * t[0] - v.z * t[1] + v.y * t[2] > Math.cos(1 * Math.PI / 180); }, t, 8000);
      const d = await p.evaluate(() => { const v = new THREE.Vector3(); window.__t.camera.getWorldDirection(v); return [v.x, -v.z, v.y]; });
      ok(`phone at heading ${h}, tilt ${b}, roll ${g}`, good, 'off by ' + (Math.acos(Math.min(1, d[0] * t[0] + d[1] * t[1] + d[2] * t[2])) / RAD).toFixed(2) + ' deg');
    }
    await p.evaluate(() => fire(200, 92, 0)); await until(p, () => Math.abs(window.__t.state().hdg - 200) < 0.5); await shot(p, 'live-200');
    const a = (await st(p)).me; await p.context().setGeolocation({ latitude: 42.8424 - 60 / 111195, longitude: -84.56885, accuracy: 5 });
    ok('moving south moves the player south', await until(p, z => window.__t.state().me.z > z + 5, a.z));
    // stand inside a real footprint
    const ins = await p.evaluate(() => { const f = window.__t.frame(); for (let r = 10; r < 200; r += 3) for (let k = 0; k < 24; k++) { const x = r * Math.cos(k), z = r * Math.sin(k); if (window.__t.buildingAt(x, z)) return f.toGeo(x, z); } });
    await p.context().setGeolocation({ latitude: ins[0] + 0.02, longitude: ins[1], accuracy: 4 });
    ok('a 2 km jump is followed', await until(p, () => window.__t.state().me.z < -1500));
    await p.context().setGeolocation({ latitude: ins[0], longitude: ins[1], accuracy: 4 });
    ok('inside a building: view goes to open street', await until(p, () => { const s = window.__t.state(); return s.movedOut && window.__t.buildingAt(s.me.x, s.me.z) && window.__t.wallDist(s.shown.x, s.shown.z, 4) > 3.5; }, null, 30000)); await shot(p, 'live-moved-to-street');
    ok('nothing stored on the phone', await p.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length) === 0);
    await p.click('#bOff'); const z = await st(p); ok('OFF from live wipes position', z.me === null && z.tiles.length === 0); await p.context().close();

    p = await open({ permissions: [] }); await p.click('#bLive');
    ok('refused location explains itself', await until(p, () => /blocked/.test(document.getElementById('msg').textContent))); await p.context().close();

    // map server down, then back
    p = await open(); await p.route('**/planet**', r => r.abort()); await p.click('text=DEWITT');
    ok('says when the map server is down', await until(p, () => /LOST/.test(document.getElementById('link').textContent)));
    await p.unroute('**/planet**'); await settled(p); ok('recovers when the map server comes back', true);
    const other = [...hosts].filter(h => h !== new URL(URL0).hostname && !/(^|\.)openfreemap\.org$/.test(h)); ok('talks only to the page and the map server', other.length === 0, [...hosts].join(', '));
    const bad = errs.filter(e => !/ERR_FAILED/.test(e)); ok('no page errors', bad.length === 0, bad.join(' | '));
  } catch (e) { ok('run finished', false, e.stack); console.log('page errors:', errs); }
  await br.close(); srv.close(); console.log(checks.filter(Boolean).length + ' of ' + checks.length); process.exit(checks.every(Boolean) ? 0 : 1);
})();
