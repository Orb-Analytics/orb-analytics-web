// The picked team's regular-season record against the spread, shown on pregame
// NFL and NBA pick cards where the live score goes once the game starts
// ("CHA 12–15 vs Spread · via ESPN").
//
// ESPN's ready-made records can't be used (checked 2026-12-21): the teams/{id}/ats
// endpoint is empty, and odds-records still holds LAST season's numbers under
// this season's URL. So the record is counted here, from the final scores and
// closing spreads ESPN publishes for each finished game. The card credits ESPN
// because its lines (DraftKings) can differ from the Novig lines we pick against.
//
// The cards render first with a "–" record; loadAtsRecords() then fills it in,
// or removes the box when the record can't be worked out completely.
//
// Uses cardText() from js/pick-card-header.js, loaded before this file.

const ATS_SITE_API = 'https://site.api.espn.com/apis/site/v2/sports';
const ATS_CORE_API = 'https://sports.core.api.espn.com/v2/sports';
const ATS_LINES_KEY = 'orbAtsClosingLines';   // localStorage: ESPN event id -> closing home spread

const atsRecordCache = new Map();   // "sport/league/season/teamId" -> record, or a promise while loading

// sport / league: ESPN's path parts ("football", "nfl"). ev: the ESPN scoreboard
// event, for the season and the team's ESPN id.
function atsRecordKey(sport, league, ev, homeAway) {
  const teamId = ev?.competitions?.[0]?.competitors?.find(c => c.homeAway === homeAway)?.team?.id;
  const season = ev?.season?.year;
  return teamId && season ? `${sport}/${league}/${season}/${teamId}` : null;
}

// Finished games as { id, margin, homeId } from one team's ESPN schedule; margin is home
// minus away points. The NBA Cup final is left out, as it is from ESPN's standings.
function finishedGames(schedule) {
  return (schedule?.events || []).flatMap(e => {
    const comp = e.competitions?.[0];
    if (!comp?.status?.type?.completed || comp.type?.slug === 'commissioners-cup') return [];
    const side = homeAway => comp.competitors?.find(c => c.homeAway === homeAway);
    const margin = side('home')?.score?.value - side('away')?.score?.value;
    if (!Number.isFinite(margin)) return [];   // cancelled games have no score
    return [{ id: String(e.id), margin, homeId: String(side('home').team?.id) }];
  });
}

// ESPN's closing spread for the home team, or null. Skips in-game ("Live Odds") lines.
function closingHomeSpread(odds) {
  const item = (odds?.items || []).find(i => Number.isFinite(i.spread) && !/live/i.test(i.provider?.name || ''));
  return item ? item.spread : null;
}

// Null unless every game has a line: a partial record would be a wrong one.
function countAtsRecord(games, lines, teamId) {
  const record = { wins: 0, losses: 0, pushes: 0 };
  for (const game of games) {
    const spread = lines[game.id];
    if (!Number.isFinite(spread)) return null;
    const homeCover = game.margin + spread;
    const cover = game.homeId === String(teamId) ? homeCover : -homeCover;
    if (cover > 0) record.wins++;
    else if (cover < 0) record.losses++;
    else record.pushes++;
  }
  return games.length ? record : null;
}

function readClosingLines() {
  try { return JSON.parse(localStorage.getItem(ATS_LINES_KEY)) || {}; } catch { return {}; }
}
function saveClosingLines(lines) {
  // Re-read first: another team's record may have saved lines meanwhile.
  try { localStorage.setItem(ATS_LINES_KEY, JSON.stringify({ ...readClosingLines(), ...lines })); } catch { /* storage off or full */ }
}

async function fetchAtsRecord(key) {
  const [sport, league, season, teamId] = key.split('/');
  const getJson = async url => {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`ESPN ${r.status}`);
    return r.json();
  };
  const games = finishedGames(await getJson(`${ATS_SITE_API}/${sport}/${league}/teams/${teamId}/schedule?season=${season}&seasontype=2`));
  const lines = readClosingLines();
  const fetched = {};
  await Promise.allSettled(games.filter(g => !Number.isFinite(lines[g.id])).map(async g => {
    const spread = closingHomeSpread(await getJson(`${ATS_CORE_API}/${sport}/leagues/${league}/events/${g.id}/competitions/${g.id}/odds`));
    if (spread !== null) fetched[g.id] = spread;
  }));
  if (Object.keys(fetched).length) saveClosingLines(fetched);
  return countAtsRecord(games, { ...lines, ...fetched }, teamId);
}

function atsRecordText(record) {
  if (!record) return '–';
  const { wins, losses, pushes } = record;
  return `${wins}–${losses}${pushes ? `–${pushes}` : ''}`;
}

// key: from atsRecordKey(); null (game not on ESPN's scoreboard) shows no box.
function atsRecordHTML(team, key) {
  if (!key) return '';
  const cached = atsRecordCache.get(key);
  if (cached === null) return '';
  const record = cached instanceof Promise ? undefined : cached;
  return `
      <div class="live-status-bar"${record ? '' : ` data-ats-key="${key}"`}>
        <div class="live-status-row">
          <span class="live-score">${team} <span class="ats-record">${atsRecordText(record)}</span> ${cardText('<span class="ats-vs">vs</span> Spread', 'ATS')}</span>
          <span class="ats-source">via ESPN</span>
        </div>
      </div>`;
}

// Call after the cards are in the page. The boxes are looked up again once the
// record is in, because the cards re-render every 30s while a game is live.
function loadAtsRecords() {
  const keys = new Set([...document.querySelectorAll('[data-ats-key]')].map(el => el.dataset.atsKey));
  for (const key of keys) {
    if (atsRecordCache.has(key)) continue;   // already loading
    atsRecordCache.set(key, fetchAtsRecord(key).catch(() => null).then(record => {
      atsRecordCache.set(key, record);
      document.querySelectorAll(`[data-ats-key="${key}"]`).forEach(el => {
        if (!record) { el.remove(); return; }
        el.querySelector('.ats-record').textContent = atsRecordText(record);
        el.removeAttribute('data-ats-key');
      });
    }));
  }
}

if (typeof module !== 'undefined') module.exports = { atsRecordKey, finishedGames, closingHomeSpread, countAtsRecord, atsRecordText, atsRecordHTML };
