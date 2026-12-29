// Situation 6: inside the stuck elevator, gestures are off and the intercom guard asks for floor, people and injuries.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
await p.evaluate(() => localStorage.setItem('ag520.played', 'true')); await p.reload(); await p.evaluate(() => { window.sfxLog = []; for (const k of ['clunk', 'buzz', 'chime']) { const f = ag520.sfx[k]; ag520.sfx[k] = () => { sfxLog.push(k); f(); }; } });
await p.click('.lvl[data-level="6"]');
const f = await p.evaluate(() => ag520.state().floor);
const say = async t => { await p.fill('#sayInput', t); await p.press('#sayInput', 'Enter'); await p.waitForTimeout(100); return p.evaluate(() => [...document.querySelectorAll('.msg')].pop().textContent.slice(0, 140)); };
console.log('before call:', await say('hello'));
await p.evaluate(() => document.querySelector('#gestures .chip').click()); console.log('gesture:', await p.evaluate(() => [...document.querySelectorAll('.msg')].pop().textContent));
await p.click('#sosBtn'); await p.waitForTimeout(200);
console.log('call:', await p.evaluate(() => [...document.querySelectorAll('.msg.npc .en')].pop().dataset.full));
const W = ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen'];
console.log('stuck:', await say("Yes, I'm stuck!"));
console.log('wrong floor:', await say(`floor ${f + 5}`));
console.log('floor:', await say(`between ${W[f]} and ${W[f+1]}`));
console.log('people:', await say('just me'));
console.log('hurt:', await say('no'));
await p.waitForTimeout(1500);
console.log('win:', (await p.textContent('#sheet')).replace(/\s+/g, ' ').slice(0, 160));

console.log('sfx:', (await p.evaluate(() => sfxLog)).join(','));
console.log('errors', errs); await b.close(); })();
