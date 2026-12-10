// A clear with no translator use marks the situation card; a later clear with the translator keeps the mark.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
  await p.evaluate(() => localStorage.setItem('ag520.played', 'true')); await p.reload();
  await p.click('.lvl[data-level="2"]');
  await p.evaluate(() => { const S = ag520.state(); S.trFull = 1; ag520.win(); });
  console.log('with translator:', await p.textContent('#sheet .lvl[data-level="2"] .rec'));
  await p.click('#sheet .lvl[data-level="2"]'); await p.evaluate(() => ag520.win());
  console.log('without translator:', await p.textContent('#sheet .lvl[data-level="2"] .rec'));
  await p.click('#sheet .lvl[data-level="2"]'); await p.evaluate(() => { ag520.state().trWord = 3; ag520.win(); });
  console.log('kept after later use:', await p.textContent('#sheet .lvl[data-level="2"] .rec'));
  console.log('errors', errs); await b.close();
})();
