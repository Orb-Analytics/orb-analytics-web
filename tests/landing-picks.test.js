// Run with: node tests/landing-picks.test.js
process.env.TZ = 'America/Los_Angeles';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { whenText, liveGames, resultsInOrder, espnName } = require('../js/landing/live-picks.js');
const { TEAMS, LOGOS, MIN_GAP, gap, matchColors, logoColor, inkOn } = require('../js/landing/team-colors.js');
const { PLAYERS, featuredPlayer } = require('../js/landing/featured-players.js');

const now = new Date('2026-12-28T20:00:00Z'); // Monday noon Pacific
const text = iso => whenText(iso, now).replace(/\u202f/g, ' ');
assert.equal(text('2026-12-29T01:00:00Z'), 'Today 5:00 PM'); // already Tuesday in UTC
assert.equal(text('2026-12-29T18:00:00Z'), 'Tue 10:00 AM');
assert.equal(text('2027-01-01T01:15:00Z'), 'Thu 5:15 PM');
assert.equal(text('2027-01-04T01:20:00Z'), 'Sun 5:20 PM');
assert.equal(text('2027-01-05T01:15:00Z'), '04/01 5:15 PM'); // a week out: "Mon" would read as today

const pick = (away_team, home_team) => ({ away_team, home_team, pick: home_team, spread: -3.5, line: -110 });
const at = (startTime, extra) => ({ isLive: false, isFinal: false, startTime, ...extra });
const games = liveGames({
  NFL: { picks: [pick('BAL', 'CIN'), pick('SF', 'KC')], info: [at('2027-01-01T01:15Z'), at('2026-12-27T21:25Z', { isFinal: true })] },
  NBA: { picks: [pick('CLE', 'BOS'), pick('GSW', 'PHX'), pick('MIN', 'DEN')], info: [at('2026-12-29T01:00Z'), at('2026-12-28T19:00Z', { isLive: true, awayScore: 54, homeScore: 60, statusText: '4:12 - 3rd Quarter', isCorrect: true }), null] },
});
assert.deepEqual(games.map(g => g.away), ['GSW', 'CLE', 'BAL']); // live first, then soonest; no finished or unmatched games
// The pick, and whether it's winning, never gets through.
const keys = ['away', 'home', 'isLive', 'sport', 'startTime'];
games.forEach(g => assert.deepEqual(Object.keys(g).sort(), g.isLive ? [...keys.slice(0, 3), 'score', 'sport', 'startTime', 'status'] : keys));
assert.equal(games[0].score, '54 – 60');
assert.deepEqual(liveGames({}), []);

// Dots: both date formats, oldest first, ungraded picks left out.
assert.deepEqual(resultsInOrder([
  { date: '2026-04-07', result: 'Win' }, { date: '9/17/2023', result: 'Loss' }, { date: '12/1/2025', result: 'Push' }, { date: '2026-12-29', result: null },
]), ['Loss', 'Push', 'Win']);

// Every matchup gets two colors that can be told apart, and white text reads on all of them.
const lum = hex => [0.2126, 0.7152, 0.0722].reduce((sum, w, i) => {
  const v = parseInt(hex.slice(i * 2, i * 2 + 2), 16) / 255;
  return sum + w * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
}, 0);
for (const [sport, count] of [['NFL', 32], ['NBA', 30], ['MLB', 30]]) {
  const teams = Object.keys(TEAMS[sport]);
  assert.equal(teams.length, count);
  teams.forEach(t => TEAMS[sport][t].split(' ').forEach(hex => assert(1.05 / (lum(hex) + 0.05) >= 4.5, `${sport} ${t} ${hex}`)));
  teams.forEach(a => teams.forEach(h => {
    if (a !== h) assert(gap(...matchColors(sport, a, h).map(c => c.slice(1))) >= MIN_GAP, `${sport} ${a} @ ${h}`);
  }));
}
assert(TEAMS.NBA[espnName('NBA', 'GSW')] && TEAMS.NFL[espnName('NFL', 'WAS')] && TEAMS.MLB[espnName('MLB', 'CWS')]);

// The big game's sides: every team has its logo's color, and the name plate's text reads on it (3:1, large bold text).
const lumOf = hash => lum(hash === '#fff' ? 'ffffff' : hash.slice(1));
for (const sport of Object.keys(TEAMS)) {
  assert.deepEqual(Object.keys(LOGOS[sport]).sort(), Object.keys(TEAMS[sport]).sort());
  Object.keys(LOGOS[sport]).forEach(t => {
    const [a, b] = [lumOf(logoColor(sport, t)), lumOf(inkOn(logoColor(sport, t)))].sort((x, y) => y - x);
    assert((a + 0.05) / (b + 0.05) >= 3, `${sport} ${t} name plate`);
  });
}
assert.equal(logoColor('NBA', 'nope'), '#3C0183');

// Featured players are listed under real teams and their images exist. Anyone else gets the team logo.
for (const [sport, teams] of Object.entries(PLAYERS)) {
  for (const t of Object.keys(teams)) {
    const { name, src } = featuredPlayer(sport, t);
    assert(TEAMS[sport][t] && name, `${sport} ${t}`);
    assert(fs.existsSync(path.join(__dirname, '..', src)), src);
  }
}
assert.equal(featuredPlayer('NBA', 'nope'), null);
console.log('landing-picks: all checks passed');
