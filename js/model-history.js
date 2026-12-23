// Cell helpers for the Model History ledger, shared by index.html and
// predictions.html. Team marks come from window.OrbTeams (internal/teams.js) and
// the up / dn / flat tones from css/ledger.css, both shared with the Bankroll
// Portfolio.

// The table still draws if the team map did not load.
const historyLogoHTML = (sport, team) => globalThis.OrbTeams ? OrbTeams.logoHTML(sport, team) : '';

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
