// Run with: node tests/landing-picks.test.js
process.env.TZ = 'America/Los_Angeles';
const assert = require('assert');
const { whenText, liveGames } = require('../js/landing/live-picks.js');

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
  NBA: { picks: [pick('CLE', 'BOS'), pick('GSW', 'PHX'), pick('MIN', 'DEN')], info: [at('2026-12-29T01:00Z'), at('2026-12-28T19:00Z', { isLive: true }), null] },
});
assert.deepEqual(games.map(g => g.away), ['GSW', 'CLE', 'BAL']); // live first, then soonest; no finished or unmatched games
games.forEach(g => assert.deepEqual(Object.keys(g).sort(), ['away', 'home', 'isLive', 'sport', 'startTime'])); // the pick never gets through
assert.deepEqual(liveGames({}), []);
console.log('landing-picks: all checks passed');
