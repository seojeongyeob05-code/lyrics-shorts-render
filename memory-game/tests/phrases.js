// Natural learner phrasings and what the game should understand from them.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const CASES = [
  // [function, input, check(result) as string, description]
  ['parse', "I can't find my wallet", r => r.includes('wallet') && r.includes('lost'), 'lost wallet'],
  ['parse', 'My wallet is missing', r => r.includes('wallet') && r.includes('lost'), 'missing wallet'],
  ['parse', 'I misplaced my wallet', r => r.includes('wallet') && r.includes('lost'), 'misplaced wallet'],
  ['parse', 'Has anyone turned in a wallet?', r => r.includes('wallet') && r.includes('lost'), 'turned in a wallet'],
  ['parse', 'Did someone find a wallet?', r => r.includes('lost'), 'someone find a wallet'],
  ['parse', 'I left my wallet somewhere', r => r.includes('lost'), 'left my wallet'],
  ['parse', 'my billfold is gone', r => r.includes('wallet') && r.includes('lost'), 'billfold is gone'],
  ['parse', 'my student ID', r => r.includes('c:card'), 'student ID'],
  ['parse', "my driver's license", r => r.includes('c:card'), "driver's license"],
  ['parse', 'a picture of my family', r => r.includes('c:photo'), 'family picture'],
  ['parse', 'it is navy', r => r.includes('k:blue'), 'navy = blue'],
  ['parse', 'a chai latte please', r => r.find(i => i.startsWith('d:')) === 'd:chai tea', 'chai latte = chai tea'],
  ['parse', 'hot cocoa', r => r.includes('d:hot chocolate'), 'hot cocoa'],
  ['parse', 'grande', r => r.includes('s:medium'), 'grande = medium'],
  ['parse', 'to-go please', r => r.includes('h:togo'), 'to-go'],
  ['parse', 'takeout', r => r.includes('h:togo'), 'takeout'],
  ['dirOf', 'go straight', r => r === 'b', 'go straight'],
  ['dirOf', "it's on the left side", r => r === 'd', 'left side'],
  ['dirOf', 'turn right then go ahead', r => r === 'c', 'right + ahead'],
  ['dirOf', "it's right there", r => r === null, '"right there" is not a direction'],
  ['dirOf', "all right, it's straight ahead", r => r === 'b', '"all right" is not a direction'],
  ['dirOf', 'alright, on your left', r => r === 'd', '"alright" + left'],
  ['dirOf', "that's right, ahead on your left", r => r === 'a', '"that\'s right" + ahead left'],
  ['fixWords', "the toilet won't flush", r => r.prob === 'clog', "won't flush = clogged"],
  ['fixWords', 'the tap is dripping', r => r.obj === 'sink' && r.prob === 'leak', 'dripping tap'],
  ['fixWords', 'the light keeps blinking', r => r.obj === 'light' && r.prob === 'flicker', 'blinking light'],
  ['fixWords', 'water is everywhere in the bathroom', r => r.place && r.prob === 'leak', 'water everywhere'],
  ['parse', 'to stay, please', r => r.includes('h:here'), 'to stay = for here'],
  ['parse', "I'll dine in", r => r.includes('h:here'), 'dine in = for here'],
  ['parse', 'with dairy milk', r => r.includes('m:regular'), 'dairy milk = regular'],
  ['parse', "cow's milk please", r => r.includes('m:regular'), "cow's milk = regular"],
  ['numberIn', 'locker fourty', r => r === '40', 'fourty = 40'],
  ['numberIn', 'fiveteen', r => r === '15', 'fiveteen = 15'],
  ['dirOf', 'keep going', r => r === 'b', 'keep going = straight'],
  ['dirOf', 'go down the hall and turn left', r => r === 'a', 'down the hall + left'],
  ['fixWords', 'the light is flashing', r => r.obj === 'light' && r.prob === 'flicker', 'flashing light'],
  ['fixWords', 'the lights keep going off', r => r.prob === 'flicker', 'lights going off'],
  ['fixWords', "the faucet won't stop running", r => r.obj === 'sink' && r.prob === 'leak', 'faucet running'],
  ['fixWords', "there's a puddle in the bathroom", r => r.place && r.prob === 'leak', 'puddle'],
  ['fixWords', "the light won't stop flickering", r => r.prob === 'flicker', "won't stop flickering stays flicker"],
  ['fixWords', 'the toilet is overflowing', r => r.obj === 'toilet' && r.prob === 'clog', 'overflowing toilet stays clog'],
  ['parse', 'Pardon?', r => r.includes('confused'), 'pardon = ask again'],
  ['parse', 'Could you say that again?', r => r.includes('confused'), 'say that again'],
  ['parse', 'Slowly, please', r => r.includes('confused'), 'slowly please'],
  ['parse', "Sorry, I don't understand", r => r.includes('confused'), "don't understand"],
  ['parse', 'what?', r => r.includes('confused'), 'what?'],
  ['parse', 'Sorry, what size was it?', r => !r.includes('confused') && r.includes('s:large') === false, 'question with content is not confusion'],
  ['parse', 'Sorry about that', r => !r.includes('confused'), 'apology is not confusion'],
  ['numberIn', 'one three', r => r === '13', 'one three = 13'],
  ['numberIn', 'twelve oh four', r => r === '1204', 'twelve oh four'],
];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + require('path').resolve(__dirname, '../index.html'));
  await p.evaluate(() => localStorage.setItem('ag520.played', 'true')); await p.reload(); await p.click('.lvl[data-level="1"]');
  let fail = 0;
  for (const [fn, input, check, desc] of CASES) {
    const r = await p.evaluate(([fn, input]) => ag520[fn](input), [fn, input]);
    const ok = check(r); if (!ok) fail++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${desc}: "${input}" -> ${JSON.stringify(r)}`);
  }
  console.log(`phrases: ${CASES.length - fail}/${CASES.length}`);
  await b.close();
})();
