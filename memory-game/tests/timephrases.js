// timeIn(): ways of saying a clock time, for situation 7.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const CASES = [
  ['four fifteen', 4, 15], ['quarter past four', 4, 15], ['4:15', 4, 15], ['a quarter after four', 4, 15], ['at 4:15 pm', 16, 15],
  ['half past ten', 10, 30], ['ten thirty', 10, 30], ['10.30', 10, 30], ['ten thirty in the morning', 10, 30], ['half ten', null],
  ['noon', 12, 0], ['at midday please', 12, 0], ['midnight', 0, 0], ['at 4', 4, 0], ['4pm', 16, 0], ['4 p.m.', 16, 0],
  ['ten in the morning', 10, 0], ['seven o\'clock', 7, 0], ['seven oclock', 7, 0], ['quarter to seven', 6, 45], ['ten to six', 5, 50],
  ['twenty past five', 5, 20], ['five twenty', 5, 20], ['five forty five', 5, 45], ['five oh five', 5, 5], ['around six', 6, 0],
  ['Can I come at eleven?', 11, 0], ['Friday at ten', 10, 0], ['fourty five past nine', 9, 45], ['I am at home', null], ['I have no idea', null],
  ['six tonight', 18, 0], ['12 am', 0, 0], ['twelve thirty pm', 12, 30], ['five minutes to one', 12, 55],
];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
  let bad = 0;
  for (const [s, h, m] of CASES) {
    const r = await p.evaluate(s => ag520.timeIn(s), s);
    const ok = h === null ? r === null : r && r.h === h && r.m === m;
    if (!ok) { bad++; console.log('MISS', JSON.stringify(s), '→', JSON.stringify(r), 'want', h, m); }
  }
  console.log(`times ${CASES.length - bad}/${CASES.length}`);
  console.log('errors', errs); await b.close();
})();
