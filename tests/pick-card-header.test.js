// Tests for js/pick-card-header.js. Plain Node script (no test framework in
// this repo) -- run directly, exits non-zero on any failure.
//
// Run:
//     node tests/pick-card-header.test.js
const { shortGameStatus, gameDayText, pickCardHeaderHTML } = require('../js/pick-card-header.js');

const cases = [
  // Quarters (NFL, NBA, CFB, women's CBB)
  ['4:35 - 4th Quarter', 'Q4 · 4:35'],
  ['12:00 - 1st Quarter', 'Q1 · 12:00'],
  ['4:35 - 4th', 'Q4 · 4:35'],
  ['45.2 - 4th Quarter', 'Q4 · 45.2'],
  ['End of 3rd Quarter', 'End Q3'],
  ['End of 3rd', 'End Q3'],
  ['Halftime', 'HALF'],
  // Halves (men's CBB)
  ['12:34 - 1st Half', 'H1 · 12:34'],
  ['End of 1st Half', 'End H1'],
  // Overtime
  ['8:12 - OT', 'OT · 8:12'],
  ['8:12 - Overtime', 'OT · 8:12'],
  ['3:10 - 1st Overtime', 'OT · 3:10'],
  ['2:10 - 2nd OT', '2OT · 2:10'],
  ['2:10 - 2OT', '2OT · 2:10'],
  ['End of OT', 'End OT'],
  ['3rd Overtime', '3OT'],
  // MLB innings
  ['Bottom 7th', 'Bot 7', 'MLB'],
  ['Bot 7th', 'Bot 7', 'MLB'],
  ['Top 11th', 'Top 11', 'MLB'],
  ['Middle 5th', 'Mid 5', 'MLB'],
  ['Mid 5th', 'Mid 5', 'MLB'],
  ['End 9th', 'End 9', 'MLB'],
  ['End of 3rd', 'End 3', 'MLB'],
  ['Rain Delay, Bottom 7th', 'Delay', 'MLB'],
  ['Delayed', 'Delay', 'MLB'],
  // Unchanged
  ['Final', 'Final'],
  ['Final/OT', 'Final/OT'],
  ['Final/2OT', 'Final/2OT'],
  ['Final/11', 'Final/11'],
  ['Postponed', 'Postponed'],
  ['', ''],
  [undefined, ''],
];

let failures = 0;
function check(label, got, expected) {
  const ok = got === expected;
  if (!ok) failures++;
  console.log(`${ok ? 'OK' : 'FAIL'}: ${label} -> expected ${JSON.stringify(expected)}, got ${JSON.stringify(got)}`);
}
for (const [input, expected, sport = 'NFL'] of cases) check(`${sport} ${JSON.stringify(input)}`, shortGameStatus(input, sport), expected);

global.fmtGameTime = () => '8:15 PM';
const live = pickCardHeaderHTML({ tag: 'SF @ LAC', li: { isLive: true, statusText: '4:35 - 4th Quarter' }, sport: 'NFL' });
check('live card keeps the red pill', /badge badge-live/.test(live) && live.includes('Q4 · 4:35'), true);
check('live status is in the middle', /pick-card-middle"><span class="badge badge-live/.test(live), true);
check('matchup is on the left', /pick-card-left"><span[^>]*><span[^>]*>SF @ LAC/.test(live), true);
check('league is on the right', /pick-card-league"><span[^>]*><span[^>]*>NFL</.test(live), true);
check('no Log Pick button', live.includes('<button'), false);
const pre = pickCardHeaderHTML({ sport: 'MLB', tag: 'NYY @ BOS', li: { startTime: 'x' } });
check('upcoming card shows its start time and matchup', pre.includes('8:15 PM') && pre.includes('NYY @ BOS') && !pre.includes('Upcoming'), true);
const mlb = pickCardHeaderHTML({ sport: 'MLB', tag: 'NYY @ BOS', li: { isLive: true, statusText: 'Bottom 7th' } });
check('live MLB card shows the matchup and the inning', mlb.includes('NYY @ BOS') && mlb.includes('>Bot 7<') && !mlb.includes('>ML<'), true);
check('unmatched card renders the matchup', pickCardHeaderHTML({ sport: 'NBA', tag: 'LAL @ BOS', li: null }).includes('LAL @ BOS'), true);

const now = new Date(2026, 11, 26, 12, 41);
const dayOf = (...at) => gameDayText(new Date(...at).toISOString(), now);
check('game later today', dayOf(2026, 11, 26, 23, 59), 'TODAY');
check('game earlier today', dayOf(2026, 11, 26, 0, 0), 'TODAY');
check('game just after midnight', dayOf(2026, 11, 27, 0, 0), '27/12');
check('single digits are padded', dayOf(2027, 0, 3, 13, 0), '03/01');
check('same date next year is not today', dayOf(2027, 11, 26, 13, 0), '26/12');
check('bad date', gameDayText('x', now), '');
const today = pickCardHeaderHTML({ sport: 'NFL', tag: 'WAS @ MIN', li: { startTime: new Date().toISOString() } });
check('upcoming card shows the day and time', today.includes('>TODAY · 8:15 PM<'), true);
check('narrow cards get a shorter form', today.includes('>TODAY 8:15PM<'), true);
check('live card has no day', live.includes('TODAY'), false);

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nAll passed');
