// Cell helpers for the Model History ledger, shared by index.html and
// predictions.html. Team marks come from the same map the Bankroll Portfolio
// uses (window.OrbTeams in internal/teams.js), and the up / dn / flat tones
// match its Trade Ledger. Styles are in css/model-history.css.

const historyEsc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Team mark, then the league mark if that file fails, then letters. Some marks
// (Padres, Yankees, Jets...) are near-black, so dark mode uses ESPN's 500-dark
// files. Both are lazy and CSS shows one, so the hidden one is never fetched.
function historyLogoHTML(sport, team) {
  const teams = globalThis.OrbTeams;
  const label = teams?.short(team) || String(team || '?').slice(0, 3).toUpperCase();
  const mark = teams?.url(sport, team), league = teams?.leagueUrl(sport);
  const img = (cls, url, failed) =>
    `<img class="${cls}" src="${historyEsc(url)}" alt="" width="30" height="30" loading="lazy" decoding="async" onerror="this.parentNode.classList.add('${failed}')">`;
  return `<span class="logo-tile${mark ? '' : ' no-team'}${league ? '' : ' no-league'}" aria-hidden="true">`
    + (mark ? img('team on-light', mark, 'no-team') + img('team on-dark', mark.replace('/500/', '/500-dark/'), 'no-team') : '')
    + (league ? img('league', league, 'no-league') : '')
    + `<span class="logo-fallback">${historyEsc(label)}</span></span>`;
}

// Win is purple, Loss is white (graphite in light mode), Push / Pending are grey.
function historyResultClass(result) {
  return result === 'Win' ? 'up' : result === 'Loss' ? 'dn' : 'flat';
}

function historyUnitsClass(units) {
  return units > 0 ? 'up' : units < 0 ? 'dn' : 'flat';
}

function historyUnitsText(units) {
  if (units == null) return '—';
  return `${units >= 0 ? '+' : ''}${units.toFixed(2)}u`;
}

if (typeof module !== 'undefined') module.exports = { historyLogoHTML, historyResultClass, historyUnitsClass, historyUnitsText };
