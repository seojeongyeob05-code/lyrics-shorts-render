// The head-tilt gesture shows the English ways to ask again, once per loop.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
  await p.evaluate(() => localStorage.setItem('ag520.played', 'true')); await p.reload(); await p.click('.lvl[data-level="1"]');
  const tilt = () => p.evaluate(() => [...document.querySelectorAll('#gestures .chip')].find(c => c.textContent.includes('갸웃')).click());
  const tips = () => p.evaluate(() => [...document.querySelectorAll('.msg')].filter(m => m.textContent.includes('Could you say that again?')).length);
  await tilt(); await p.waitForTimeout(300); console.log('after first tilt:', await tips());
  await tilt(); await p.waitForTimeout(300); console.log('after second tilt:', await tips());
  const bad = await p.evaluate(() => [...document.querySelectorAll('#gestures .chip')].length && window.ag520 && (() => {
    const out = [];
    for (const g of (window.ag520.gestures || [])) if (g.say) for (const en of g.say.match(/"([^"]+)"/g).map(q => q.slice(1, -1))) {
      const I = window.ag520.parse(en); if (!g.intents.some(i => I.includes(i))) out.push(g.id + ': ' + en);
    }
    return (window.ag520.gestures || []).length ? out : ['no gestures exposed'];
  })());
  console.log('gesture phrases not understood:', JSON.stringify(bad));
  const broken = () => p.evaluate(() => [...document.querySelectorAll('#gestures .chip')].find(c => c.textContent.includes('고장')).click());
  const btips = () => p.evaluate(() => [...document.querySelectorAll('.msg')].filter(m => m.textContent.includes("It's broken.")).length);
  await broken(); await p.waitForTimeout(300); await broken(); await p.waitForTimeout(300); console.log('broken tips:', await btips());
  console.log('errors', errs); await b.close();
})();
