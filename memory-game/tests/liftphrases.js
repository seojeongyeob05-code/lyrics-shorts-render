// Situation 6: what learners might say to the intercom guard, and which blank (floor, people, hurt) it should fill.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
await p.evaluate(() => localStorage.setItem('ag520.played', 'true')); await p.reload(); await p.click('.lvl[data-level="6"]');
await p.click('#sosBtn'); await p.waitForTimeout(100);
const f = await p.evaluate(() => { const S = ag520.state(); S.floor = 7; S.end = 99999; return 7; });
// [asked, said, slot that must be filled ('-' = none filled)]
const cases = [['', "I'm trapped in the elevator", '-'], ['', 'the elevator stopped', '-'], ['', 'the lift is stuck', '-'], ['', "It's not moving", '-'], ['', "I'm on the seventh floor", 'floor'], ['', 'seven and eight', 'floor'], ['', 'near floor 8', 'floor'], ['', "I'm between the 7th and 8th floors", 'floor'], ['floor', '7', 'floor'], ['people', "I'm by myself", 'people'], ['people', 'only one', 'people'], ['people', 'one', 'people'], ['people', 'two', '-'], ['people', "There's nobody else", 'people'], ['people', 'just one person', 'people'], ['people', 'I am alone here', 'people'], ['hurt', "nobody's hurt", 'hurt'], ['hurt', "I'm fine, thanks", 'hurt'], ['hurt', "I'm not injured", 'hurt'], ['hurt', "I'm all right", 'hurt'], ['hurt', 'no, I am okay', 'hurt'], ['hurt', 'everything is fine', 'hurt'], ['hurt', "I'm safe", 'hurt'], ['hurt', 'not really', 'hurt'], ['', "I'm stuck between seven and eight, alone, and I'm fine", 'all']];
let bad = 0;
for (const [ask, t, want] of cases) {
  await p.evaluate(ask => { const S = ag520.state(); S.liftTold = { floor: ask !== '' && ask !== 'floor', people: ask === 'hurt', hurt: false }; S.liftAsk = ask || null; S.won = false; S.done = false; }, ask);
  await p.fill('#sayInput', t); await p.press('#sayInput', 'Enter'); await p.waitForTimeout(60);
  const r = await p.evaluate(() => [ag520.state().liftTold, [...document.querySelectorAll('.msg.npc .en')].pop().dataset.full.slice(0, 70)]);
  const T = r[0], ok = want === 'all' ? T.floor && T.people && T.hurt : want === '-' ? !(ask === '' ? T.floor : ask === 'floor' ? T.floor : T[ask]) : T[want];
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} [${ask}] ${t} -> ${JSON.stringify(T)} | ${r[1]}`);
}
console.log(`elevator phrases: ${cases.length - bad}/${cases.length}`); console.log('errors', errs); await b.close(); })();
