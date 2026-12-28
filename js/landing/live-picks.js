// Live picks on the landing intro: each game with a current pick, with the pick itself hidden.
// The NFL, NBA and MLB loaders call orbLandingPicks() with the picks and ESPN game info they already have, so
// nothing is fetched twice. predictions.html has no intro and doesn't load this file.
(function (global) {
  'use strict';

  const MAX_ROWS = 4;
  // Model abbreviations that differ from ESPN's logo names.
  const LOGO_NAMES = {
    NFL: { WAS: 'wsh', LA: 'lar' },
    NBA: { GSW: 'gs', NOP: 'no', NYK: 'ny', SAS: 'sa', UTA: 'utah', WAS: 'wsh' },
    MLB: { CWS: 'chw', WAS: 'wsh', ATH: 'oak' },
  };

  // "Today 5:00 PM", "Thu 5:15 PM", or "12/01 5:15 PM" (day/month) a week or more out. Viewer's time zone.
  function whenText(iso, now = new Date()) {
    const d = new Date(iso);
    const midnight = t => new Date(t.getFullYear(), t.getMonth(), t.getDate());
    const days = Math.round((midnight(d) - midnight(now)) / 864e5);
    const day = days === 0 ? 'Today'
      : days > 0 && days < 7 ? d.toLocaleDateString('en-US', { weekday: 'short' })
      : [d.getDate(), d.getMonth() + 1].map(n => String(n).padStart(2, '0')).join('/');
    return `${day} ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
  }

  // Games that haven't finished, in-progress ones first, then by start time. A pick with no matching ESPN game is
  // left out: it may be left over from an old slate. Only the matchup is kept, never the pick.
  function liveGames(bySport) {
    return Object.entries(bySport)
      .flatMap(([sport, { picks, info }]) => picks.map((p, i) => ({ sport, away: p.away_team, home: p.home_team, li: info[i] })))
      .filter(g => g.li && !g.li.isFinal && g.li.startTime)
      .map(({ li, ...g }) => ({ ...g, isLive: !!li.isLive, startTime: li.startTime }))
      .sort((a, b) => b.isLive - a.isLive || new Date(a.startTime) - new Date(b.startTime));
  }

  if (typeof module !== 'undefined') { module.exports = { whenText, liveGames }; return; }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  function logos(sport, team) {
    const name = LOGO_NAMES[sport][team] || String(team).toLowerCase();
    return ['light', 'dark'].map(mode => {
      const img = el('img', `live-logo-${mode}`);
      img.alt = team;
      img.width = img.height = 32;
      img.loading = 'lazy';
      img.addEventListener('error', () => img.replaceWith(el('b', img.className, team)));
      img.src = `https://a.espncdn.com/combiner/i?img=/i/teamlogos/${sport.toLowerCase()}/500${mode === 'dark' ? '-dark' : ''}/${encodeURIComponent(name)}.png&h=96&w=96`;
      return img;
    });
  }

  function gameRow(g) {
    const row = el('span', 'live-game');
    const lock = el('span', 'live-lock');
    lock.setAttribute('role', 'img');
    lock.setAttribute('aria-label', 'Pick hidden');
    lock.innerHTML = '<i></i><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
    row.append(...logos(g.sport, g.away), el('span', 'live-at', '@'), ...logos(g.sport, g.home),
      el('span', 'live-when', g.isLive ? 'Live now' : whenText(g.startTime)), lock);
    return row;
  }

  const bySport = {};
  function render() {
    const button = document.getElementById('landingPicks');
    if (!button) return;
    const games = liveGames(bySport);
    button.hidden = !games.length;
    if (!games.length) return;
    button.querySelector('.live-count').textContent = `${games.length} live pick${games.length === 1 ? '' : 's'}`;
    const rows = games.slice(0, MAX_ROWS).map(gameRow);
    if (games.length > MAX_ROWS) rows.push(el('span', 'live-more', `+${games.length - MAX_ROWS} more`));
    button.querySelector('.live-card').replaceChildren(...rows);
  }

  global.orbLandingPicks = function (sport, picks, info) {
    bySport[sport] = { picks, info };
    render();
  };

  // Tapping the list enters the site on today's picks for every league.
  document.getElementById('landingPicks')?.addEventListener('click', () => {
    document.getElementById('enterSite').click();
    global.switchSport('all');
    global.switchView('today');
  });
})(typeof window !== 'undefined' ? window : globalThis);
