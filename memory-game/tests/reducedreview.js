// Heard reduced forms come back the next day as a review quiz.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
  await p.evaluate(() => { localStorage.setItem('ag520.played', 'true'); localStorage.setItem('ag520.reduced', JSON.stringify({ 'whatcha want': { box: 0, due: 1 }, kinda: 1 })); });
  await p.reload(); await p.click('.lvl[data-level="1"]'); await p.waitForTimeout(100);
  console.log('title:', await p.textContent('#sheet h2'));
  console.log('word:', await p.textContent('#sheet .quizword'));
  await p.click('#opts [data-o="what do you want"]'); await p.waitForTimeout(100);
  console.log('fb:', await p.textContent('#fb'));
  await p.waitForTimeout(1000);
  console.log('second:', await p.textContent('#sheet .quizword'));
  await p.click('#opts [data-o]:not([data-o="kind of"])'); await p.waitForTimeout(100);
  console.log('fb2:', await p.textContent('#fb'));
  await p.waitForTimeout(1900);
  console.log('saved:', await p.evaluate(() => { const r = JSON.parse(localStorage.getItem('ag520.reduced')); return r['whatcha want'].box + ',' + r.kinda.box + ',' + (r['whatcha want'].due > Date.now()); }));
  console.log('errors', errs); await b.close();
})();
