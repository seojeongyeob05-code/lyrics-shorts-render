// A word you used successfully waits a day before its first review, even after a reload.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
await p.evaluate(() => localStorage.setItem('ag520.played', 'true')); await p.reload();
await p.click('.lvl[data-level="1"]');
await p.evaluate(() => { const S = ag520.state(); S.npcs.janitor = [S.x + 1, S.y]; document.activeElement.blur(); });
await p.fill('#sayInput', 'I lost my wallet'); await p.press('#sayInput', 'Enter'); await p.waitForTimeout(150);
const j = await p.evaluate(() => JSON.parse(localStorage.getItem('ag520.journal') || '{}').wallet);
console.log('used:', !!(j && j.used), 'due later:', !!(j && j.due > Date.now()));
await p.reload(); await p.click('.lvl[data-level="1"]'); await p.waitForTimeout(150);
console.log('review after reload:', await p.isVisible('#opts') || await p.isVisible('#typeInput'));
console.log('errors', errs); await b.close(); })();
