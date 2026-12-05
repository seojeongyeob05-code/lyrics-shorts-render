// On a phone, starting a situation must not switch on the keyboard layout, and the arrow pad must sit on the map.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
  await p.evaluate(() => localStorage.setItem('ag520.played', 'true')); await p.reload();
  for (const lv of [1, 4]) {
    await p.click('#levelBtn').catch(() => {}); await p.click(`#sheet .lvl[data-level="${lv}"]`); await p.waitForTimeout(200);
    const r = await p.evaluate(() => { const m = document.querySelector('.map').getBoundingClientRect(), d = document.querySelector('.pad').getBoundingClientRect();
      return { typing: document.body.classList.contains('typing'), padOnMap: d.top >= m.top && d.bottom <= m.bottom + 1 && d.right <= m.right + 1, labels: [...document.querySelectorAll('.hud .ghost')].map(x => x.innerText.trim()).join(',') }; });
    console.log(`L${lv} typing=${r.typing} padOnMap=${r.padOnMap} labels=${r.labels}`);
  }
  console.log('errors', errs); await b.close();
})();
