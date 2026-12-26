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
  console.log('errors', errs); await b.close();
})();
