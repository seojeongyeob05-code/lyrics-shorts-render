// Small phone (360x640): every screen and popup fits the width, and key buttons are reachable.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 360, height: 640 } });
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
const audit = async name => {
  const r = await p.evaluate(() => {
    const W = innerWidth, out = [];
    for (const e of document.querySelectorAll('body *')) { const r = e.getBoundingClientRect(); if (r.width && r.right > W + 1 && !e.closest('.chips') && !e.closest('canvas')) out.push(e.tagName + '.' + (e.className || '') + ' r=' + Math.round(r.right)); }
    const sh = document.getElementById('sheet'), ov = !document.getElementById('overlay').hidden;
    const btns = ov ? [...sh.querySelectorAll('button')].map(b => b.getBoundingClientRect()).filter(r => r.width < 1) .length : 0;
    return { over: out.slice(0, 5), hs: document.documentElement.scrollWidth > W, sheetH: ov ? Math.round(sh.getBoundingClientRect().height) : null, sheetScroll: ov ? sh.scrollHeight : null, vh: innerHeight, zeroBtns: btns };
  });
  console.log(name, JSON.stringify(r)); await p.screenshot({ path: require('path').join(__dirname, 'out', 'small-' + name + '.png') });
};
await audit('intro');
await p.evaluate(() => { const now = Date.now(); localStorage.setItem('ag520.played', 'true'); localStorage.setItem('ag520.journal', JSON.stringify({ wallet: { seen: true, known: true, box: 0, due: now - 1 }, 'security office': { seen: true, known: true, box: 1, due: now - 1 }, quarter: { seen: true, known: true, box: 0, due: now + 9e7, missed: now - 1 } })); localStorage.setItem('ag520.unheard', JSON.stringify([{ t: 'where can I pick up my thing', who: 'guard', lv: 1 }])); });
await p.reload(); await p.click('.lvl[data-level="1"]'); await audit('review');
await p.click('#skip'); await p.waitForTimeout(200); await audit('play');
await p.click('#journalBtn'); await p.click('.unheard summary'); await audit('journal'); await p.click('#close');
await p.click('#newsBtn'); await audit('news'); await p.click('#close');
await p.evaluate(() => { const S = ag520.state(); S.t = S.end - 10; }); await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(700); await audit('fail');
await p.click('#again'); await p.evaluate(() => ag520.win()); await p.waitForTimeout(300); await audit('win');
console.log('nextStory visible:', await p.evaluate(() => { const r = document.getElementById('nextStory').getBoundingClientRect(), s = document.getElementById('sheet').getBoundingClientRect(); return r.bottom <= s.bottom && r.top >= s.top; }));
console.log('errors', errs); await b.close(); })();
