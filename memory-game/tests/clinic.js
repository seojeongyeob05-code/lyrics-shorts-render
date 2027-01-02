// Situation 7: phone the dentist, give a reason and a name, then pick one of the three free slots.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
await p.evaluate(() => localStorage.setItem('ag520.played', 'true')); await p.reload();
const npc = () => p.evaluate(() => [...document.querySelectorAll('.msg.npc .en')].pop().dataset.full);
const say = async t => { await p.fill('#sayInput', t); await p.press('#sayInput', 'Enter'); await p.waitForTimeout(100); return npc(); };
const W = ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
const tw = (h, m) => W[h % 12 || 12] + (m === 30 ? ' thirty' : m === 15 ? ' fifteen' : m === 45 ? ' forty five' : '');
// Run 1: step by step, one wrong day first.
await p.click('.lvl[data-level="7"]');
console.log('before call:', await p.evaluate(async () => { document.querySelector('#sayInput').value = 'hi'; document.querySelector('#sayForm, form.say').requestSubmit(); await new Promise(r => setTimeout(r, 80)); return [...document.querySelectorAll('.msg')].pop().textContent; }));
console.log('card:', await p.textContent('#apptCard'));
await p.click('#sosBtn'); await p.waitForTimeout(150);
console.log('call:', await npc());
console.log('want:', await say("Hi, I can't make it today. Can I reschedule?"));
console.log('name:', await say('Minji Kim'));
const slots = await p.evaluate(() => ag520.state().slots);
const other = ['Monday','Tuesday','Wednesday','Thursday','Friday'].find(d => !slots.some(x => x.day === d));
console.log('wrong day:', await say(`${other} at ${tw(slots[0].h, slots[0].m)}`));
console.log('pick:', await say(`${slots[1].day}, please`));
await p.waitForTimeout(1500);
console.log('win:', (await p.textContent('#sheet')).replace(/\s+/g, ' ').slice(0, 120));
// Run 2: all at once, time said a different way.
await p.evaluate(() => { localStorage.setItem('ag520.played', 'true'); }); await p.reload(); await p.click('.lvl[data-level="7"]');
await p.click('#sosBtn'); await p.waitForTimeout(150);
const s2 = await p.evaluate(() => ag520.state().slots);
const x = s2.find(x => x.m === 15 || x.m === 30 || x.m === 45) || s2[0];
const alt = x.m === 15 ? `quarter past ${W[x.h % 12]}` : x.m === 30 ? `half past ${W[x.h % 12]}` : x.m === 45 ? `quarter to ${W[(x.h % 12) + 1]}` : `${W[x.h % 12 || 12]} o'clock`;
console.log('want2:', await say("This is Jun. I need to change my appointment."));
console.log('alt:', alt, '→', await say(`${x.day} at ${alt} is good`));
await p.waitForTimeout(1500);
console.log('win2:', (await p.textContent('#sheet')).replace(/\s+/g, ' ').slice(0, 80));
// Run 3: right time, wrong half of the day, then "yes".
await p.reload(); await p.click('.lvl[data-level="7"]'); await p.click('#sosBtn'); await p.waitForTimeout(150);
const s3 = await p.evaluate(() => ag520.state().slots);
const y = s3.find(x => x.h >= 12) || s3[0];
await say("It's Sora. I can't come today.");
console.log('half:', await say(`${W[y.h % 12 || 12]}${y.m ? ' ' + (y.m === 15 ? 'fifteen' : y.m === 45 ? 'forty five' : 'thirty') : ''} ${y.h >= 12 ? 'in the morning' : 'at night'}`));
console.log('half yes:', await say('Yes, that one'));
await p.waitForTimeout(1500);
console.log('win3:', (await p.textContent('#sheet')).replace(/\s+/g, ' ').slice(0, 60));
console.log('errors', errs); await b.close(); })();
