// Situation 6 from loop 2: the intercom drops words, and "Pardon?" brings the clear line back.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
  await p.evaluate(() => localStorage.setItem('ag520.played', 'true')); await p.reload(); await p.click('.lvl[data-level="6"]');
  await p.click('#sosBtn'); await p.waitForTimeout(100);
  const say = async t => { await p.fill('#sayInput', t); await p.press('#sayInput', 'Enter'); await p.waitForTimeout(80); return p.evaluate(() => [...document.querySelectorAll('.msg.npc .en')].pop().dataset.full); };
  console.log('loop 1:', await say("I'm stuck"));
  await p.evaluate(() => { ag520.state().loop = 2; });
  console.log('loop 2:', await say('help'));
  console.log('tip:', await p.evaluate(() => [...document.querySelectorAll('.msg.sys')].some(m => m.textContent.includes('Pardon?'))));
  console.log('pardon:', await say('Pardon?'));
  // Barista from loop 3: casual reduced forms, and "Pardon?" for the clear line.
  await p.click('#levelBtn'); await p.click('#sheet .lvl[data-level="2"]');
  await p.evaluate(() => { const S = ag520.state(); S.loop = 3; S.npcs.barista = [S.x + 1, S.y]; document.activeElement.blur(); });
  console.log('barista casual:', await say('hi'));
  console.log('barista tip:', await p.evaluate(() => [...document.querySelectorAll('.msg.sys')].some(m => m.textContent.includes('whatcha'))));
  console.log('barista pardon:', await say('Pardon?'));
  await p.click('#journalBtn'); await p.waitForTimeout(100);
  console.log('journal reduced:', await p.evaluate(() => [...document.querySelectorAll('#sheet .reduced li')].map(l => l.textContent).join(' | ')));
  await p.click('#close');
  console.log('errors', errs); await b.close();
})();
