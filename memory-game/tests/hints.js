// Failing the same situation brings a hint from the 3rd loop and a stronger one from the 5th.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
  await p.evaluate(() => localStorage.setItem('ag520.played', 'true')); await p.reload();
  await p.click('.lvl[data-level="4"]');
  for (let loop = 1; loop <= 5; loop++) {
    const h = await p.evaluate(() => { const e = document.querySelector('.msg.hint'); return e ? e.textContent.slice(0, 40) : null; });
    console.log(`loop ${await p.evaluate(() => ag520.state().loop)}: ${h}`);
    if (loop < 5) { await p.evaluate(() => { const S = ag520.state(); S.t = S.end - 30; }); await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(700); await p.click('#again'); }
  }
  console.log('errors', errs); await b.close();
})();
