// The news button shows a dot until the news list has been opened once.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
  await p.evaluate(() => localStorage.setItem('ag520.played', 'true')); await p.reload();
  await p.click('.lvl[data-level="1"]');
  const dot = () => p.evaluate(() => document.getElementById('newsBtn').classList.contains('unread'));
  console.log('before:', await dot());
  await p.click('#newsBtn'); console.log('items:', await p.$$eval('.news li', e => e.length));
  await p.screenshot({ path: require('path').join(__dirname, 'out', 'news.png') });
  await p.click('#close'); console.log('after:', await dot());
  await p.reload(); console.log('after reload:', await dot(), '| hscroll', await p.evaluate(() => document.documentElement.scrollWidth > innerWidth));
  console.log('errors', errs); await b.close();
})();
