// Saying things the game does not understand fills the "not understood" list in the journal.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
  await p.evaluate(() => localStorage.setItem('ag520.played', 'true')); await p.reload();
  await p.click('.lvl[data-level="1"]');
  await p.evaluate(() => { const S = ag520.state(); S.npcs.guard = [S.x, S.y - 1]; });
  await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowLeft');
  for (const t of ['blorp the zingle', '지갑', 'I lost my wallet']) { await p.fill('#sayInput', t); await p.press('#sayInput', 'Enter'); }
  await p.click('#journalBtn'); await p.click('.unheard summary');
  console.log('unheard:', (await p.textContent('.unheard')).replace(/\s+/g, ' ').slice(0, 160));
  console.log('stored:', await p.evaluate(() => localStorage.getItem('ag520.unheard')));
  await p.click('#clearUnheard'); console.log('after clear:', await p.evaluate(() => localStorage.getItem('ag520.unheard')));
  console.log('errors', errs); await b.close();
})();
