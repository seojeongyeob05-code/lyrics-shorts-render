// "One word" lookup: shows the first unknown journal word of the last line and costs one minute.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
  await p.evaluate(() => { localStorage.setItem('ag520.played', 'true'); localStorage.setItem('ag520.journal', JSON.stringify({ wallet: { seen: true, known: true, box: 1, due: Date.now() + 9e7 } })); });
  await p.reload(); await p.click('.lvl[data-level="1"]');
  await p.evaluate(() => { const S = ag520.state(); S.guardStage = 1; S.npcs.guard = [S.x, S.y - 1]; });
  await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowLeft');
  await p.fill('#sayInput', 'my wallet'); await p.press('#sayInput', 'Enter');
  const t0 = await p.evaluate(() => ag520.state().t);
  await p.locator('#gestures .chip', { hasText: '단어 하나' }).click();
  const t1 = await p.evaluate(() => ag520.state().t);
  console.log('word:', await p.evaluate(() => [...document.querySelectorAll('.msg.npc .ko')].pop()?.textContent), 'cost', t1 - t0);
  console.log('known color:', await p.evaluate(() => !!JSON.parse(localStorage.getItem('ag520.journal')).color?.known));
  console.log('errors', errs); await b.close();
})();
