// Tests for js/ats-record.js. Plain Node script (no test framework in
// this repo) -- run directly, exits non-zero on any failure.
//
// Run:
//     node tests/ats-record.test.js
global.cardText = require('../js/pick-card-header.js').cardText;
const { atsRecordKey, finishedGames, closingHomeSpread, countAtsRecord, atsRecordText, atsRecordHTML } = require('../js/ats-record.js');

let failures = 0;
function check(label, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'OK' : 'FAIL'}: ${label} -> expected ${JSON.stringify(expected)}, got ${JSON.stringify(got)}`);
}

// Shapes below follow ESPN's real responses (2026-12-21).
const game = (id, homeId, homeScore, awayId, awayScore, { completed = true, slug = 'standard' } = {}) => ({
  id, competitions: [{ type: { slug }, status: { type: { completed } }, competitors: [
    { homeAway: 'home', team: { id: homeId }, score: { value: homeScore } },
    { homeAway: 'away', team: { id: awayId }, score: { value: awayScore } }] }] });
const schedule = { events: [
  game('1', '12', 31, '7', 10),
  game('2', '15', 10, '12', 24),
  game('3', '12', 27, '4', 21),
  game('4', '12', 20, '5', 17),
  game('5', '12', undefined, '5', undefined, { completed: false }),
  game('6', '24', 99, '12', 90, { slug: 'commissioners-cup' }),
  game('7', '12', undefined, '5', undefined),
] };
const games = finishedGames(schedule);
check('unplayed, cancelled and Cup final games left out', games.map(g => g.id), ['1', '2', '3', '4']);
check('margin is home minus away', games.map(g => g.margin), [21, -14, 6, 3]);

// Home cover; away favourite (home +10) covers by 4; lands on the number; home favourite wins but doesn't cover.
const lines = { 1: -2.5, 2: 10, 3: -6, 4: -7.5 };
check('win, away win, push, loss', countAtsRecord(games, lines, '12'), { wins: 2, losses: 1, pushes: 1 });
check('team id as a number', countAtsRecord(games, lines, 12), { wins: 2, losses: 1, pushes: 1 });
check('a missing line gives no record', countAtsRecord(games, { 1: -2.5, 2: 10, 3: -6 }, '12'), null);
check('a pick\'em line (0) counts', countAtsRecord(games.slice(0, 1), { 1: 0 }, '12'), { wins: 1, losses: 0, pushes: 0 });
check('no games yet', countAtsRecord([], {}, '12'), null);
check('empty schedule', finishedGames({}), []);

const line = (name, spread) => ({ provider: { name }, spread });
check('closing line', closingHomeSpread({ items: [line('DraftKings', 6.5), line('DraftKings - Live Odds', undefined)] }), 6.5);
check('live line skipped', closingHomeSpread({ items: [line('DraftKings - Live Odds', 1.5), line('DraftKings', -3)] }), -3);
check('no line', closingHomeSpread({ items: [] }), null);

const ev = { season: { year: 2027 }, competitions: [{ competitors: [{ homeAway: 'home', team: { id: '30' } }, { homeAway: 'away', team: { id: '20' } }] }] };
check('key for the picked side', atsRecordKey('basketball', 'nba', ev, 'home'), 'basketball/nba/2027/30');
check('no event, no key', atsRecordKey('basketball', 'nba', null, 'home'), null);

check('push shown', atsRecordText({ wins: 14, losses: 12, pushes: 1 }), '14–12–1');
check('zero pushes left out', atsRecordText({ wins: 14, losses: 12, pushes: 0 }), '14–12');
check('box waits for the record', atsRecordHTML('CHA', 'basketball/nba/2027/30').includes('data-ats-key="basketball/nba/2027/30"'), true);
check('wording, full then short form', atsRecordHTML('CHA', 'basketball/nba/2027/30').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(), 'CHA – vs SpreadATS via ESPN');
check('credits ESPN', atsRecordHTML('CHA', 'basketball/nba/2027/30').includes('via ESPN'), true);
check('no key, no box', atsRecordHTML('CHA', null), '');

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nAll passed');
