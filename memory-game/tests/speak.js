// The win screen counts words versus gestures and praises a higher share of English than last time.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
  await p.evaluate(() => localStorage.setItem('ag520.played', 'true')); await p.reload();
  const round = async (words, gestures) => {
    await p.click('.lvl[data-level="2"]');
    await p.evaluate(() => { const S = ag520.state(); S.npcs.grandma = [S.x + 1, S.y]; document.activeElement.blur(); });
    for (let i = 0; i < words; i++) { await p.fill('#sayInput', 'hello'); await p.press('#sayInput', 'Enter'); }
    for (let i = 0; i < gestures; i++) await p.evaluate(() => [...document.querySelectorAll('#gestures .chip')].find(c => c.textContent.includes('인사')).click());
    await p.evaluate(() => ag520.win());
    const line = await p.textContent('#sheet .speakline');
    await p.click('#sheet .lvl[data-level="2"]').catch(() => {});
    return line;
  };
  console.log('first:', await round(2, 1));
  await p.reload();
  console.log('second:', await round(3, 1));
  await p.reload();
  console.log('third:', await round(3, 0));
  console.log('card:', await p.textContent('#sheet .lvl[data-level="2"] .rec'));
  console.log('errors', errs); await b.close();
})();
