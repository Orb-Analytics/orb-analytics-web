// Checks for the Glance display images. Run: node tests/glance.test.js
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const game = (away, home, { state = 'pre', name = 'STATUS_SCHEDULED', score = [0, 0], period = 0, clock = '0:00', short = '', ball, date = '2027-01-03T21:25Z' } = {}) => ({
  date,
  status: { period, displayClock: clock, type: { state, name, completed: name === 'STATUS_FINAL', shortDetail: short } },
  competitions: [{
    situation: ball && { possession: ball },
    competitors: [
      { homeAway: 'home', score: String(score[1]), team: { id: 'H', abbreviation: home } },
      { homeAway: 'away', score: String(score[0]), team: { id: 'A', abbreviation: away } },
    ],
  }],
});
const pick = (away, home, side, spread, line, more = {}) => ({ away_team: away, home_team: home, pick: side, has_pick: true, spread, line, ...more });

(async () => {
  const file = path.join(__dirname, '../scripts/glance/worker.js');
  const tmp = path.join(require('os').tmpdir(), `glance-${process.pid}.mjs`);
  fs.copyFileSync(file, tmp);
  const g = await import(tmp);
  fs.unlinkSync(tmp);
  const now = Date.parse('2027-01-03T17:00Z');
  const nfl = pick('DET', 'CHI', 'DET', 4.5, 111);

  let p = g.toPick('NFL', nfl, game('DET', 'CHI'), now);
  assert.deepEqual([p.day, p.time, p.pick, p.bet, p.odds, p.score], ['TODAY', '1:25', 'DET', '+4.5', '+111', undefined]);
  p = g.toPick('NFL', nfl, game('DET', 'CHI'), now - 2 * 864e5);
  assert.equal(p.day, 'SUN');

  // Live: score, clock and, for the NFL only, the ball.
  const live = { state: 'live', name: 'STATUS_IN_PROGRESS', score: [17, 20], period: 4, clock: '2:31', ball: 'A' };
  const inGame = (o = {}) => game('DET', 'CHI', { ...live, state: 'in', ...o });
  p = g.toPick('NFL', nfl, inGame(), now);
  assert.deepEqual([p.state, p.score, p.clock, p.ball], ['live', '17-20', '4TH 2:31', 'away']);
  assert.equal(g.toPick('NFL', nfl, inGame({ ball: 'H' }), now).ball, 'home');
  assert.equal(g.toPick('NFL', nfl, inGame({ ball: null }), now).ball, undefined);
  assert.equal(g.toPick('NBA', nfl, inGame(), now).ball, undefined);
  assert.equal(g.toPick('NFL', nfl, inGame({ name: 'STATUS_HALFTIME' }), now).clock, 'HALF');
  assert.equal(g.toPick('NBA', nfl, inGame({ period: 6 }), now).clock, '2OT 2:31');
  assert.equal(g.toPick('MLB', nfl, inGame({ short: 'Bot 7th' }), now).clock, 'BOT 7');

  // Finals are graded against the picked side's own spread, or the moneyline for MLB.
  const final = (a, h) => game('DET', 'CHI', { state: 'post', name: 'STATUS_FINAL', score: [a, h] });
  assert.equal(g.toPick('NFL', nfl, final(20, 24), now).result, 'WIN');
  assert.equal(g.toPick('NFL', nfl, final(20, 25), now).result, 'LOSS');
  assert.equal(g.toPick('NFL', pick('DET', 'CHI', 'CHI', -5, -110), final(20, 25), now).result, 'PUSH');
  assert.equal(g.toPick('MLB', pick('DET', 'CHI', 'DET', null, 120), final(4, 3), now).result, 'WIN');
  assert.equal(g.toPick('NFL', nfl, game('DET', 'CHI', { state: 'post', name: 'STATUS_POSTPONED' }), now).time, 'PPD');
  assert.equal(g.toPick('NFL', nfl, undefined, now).time, 'TBD');

  // Few picks repeat over the addresses; with many, live ones stay and every other one gets a turn.
  const few = [{ n: 1 }, { n: 2 }];
  assert.deepEqual([0, 1, 2, 3, 4].map(s => g.forSlot(few, s, 5, now).n), [1, 2, 1, 2, 1]);
  const many = Array.from({ length: 12 }, (_, n) => ({ n, state: n < 2 ? 'live' : 'pre' }));
  const seen = new Set();
  for (let t = 0; t < 10; t++) {
    const shown = [0, 1, 2, 3, 4].map(s => g.forSlot(many, s, 5, now + t * 4 * 60e3).n);
    assert.deepEqual(shown.slice(0, 2), [0, 1]);
    assert.equal(new Set(shown).size, 5);
    shown.forEach(n => seen.add(n));
  }
  assert.equal(seen.size, 12);

  // The whole path, with the feeds and ESPN replaced: a real PNG, order, dropped old finals, outages.
  let feeds, boards;
  global.fetch = async url => {
    const l = /data\/(\w+)\//.exec(url);
    const body = l ? feeds && (feeds[l[1]] || { picks: [] }) : boards && { events: boards };
    return body ? Response.json(body) : new Response('', { status: 503 });
  };
  const get = async (at = '/1.png') => {
    const r = await g.default.fetch(new Request('http://x' + at), {});
    return { status: r.status, type: r.headers.get('content-type'), body: Buffer.from(await r.arrayBuffer()) };
  };
  const offline = await get();
  assert.equal(offline.type, 'image/png');
  assert.equal(offline.body.subarray(1, 4).toString(), 'PNG');
  assert.deepEqual([offline.body.readUInt32BE(16), offline.body.readUInt32BE(20)], [64, 32]);
  feeds = {};
  assert.notDeepEqual((await get()).body, offline.body); // "NO PICKS" isn't "OFFLINE"

  const later = now + 60 * 60e3;
  feeds = { nfl: { picks: [
    pick('NE', 'NYJ', 'NE', 2.5, -110, { game_id: '2026_17_NE_NYJ' }),
    pick('WAS', 'JAX', 'WAS', 6.5, 100, { game_id: '2026_17_WAS_JAX' }),
    pick('DET', 'CHI', 'DET', 4.5, 111, { game_id: '2026_17_DET_CHI' }),
    pick('KC', 'LAC', null, null, null, { has_pick: false })] } };
  boards = [
    game('NE', 'NYJ', { state: 'post', name: 'STATUS_FINAL', date: '2027-01-01T01:15Z' }),
    game('WSH', 'JAX', { date: '2027-01-03T18:00Z' }),
    game('DET', 'CHI', { ...live, state: 'in' })];
  const { picks } = await g.loadPicks(later);
  assert.deepEqual(picks.map(x => x.pick), ['DET', 'WAS']);
  assert.equal(picks[1].awayKey, 'WSH');

  // Any address gives a picture: the Glance app rejects one that answers 404.
  Date.now = () => later + 20 * 60e3; // past the memory of the empty feeds above
  const first = (await get('/1.png')).body, second = (await get('/2.png')).body;
  assert.notDeepEqual(first, second);
  for (const at of ['/', '/1', '/1.png/', '/1.png%20', '//1.png', '/1.png?x=2', '/favicon.ico']) {
    const r = await get(at);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, first, at);
  }
  assert.deepEqual((await get('/2.png/')).body, second);

  // League tables: their own picks only, two different screens, and a message when there are none.
  const [t1, t2, none] = [await get('/nfl-1.png'), await get('/nfl-2.png'), await get('/nba-1.png')].map(r => r.body);
  assert.equal(new Set([t1, t2, none, first].map(b => b.toString('hex'))).size, 4);
  assert.deepEqual((await get('/NFL-1.png/')).body, t1);
  assert.deepEqual((await get('/nfl.png')).body, t1);
  const color = (px, x, y) => [...px.subarray((y * 64 + x) * 3, (y * 64 + x) * 3 + 3)].join();
  const scoreColor = p => { // the last lit dot on the only row, under the league title
    const px = g.drawTable('NFL', [p], 1);
    for (let x = 63; x > 32; x--) for (let y = 7; y < 12; y++) if (color(px, x, y) !== '0,0,0') return color(px, x, y);
  };
  assert.equal(scoreColor(g.toPick('NFL', nfl, inGame(), now)), '0,220,90');                   // 17-20 at +4.5
  assert.equal(scoreColor(g.toPick('NFL', nfl, inGame({ score: [17, 24] }), now)), '255,70,60');
  p = g.toPick('NFL', pick('DET', 'CHI', 'CHI', -4.5, -110), inGame(), now);
  assert.deepEqual([p.mine, p.margin], ['20-17', -1.5]);

  // Every team the feeds have used has a logo, so a renamed one shows up here.
  const src = fs.readFileSync(file, 'utf8');
  const logos = JSON.parse(/^const LOGOS = (.*);$/m.exec(src)[1]);
  const colors = JSON.parse(/^const COLORS = (.*);$/m.exec(src)[1]);
  assert.equal(Object.keys(logos).length, 92);
  assert.deepEqual(Object.keys(colors).sort(), Object.keys(logos).sort());
  for (const league of ['NFL', 'NBA', 'MLB']) {
    const dir = path.join(__dirname, '../data', league.toLowerCase());
    const teams = ['predictions.json', 'predictions_history.json']
      .flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f))).picks)
      .flatMap(x => [x.home_team, x.away_team]).filter(t => /^[A-Z]{2,4}$/.test(t));
    for (const t of new Set(teams)) {
      const key = g.toPick(league, pick(t, t, t, 1, 1), undefined, now).homeKey;
      assert(logos[`${league}:${key}`], `no logo for ${league} ${t}`);
    }
  }
  console.log('glance tests passed');
})().catch(e => { console.error(e); process.exit(1); });
