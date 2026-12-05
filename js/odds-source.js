// Odds source line for pick cards ("Odds via DraftKings"). Shared by the
// MLB cards (inline in index.html and predictions.html) and the NFL cards
// (js/nfl-picks.js), so the vendor names and markup live in one place.
//
// Reads a pick's optional odds_source field: either a bare vendor id
// ("novig") or "<provider>:<vendor>" ("bdl:draftkings" = DraftKings lines
// fetched through Ball Don't Lie). The provider prefix is dropped -- the
// card credits the sportsbook, not the API it came through. All of Orb's
// odds come from Novig (confirmed by the team, Dec 2026), but only the NBA
// feed writes odds_source today -- so a pick with no (or a blank)
// odds_source is credited to Novig. A feed that names another source
// still shows that source. An unrecognized vendor id is shown as-is.

const ODDS_VENDOR_NAMES = {
  novig: 'Novig',
  draftkings: 'DraftKings',
  fanduel: 'FanDuel',
  betmgm: 'BetMGM',
  caesars: 'Caesars',
  espnbet: 'ESPN BET',
  bet365: 'bet365',
  betrivers: 'BetRivers',
  fanatics: 'Fanatics',
  hardrock: 'Hard Rock Bet',
  ballybet: 'Bally Bet',
  pinnacle: 'Pinnacle',
  polymarket: 'Polymarket',
  kalshi: 'Kalshi',
};

const DEFAULT_ODDS_VENDOR = 'novig';

function oddsSourceName(oddsSource) {
  const raw = typeof oddsSource === 'string' ? oddsSource : '';
  const vendor = raw.trim().split(':').pop().trim() || DEFAULT_ODDS_VENDOR;
  return ODDS_VENDOR_NAMES[vendor.toLowerCase()] || vendor;
}

function oddsSourceHTML(pick) {
  const name = oddsSourceName(pick && pick.odds_source);
  if (!name) return '';
  const safe = name.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return `<div class="odds-source">Odds via ${safe}</div>`;
}

if (typeof module !== 'undefined') module.exports = { oddsSourceName, oddsSourceHTML };
