// The landing intro's top half: the next game with a current pick, each team's side drawn like an Orb Pack card, and
// tiles for the others. The pick itself stays hidden. With no live picks, one dot for every past pick takes its place.
// The NFL, NBA and MLB loaders call orbLandingPicks() with the picks and ESPN game info they already have, and
// js/orb-roi-ticker.js calls orbLandingHistory() with the pick history, so nothing is fetched twice.
// predictions.html has no intro and doesn't load this file.
(function (global) {
  'use strict';

  const MAX_TILES = 3; // beyond that, the last one says "+N more picks"
  // Model abbreviations that differ from ESPN's.
  const ESPN_NAMES = {
    NFL: { WAS: 'wsh', LA: 'lar' },
    NBA: { GSW: 'gs', NOP: 'no', NYK: 'ny', SAS: 'sa', UTA: 'utah', WAS: 'wsh' },
    MLB: { CWS: 'chw', WAS: 'wsh', SDP: 'sd', OAK: 'ath' },
  };
  const espnName = (sport, team) => ESPN_NAMES[sport][team] || String(team).toLowerCase();

  function dayText(d, now) {
    const midnight = t => new Date(t.getFullYear(), t.getMonth(), t.getDate());
    const days = Math.round((midnight(d) - midnight(now)) / 864e5);
    return days === 0 ? 'Today'
      : days > 0 && days < 7 ? d.toLocaleDateString('en-US', { weekday: 'short' })
      : [d.getDate(), d.getMonth() + 1].map(n => String(n).padStart(2, '0')).join('/');
  }
  // "Today 5:00 PM", "Thu 5:15 PM", or "12/01 5:15 PM" (day/month) a week or more out. Viewer's time zone.
  function whenText(iso, now = new Date()) {
    const d = new Date(iso);
    return `${dayText(d, now)} ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
  }

  // Games that haven't finished, in-progress ones first, then by start time. A pick with no matching ESPN game is
  // left out: it may be left over from an old slate. Only the matchup and score are kept, never the pick.
  function liveGames(bySport) {
    return Object.entries(bySport)
      .flatMap(([sport, { picks, info }]) => picks.map((p, i) => ({ sport, away: p.away_team, home: p.home_team, li: info[i] })))
      .filter(g => g.li && !g.li.isFinal && g.li.startTime)
      .map(({ li, ...g }) => ({
        ...g, isLive: !!li.isLive, startTime: li.startTime,
        ...(li.isLive && { score: `${li.awayScore} – ${li.homeScore}`, status: li.statusText || '' }),
      }))
      .sort((a, b) => b.isLive - a.isLive || new Date(a.startTime) - new Date(b.startTime));
  }

  // Every past pick, oldest first, as Win, Loss or Push. Dates come as 2026-04-07 or 9/17/2023.
  function resultsInOrder(picks) {
    const day = p => {
      const [a, b, c] = String(p.date).split(/[-/]/).map(Number);
      return a > 1000 ? a * 1e4 + b * 100 + c : c * 1e4 + a * 100 + b;
    };
    return picks.filter(p => ['Win', 'Loss', 'Push'].includes(p.result)).sort((p, q) => day(p) - day(q)).map(p => p.result);
  }

  if (typeof module !== 'undefined') { module.exports = { whenText, liveGames, resultsInOrder, espnName }; return; }

  const hero = document.getElementById('top');
  const nextGame = document.getElementById('nextGame');
  const art = document.getElementById('nextArt');
  const tiles = document.getElementById('landingPicks');
  const dots = document.getElementById('landingDots');
  const enter = document.getElementById('enterSite');
  if (!hero || !nextGame) return;

  function el(tag, cls, ...children) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.append(...children);
    return e;
  }
  function picture(cls, src, onError) {
    const img = el('img', cls);
    img.alt = '';
    img.addEventListener('error', onError || (() => img.remove()));
    img.src = src;
    return img;
  }
  function teamLogo(g, side, size, cls) {
    const name = espnName(g.sport, g[side]);
    return picture(cls, `https://a.espncdn.com/combiner/i?img=/i/teamlogos/${g.sport.toLowerCase()}/500/${name === 'ath' ? 'oak' : name}.png&h=${size}&w=${size}`);
  }
  // A team's logo with its abbreviation underneath.
  function teamMark(g, side) {
    return el('span', 'team', el('span', 'disc', teamLogo(g, side, 320)), el('b', 'team-abbr', g[side]));
  }
  // One team's side of the big game: its color and faded logo, its featured player (or its logo), and a name plate.
  function cardSide(g, side) {
    const team = espnName(g.sport, g[side]);
    const color = OrbTeamColors.logoColor(g.sport, team);
    const ink = OrbTeamColors.inkOn(color);
    hero.style.setProperty(`--${side}-ink`, ink);
    const player = OrbFeaturedPlayers.featuredPlayer(g.sport, team);
    const plate = el('span', `plate is-${side}`, el('b', '', g[side]), ...(player ? [el('span', '', player.name)] : []));
    const back = el('span', `card-back is-${side}`, teamLogo(g, side, 500, 'card-logo'));
    const logoOnly = () => el('span', `card-player is-${side} is-logo`, el('span', 'disc', teamLogo(g, side, 320)));
    const front = player ? el('span', `card-player is-${side}`) : logoOnly();
    if (player) front.append(picture('', player.src, () => { front.replaceWith(logoOnly()); plate.lastChild.remove(); }));
    [back, plate].forEach(e => { e.style.setProperty('--team', color); e.style.setProperty('--ink', ink); });
    return { back, front, plate };
  }
  // The blurred bar and lock from the big game, smaller.
  function hiddenPick() {
    const bar = el('i');
    bar.setAttribute('aria-hidden', 'true');
    return el('span', 'tile-pick', bar, nextGame.querySelector('.next-pick svg').cloneNode(true));
  }
  // A smaller game: both logos on their teams' colors, split down the middle, with the time and hidden pick below.
  function pickTile(g) {
    const tile = el('span', 'tile', el('span', 'tile-sides', teamMark(g, 'away'), teamMark(g, 'home')),
      el('span', 'tile-info', el('span', 'tile-when'), hiddenPick()));
    for (const side of ['away', 'home']) tile.style.setProperty(`--${side}`, OrbTeamColors.logoColor(g.sport, espnName(g.sport, g[side])));
    return tile;
  }

  // What the main button opens. js/landing/app.js words it for signed-in and signed-out visitors.
  function setEnter(what) {
    enter.dataset.shows = what;
    if (global.orbEnterLabel) global.orbEnterLabel();
  }

  const bySport = {};
  let shown = '';  // the games on screen; a refresh with the same ones changes only the text, so logos don't flicker
  function renderPicks(games) {
    const [next, ...rest] = games;
    const extra = rest.length > MAX_TILES ? rest.length - (MAX_TILES - 1) : 0;
    const small = extra ? rest.slice(0, MAX_TILES - 1) : rest;
    const key = JSON.stringify(games.map(g => [g.sport, g.away, g.home, g.startTime]));
    if (key !== shown) {
      shown = key;
      const [away, home] = [cardSide(next, 'away'), cardSide(next, 'home')];
      // Back to front. Nothing but the sheen goes over the players.
      art.replaceChildren(away.back, home.back, el('i', 'card-diamonds'), el('i', 'card-wash'),
        away.front, home.front, el('i', 'card-sheen is-away'), el('i', 'card-sheen is-home'));
      nextGame.querySelector('.next-teams').replaceChildren(away.plate, home.plate);
      tiles.replaceChildren(...small.map(pickTile));
      if (extra) tiles.append(el('span', 'tile tile-more', el('b', '', `+${extra}`), 'more picks'));
      tiles.classList.toggle('is-single', rest.length === 1);
    }
    nextGame.querySelector('.next-label').textContent =
      next.isLive ? ['Live', next.status].filter(Boolean).join(' · ') : games.length === 1 ? 'Our one live pick' : 'Next pick';
    nextGame.querySelector('.next-when').textContent = next.isLive ? next.score : whenText(next.startTime);
    small.forEach((g, i) => {
      tiles.children[i].querySelector('.tile-when').textContent = g.isLive ? `Live ${g.score}` : whenText(g.startTime).replace(/^Today /, '');
    });
    setEnter(`${games.length} live pick${games.length === 1 ? '' : 's'}`);
  }

  // One dot per pick, drawn as zero-length lines with round caps: three paths instead of a thousand circles.
  let results = null;
  const phone = matchMedia('(max-width: 768px)');
  function renderDots() {
    if (!results) return;
    const cols = phone.matches ? 34 : 48;
    const paths = { Win: '', Loss: '', Push: '' };
    results.forEach((r, i) => { paths[r] += `M${i % cols * 4 + 2} ${Math.floor(i / cols) * 4 + 2}h0`; });
    const count = r => results.filter(x => x === r).length.toLocaleString('en-US');
    const plural = (n, one, many) => `${n} ${n === '1' ? one : many}`;
    const texts = { Win: plural(count('Win'), 'win', 'wins'), Loss: plural(count('Loss'), 'loss', 'losses'), Push: plural(count('Push'), 'push', 'pushes') };
    const height = Math.ceil(results.length / cols) * 4;
    dots.querySelector('.dots-wall').innerHTML =
      `<svg viewBox="0 0 ${cols * 4} ${height}" role="img" aria-label="One dot per pick, oldest first: ${Object.values(texts).join(', ')}">` +
      Object.entries(paths).map(([r, d]) => `<path class="is-${r.toLowerCase()}" d="${d}"/>`).join('') + '</svg>';
    dots.querySelector('.dots-key').replaceChildren(...Object.entries(texts).filter(([r]) => paths[r])
      .map(([r, text]) => el('span', `is-${r.toLowerCase()}`, text)));
  }
  phone.addEventListener('change', renderDots);

  // Waits for all three leagues, so a later game never flashes first. A league that hasn't answered in time is skipped.
  const LEAGUES = 3;
  let waited = false;
  function render() {
    const games = liveGames(bySport);
    if (!waited && Object.keys(bySport).length < LEAGUES) return;
    if (!games.length && !results) return; // still loading: the logo stays up
    hero.dataset.view = games.length ? 'picks' : 'dots';
    nextGame.hidden = art.hidden = !games.length;
    tiles.closest('.low-panel').hidden = games.length < 2;
    dots.hidden = !!games.length;
    if (games.length) renderPicks(games);
    else {
      renderDots();
      setEnter('past picks');
    }
  }
  setTimeout(() => { waited = true; render(); }, 4000);

  global.orbLandingPicks = function (sport, picks, info) {
    bySport[sport] = { picks, info };
    render();
  };
  global.orbLandingHistory = function (picks) {
    results = resultsInOrder(picks);
    render();
  };

  // Enter site opens what the screen was about: today's picks for every league, or the past ones.
  // Continue with Google (js/landing/app.js) does the same.
  global.orbLandingView = function () {
    global.switchSport('all');
    global.switchView(hero.dataset.view === 'dots' ? 'history' : 'today');
  };
  enter.addEventListener('click', global.orbLandingView);
  [nextGame, tiles].forEach(b => b.addEventListener('click', () => enter.click()));
})(typeof window !== 'undefined' ? window : globalThis);
