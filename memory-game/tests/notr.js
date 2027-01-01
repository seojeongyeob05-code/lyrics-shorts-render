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
  console.log('progress:', await p.textContent('#sheet .notr-badge'));
  await p.evaluate(() => { const b = JSON.parse(localStorage.getItem('ag520.best') || '{}'); for (const k of [1, 2, 3, 4, 5, 6, 7]) b[k] = { loops: 1, minutes: 3, mistakes: 0, ...b[k], noTr: true }; localStorage.setItem('ag520.best', JSON.stringify(b)); });
  await p.reload();
  console.log('start badge:', await p.evaluate(() => (document.querySelector('#sheet .notr-badge.all') || {}).textContent || 'none'));
  console.log('errors', errs); await b.close();
})();
