// Cell helpers and the time range filter for Model History, shared by index.html and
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

// A pick's date as a whole-day number. The feeds write dates two ways (MLB and
// NFL "12/20/2026", NBA "2026-12-28"), and new Date() reads the first as local
// time and the second as UTC, so the same day would not compare equal.
function historyDay(date) {
  const s = String(date);
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  const [y, m, d] = iso ? iso.slice(1) : us ? [us[3], us[1], us[2]] : [];
  return y ? Date.UTC(+y, m - 1, +d) / 86400000 : NaN;
}

// First day of a sport's current season (or its last one, in the offseason).
const SEASON_START_MONTH = { mlb: 2, nfl: 8, nba: 9 }; // Mar, Sep, Oct (0-indexed)
function historySeasonStartDay(sport, now = new Date()) {
  const month = SEASON_START_MONTH[sport] ?? 0;
  const year = now.getFullYear() - (now.getMonth() < month ? 1 : 0);
  return Date.UTC(year, month, 1) / 86400000;
}

// The time range dropdown: 'all', 'season', or a number of days counted back
// from the latest pick, inclusive ("1" is just the latest day). On the combined
// All tab each pick carries _sport, so 'season' means that sport's own season.
function filterHistoryByRange(picks, range, sport, now = new Date()) {
  if (range === 'all' || !picks.length) return picks;
  if (range === 'season') {
    return picks.filter(p => historyDay(p.date) >= historySeasonStartDay(p._sport || sport, now));
  }
  const latest = Math.max(...picks.map(p => historyDay(p.date)).filter(Number.isFinite));
  return picks.filter(p => historyDay(p.date) > latest - parseInt(range, 10));
}

if (typeof module !== 'undefined') module.exports = { historyLogoHTML, historyResultClass, historyUnitsClass, historyUnitsText, historyDay, filterHistoryByRange };
