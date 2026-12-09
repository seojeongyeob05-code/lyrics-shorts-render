// The win screen reports translator use: none, one-word only (praised), or full.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
  await p.evaluate(() => localStorage.setItem('ag520.played', 'true')); await p.reload();
  for (const [label, full, word] of [['none', 0, 0], ['word', 0, 2], ['full', 1, 1]]) {
    await p.click('#levelBtn').catch(() => {}); await p.click('#sheet .lvl[data-level="1"]');
    await p.evaluate(([f, w]) => { const S = ag520.state(); S.trFull = f; S.trWord = w; ag520.win(); }, [full, word]);
    console.log(label + ':', await p.textContent('.trline'));
    await p.evaluate(() => { document.getElementById('overlay').hidden = true; });
  }
  console.log('errors', errs); await b.close();
})();
