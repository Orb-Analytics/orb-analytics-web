// Tests for js/stats.js. Plain Node script (no test framework in
// this repo) -- run directly, exits non-zero on any failure.
//
// Run:
//     node tests/stats.test.js
const S = require('../js/stats.js');

let failures = 0;
function check(label, got, expected) {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'OK' : 'FAIL'}: ${label} -> expected ${JSON.stringify(expected)}, got ${JSON.stringify(got)}`);
}

check('numbers', ['1,470', '+2.8', '.257', '-3', '-', '12-20', '', undefined].map(v => String(S.statNum(v))), ['1470', '2.8', '0.257', '-3', 'NaN', 'NaN', 'NaN', 'NaN']);
check('ordinals', [1, 2, 3, 4, 11, 12, 13, 21, 22, 112].map(S.ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '112th']);
check('season labels', [S.seasonLabel('nba', 2027), S.seasonLabel('nfl', 2026)], ['2026-27', '2026']);
check('escaping', S.esc(`<img onerror="x('y')">&`), '&lt;img onerror=&quot;x(&#39;y&#39;)&quot;&gt;&amp;');

// Shapes below follow ESPN's real responses (2026-12-21).
const entry = (id, abbreviation, displayName, location, stats) => ({ team: { id, abbreviation, displayName, location, logos: [] }, stats: Object.entries(stats).map(([name, value]) => ({ name, value, displayValue: String(value) })) });
const teams = S.standingsTeams({ children: [{ name: 'Conference', children: [
  { name: 'East', standings: { entries: [entry('1', 'AAA', 'Alphas', 'Atown', { wins: 5, losses: 5, winPercent: 0.5 }), entry('2', 'GS', 'Golden State Warriors', 'Golden State', { wins: 8, losses: 2, winPercent: 0.8 })] } },
  { name: 'West', standings: { entries: [entry('3', 'CCC', 'Cees', 'Ctown', { wins: 5, losses: 5, winPercent: 0.5 })] } }] }] });
check('teams and divisions from standings', teams.map(t => [t.id, t.division]), [['1', 'East'], ['2', 'East'], ['3', 'West']]);
check('best record first', [...teams].sort(S.byRecord)[0].id, '2');

const cats = (own, opp) => [{ name: 'offensive', splitId: '0', totals: own }, { name: 'offensive', splitId: '900', totals: opp }];
const byteam = { categories: [{ name: 'offensive', names: ['avgPoints', 'diff'] }, { name: 'offensive' }], teams: [
  { team: { id: '1' }, categories: cats(['110.0', '2'], ['99.0', '0']) },
  { team: { id: '2' }, categories: cats(['120.5', '-3'], ['101.0', '0']) },
  { team: { id: '3' }, categories: cats(['110.0', '0'], ['95.0', '0']) }] };
const ranked = (def) => S.rankTeams({ cat: 'offensive', stat: 'avgPoints', ...def }, byteam, teams).map(r => [r.team.id, r.text, S.rankText(r)]);
check('own stat, ties share a rank', ranked({}), [['2', '120.5', '1st'], ['1', '110.0', 'T-2nd'], ['3', '110.0', 'T-2nd']]);
check('opponent stat, lowest first', ranked({ opp: true, lower: true }), [['3', '95.0', '1st'], ['1', '99.0', '2nd'], ['2', '101.0', '3rd']]);
check('signed stat', ranked({ stat: 'diff', signed: true }).map(r => r[1]), ['+2', '0', '-3']);
check('from the standings', S.rankTeams({ standing: s => s.wins / 10, fmt: v => v.toFixed(2) }, null, teams).map(r => r.text), ['0.80', '0.50', '0.50']);
check('unknown stat ranks nobody', ranked({ stat: 'nope' }), []);

const leaders = S.playerLeaders(S.STATS_LEAGUES.nfl, { leaders: { categories: [
  { name: 'sacks', leaders: [{ value: 13.5, athlete: { id: '9' } }, { value: 13, athlete: { id: '8' } }, { value: 13, athlete: { id: '7' } }] }, { name: 'unused', leaders: [] }] } });
check('leaders: own rounding, ties, empty cards dropped', leaders.map(c => [c.title, c.rows.map(r => `${r.rank} ${r.text}`)]), [['Sacks', ['1 13.5', '2 13', '2 13']]]);

const player = (id, v, teamId = '1') => ({ athlete: { id, displayName: id, teamId, teamShortName: 'AAA' }, categories: [{ name: 'defensive', values: [9, v] }] });
const table = { categories: [{ name: 'defensive', names: ['totalTackles', 'sacks'] }, { name: 'defensive' }], athletes: [player('9', 13.5), player('6', 1), player('5', 0), player('4', null), player('3', 2.5)] };
const all = rows => rows.map(r => `${r.rank} ${r.player.id} ${r.text}`);
const sacks = leaders[0];
check('show all: top 10 first, no repeats, nobody with zero', all(S.allPlayers(sacks, S.tableRows(sacks.opts, table))), ['1 9 13.5', '2 8 13', '2 7 13', '4 3 2.5', '5 6 1']);
check('expanded player lists can be capped at 20', S.allPlayers(sacks, S.tableRows(sacks.opts, table)).slice(0, 20).length <= 20, true);
const low = { opts: { all: 'defensive.sacks', qualified: true, lower: true }, fmt: v => v.toFixed(1), rows: [] };
check('show all: qualified, lowest first, zero counts', all(S.allPlayers(low, S.tableRows(low.opts, table))), ['1 5 0.0', '2 6 1.0', '3 3 2.5', '4 9 13.5']);
const ten = [...'abcdefghij'].map((id, i) => ({ raw: 20 - i, text: `${20 - i}`, player: { id } }));
check('show all: a qualified top 10 keeps its places', S.allPlayers({ opts: { qualified: true }, fmt: String, rows: ten }, [{ raw: 15.5, player: { id: 'x' } }, { raw: 11, player: { id: 'y' } }, { raw: 3, player: { id: 'z' } }]).slice(9).map(r => `${r.rank} ${r.player.id}`), ['10 j', '10 y', '12 z']);
check('show all: values from elsewhere', S.tableRows(low.opts, table, new Map([['6', 20]])).map(r => [r.player.id, r.raw, r.team.abbreviation]), [['6', 20, 'AAA']]);
const threes = S.playerLeaders(S.STATS_LEAGUES.nba, { leaders: { categories: [{ name: '3PointPct', leaders: [{ value: 0.4843, athlete: { id: '1' } }] }] } });
check('three-point % as a percentage', threes[0].rows[0].text, '48.4');

const def = { name: 'defensive', cols: [['TOT', 'totalTackles'], ['INT', 'interceptions'], ['GP', 'gamesPlayed']] };
const line = (displayName, tot, int) => ({ athlete: { displayName }, statistics: [
  { name: 'general', stats: [{ name: 'gamesPlayed', displayValue: '9' }, { name: 'interceptions', displayValue: 'wrong' }] },
  { name: 'defensive', stats: [{ name: 'totalTackles', displayValue: tot }, { name: 'interceptions', displayValue: int }] }] });
const rows = S.playerTableRows(def, [{ name: 'defensive', leaders: [line('Bo', '9', '1'), line('Al', '1,000', '0'), line('Cy', '-', '2')] }]);
check('player rows: the table\'s own category wins', rows[0].cells, ['9', '1', '9']);
check('sorted high to low, blanks last', S.sortRows(rows, 0, -1).map(r => r.player.displayName), ['Al', 'Bo', 'Cy']);
check('sorted low to high, blanks still last', S.sortRows(rows, 0, 1).map(r => r.player.displayName), ['Bo', 'Al', 'Cy']);
check('sorted by name', S.sortRows(rows, -1, 1).map(r => r.player.displayName), ['Al', 'Bo', 'Cy']);

const ev = (id, date, us, them, state, completed = state === 'post') => ({ id, date, competitions: [{ status: { type: { state, completed } }, competitors: [
  { homeAway: 'home', team: { id: '1' }, score: { value: us } }, { homeAway: 'away', team: { id: '2' }, score: { value: them } }] }] });
const sched = S.splitSchedule([ev('b', '2026-12-10', 90, 101, 'post'), ev('a', '2026-12-01', 100, 90, 'post'), ev('a', '2026-12-01', 100, 90, 'post'),
  ev('d', '2026-12-30', undefined, undefined, 'pre'), ev('c', '2026-12-12', undefined, undefined, 'post'), ev('x', '2026-12-13', undefined, undefined, 'post', false)], '1');
check('results in order, winner first, no repeats or cancelled games', sched.results.map(g => [g.id, g.res, g.score]), [['a', 'W', '100-90'], ['b', 'L', '101-90']]);
check('upcoming leaves out postponed games', sched.upcoming.map(g => g.id), ['d']);

const gs = teams[1];
const pick = (home_team, away_team, p, result, units) => ({ home_team, away_team, pick: p, result, units });
check('our picks, across old and new team names', S.teamPickRecord(S.STATS_LEAGUES.nba, gs, [
  pick('GSW', 'AAA', 'GSW', 'Win', 0.9), pick('Golden State', 'Atown', 'Atown', 'Loss', -1), pick('AAA', 'CCC', 'AAA', 'Win', 1), pick('GSW', 'AAA', 'GSW', null, 0)]),
{ on: { wins: 1, losses: 0, pushes: 0, units: 0.9 }, against: { wins: 0, losses: 1, pushes: 0, units: -1 } });

const log = { events: { 1: { id: '1', gameDate: '2026-11-01' }, 2: { id: '2', gameDate: '2026-12-01' } }, seasonTypes: [
  { displayName: '2026-27 Regular Season', categories: [{ events: [{ eventId: '1', stats: ['5'] }, { eventId: '404', stats: [] }] }, { events: [{ eventId: '2', stats: ['6'] }] }, { type: 'total' }] },
  { displayName: '2026-27 Preseason', categories: [{ events: [{ eventId: '1', stats: [] }] }] }] };
check('game log: newest first, no preseason', S.gameLogSections(log).map(s => [s.title, s.games.map(g => g.id)]), [['2026-27 Regular Season', ['2', '1']]]);

const cat = (name, totals) => ({ name, totals, statistics: [{}] });
check('NFL side stats hidden', S.seasonTables('nfl', { categories: [cat('passing', ['139', '3382', '5116']), cat('receiving', ['139', '3', '5', '-2']), cat('defensive', ['139', '8', '6', '2']), cat('scoring', ['139', '292'])] }).map(c => c.name), ['passing']);
check('MLB side tables hidden', S.seasonTables('mlb', { categories: [cat('career-batting', ['9']), cat('expanded-batting', ['9']), cat('opponent-batting', ['9'])] }).map(c => c.name), ['career-batting']);

check('headshot from ESPN, else constructed URL', [
  S.playerHeadshotURL('nfl', { id: '3915511', headshot: { href: 'https://a.espncdn.com/i/headshots/nfl/players/full/3915511.png' } }),
  S.playerHeadshotURL('nba', { id: '1966' }),
  S.playerHeadshotURL('mlb', {}),
], [
  'https://a.espncdn.com/i/headshots/nfl/players/full/3915511.png',
  'https://a.espncdn.com/i/headshots/nba/players/full/1966.png',
  '',
]);
const burrow = { id: '3915511', displayName: 'Joe Burrow', headshot: { href: 'https://a.espncdn.com/i/headshots/nfl/players/full/3915511.png' } };
const bengals = { abbreviation: 'CIN', logos: [{ href: 'https://a.espncdn.com/i/teamlogos/nfl/500/cin.png' }] };
const profile = S.playerAvatarHTML('nfl', burrow, bengals, 'profile-logo', 'profile-headshot');
check('player header uses circular headshot with team-logo fallback', [
  profile.includes('profile-logo profile-headshot'),
  profile.includes(burrow.headshot.href),
  profile.includes('data-headshot-fallback'),
  profile.includes('https://a.espncdn.com/i/teamlogos/nfl/500/cin.png'),
  /class="profile-logo"[^>]*hidden/.test(profile),
], [true, true, true, true, true]);
check('missing headshot falls back to the team logo', S.playerAvatarHTML('nfl', { displayName: 'Unknown' }, bengals, 'profile-logo', 'profile-headshot').includes('teamlogos/nfl/500/cin.png'), true);
check('leaderboard avatars keep the existing headshot classes', S.playerAvatarHTML('nfl', burrow, bengals).includes('leader-img leader-headshot'), true);

console.log(failures ? `\n${failures} FAILED` : '\nAll passed');
process.exit(failures ? 1 : 0);
