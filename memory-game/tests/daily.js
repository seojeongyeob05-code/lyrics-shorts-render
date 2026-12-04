// Today's speaking challenge: using a challenge word in a successful line ticks it off; three make a streak day.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
  const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10), t = new Date().toISOString().slice(0, 10);
  await p.evaluate(([y, t]) => { localStorage.setItem('ag520.played', 'true'); localStorage.setItem('ag520.daily', JSON.stringify({ date: t, words: ['wallet', 'help', 'lost'], done: [], streak: 4, lastFull: y })); }, [y, t]);
  await p.reload(); await p.click('.lvl[data-level="1"]');
  console.log('line:', await p.textContent('#dailyLine'));
  await p.evaluate(() => { const S = ag520.state(); S.npcs.guard = [S.x, S.y - 1]; });
  await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowLeft');
  await p.fill('#sayInput', 'help, I lost my wallet'); await p.press('#sayInput', 'Enter');
  console.log('after:', await p.textContent('#dailyLine'));
  console.log('sys:', (await p.$$eval('.msg.sys', e => e.map(x => x.textContent))).filter(x => x.includes('🎯')).join(' | '));
  console.log('errors', errs); await b.close();
})();
