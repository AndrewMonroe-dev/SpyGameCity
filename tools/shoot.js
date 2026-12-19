const { chromium } = require('C:/Dev/AccountAtlas/node_modules/playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file:///C:/Dev/SpyGameCity/index.html');
  await p.waitForFunction(() => window.__ready);
  const shots = process.argv.slice(2);
  for (const s of shots) {
    const [view, sel] = s.split(':');
    await p.evaluate(([v, n]) => { window.snapView(v); document.getElementById('card').style.display='none'; if (n) window.selectByName(n); }, [view, sel || '']);
    await p.waitForTimeout(2500);
    await p.screenshot({ path: 'shots/' + s.replace(/[^a-z0-9]+/gi, '_') + '.png' });
    console.log('shot', s);
  }
  console.log('errors:', errs);
  await b.close();
})();
