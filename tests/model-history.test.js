// Tests for js/model-history.js. Plain Node script (no test framework in
// this repo) -- run directly, exits non-zero on any failure.
//
// Run:
//     node tests/model-history.test.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

const { historyLogoHTML, historyResultClass, historyUnitsClass, historyUnitsText, historyDay, filterHistoryByRange } = require('../js/model-history.js');

let failures = 0;
function check(name, ok) {
  if (ok) return;
  failures++;
  console.error(`FAIL ${name}`);
}

// Without the team map the row still draws, with no broken image.
check('no map gives no logo', historyLogoHTML('nba', 'TOR') === '');

global.window = globalThis;
require('../internal/teams.js');

const logo = (sport, team) => (/teamlogos\/((?:mlb|nba|nfl)\/500\/\w+\.png)/.exec(historyLogoHTML(sport, team)) || [])[1];
check('NBA abbreviation', logo('nba', 'NYK') === 'nba/500/ny.png');
check('NBA legacy city name', logo('nba', 'Okla City') === 'nba/500/okc.png');
check('NFL Rams', logo('nfl', 'LA') === 'nfl/500/lar.png');
check('MLB White Sox', logo('mlb', 'CHW') === 'mlb/500/cws.png');
check('same letters differ by sport', logo('nfl', 'DET') !== logo('nba', 'DET'));

check('dark mode uses the dark mark', historyLogoHTML('mlb', 'SD').includes('class="team on-dark" src="https://a.espncdn.com/i/teamlogos/mlb/500-dark/sd.png"'));

const unknown = historyLogoHTML('nba', 'XYZ');
check('unknown team shows the league mark', unknown.includes('class="team-mark no-team"') && unknown.includes('leagues/500/nba.png'));
check('team name is escaped', !historyLogoHTML('', '<b>').includes('<b>'));

// Every pick in the published history has a team mark.
for (const sport of ['mlb', 'nba', 'nfl']) {
  const file = path.join(root, 'data', sport, 'predictions_history.json');
  if (!fs.existsSync(file)) continue;
  const teams = new Set(JSON.parse(fs.readFileSync(file, 'utf8')).picks.map(p => p.pick));
  for (const team of teams) check(`${sport} ${team} has a logo`, logo(sport, team));
}

check('Win', historyResultClass('Win') === 'up');
check('Loss', historyResultClass('Loss') === 'dn');
check('Push', historyResultClass('Push') === 'flat');
check('Pending', historyResultClass('Pending') === 'flat');
check('units tones', historyUnitsClass(0.98) === 'up' && historyUnitsClass(-1) === 'dn' && historyUnitsClass(0) === 'flat' && historyUnitsClass(null) === 'flat');
check('units text', historyUnitsText(0.977) === '+0.98u' && historyUnitsText(-1) === '-1.00u' && historyUnitsText(0) === '+0.00u' && historyUnitsText(null) === '—');

// Both pages that host Model History load the shared files.
for (const page of ['index.html', 'predictions.html']) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  for (const file of ['css/ledger.css', 'css/model-history.css', 'internal/teams.js', 'js/model-history.js']) check(`${page} loads ${file}`, html.includes(`"${file}?v=`));
}

// The Bankroll Portfolio shares the same ledger styles and team marks.
const portfolio = fs.readFileSync(path.join(root, 'internal/tracker.html'), 'utf8');
check('portfolio loads css/ledger.css', portfolio.includes('"../css/ledger.css?v='));
check('both portfolio tables use the ledger class', (portfolio.match(/<table class="log ledger/g) || []).length === 2);
for (const file of ['css/ledger.css', 'css/model-history.css', 'internal/tracker.css']) {
  check(`${file} has no left accent stripe`, !/border-left\s*:|inset\s+\d+px 0 0/.test(fs.readFileSync(path.join(root, file), 'utf8')));
}

// Time range filter, on the combined All tab and on one sport.
check('both date styles give the same day', historyDay('12/28/2026') === historyDay('2026-12-28'));
const now = new Date(2026, 11, 29);
const all = [
  { id: 'nba', _sport: 'nba', date: '2026-12-28' }, { id: 'nfl', _sport: 'nfl', date: '12/28/2026' },
  { id: 'nfl-edge', _sport: 'nfl', date: '12/22/2026' }, { id: 'nfl-8', _sport: 'nfl', date: '12/21/2026' },
  { id: 'nba-old', _sport: 'nba', date: '2026-04-07' }, { id: 'mlb', _sport: 'mlb', date: '4/7/2026' },
  { id: 'nfl-old', _sport: 'nfl', date: '9/17/2023' },
];
const ids = (range, picks = all, sport = 'all') => filterHistoryByRange(picks, range, sport, now).map(p => p.id).join();
check('all time keeps everything', ids('all') === all.map(p => p.id).join());
check('last 1 day is the latest day in every sport', ids('1') === 'nba,nfl');
check('last 7 days is inclusive', ids('7') === 'nba,nfl,nfl-edge');
check('season to date uses each sport\'s own season', ids('season') === 'nba,nfl,nfl-edge,nfl-8,mlb');
check('season to date on one sport', ids('season', [{ id: 'a', date: '2026-12-01' }, { id: 'b', date: '2026-04-07' }], 'nba') === 'a');
check('no picks', ids('7', []) === '');

if (failures) { console.error(`${failures} failed`); process.exit(1); }
console.log('model-history: all passed');
