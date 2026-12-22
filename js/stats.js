// Stats pages: stats.html (league leaders), team.html and player.html.
// Everything comes from ESPN's public API, straight from the browser.
//
// ESPN notes (checked 2026-12-21):
// - teams/{id} sends no CORS header, so browsers can't read it. Team names,
//   logos and records come from the standings, the coach from the roster.
// - Outside the season, ESPN defaults to playoff stats, so every request that
//   takes a season passes it, with seasontype=2 (regular season).
// - The leaders endpoint fails with a limit above 10 (and sometimes at 10), so
//   no limit is sent: the default is the top 10.

const STATS_API = 'https://site.api.espn.com/apis';
const CORE_API = 'https://sports.core.api.espn.com/v2';
const STATS_IMG = 'https://a.espncdn.com';

// ── League configuration ────────────────────────────────────────
// teamStats: cat/stat name a value in ESPN's byteam table. opp: what opponents
// did against the team. lower: a smaller number ranks higher. standing: worked
// out from the standings instead. lead: gets a card on the Team leaders view.
// leaders: [ESPN category, card title, group, format].
// tables: the team page's player tables; the first column in `sort` order.
const fixed = n => v => v.toFixed(n);
const comma = v => Math.round(v).toLocaleString('en-US');
const avg3 = v => v.toFixed(3).replace(/^0/, '');
const trimmed = v => String(Math.round(v * 10) / 10);

const STATS_LEAGUES = {
  nfl: {
    label: 'NFL', sport: 'football', slug: 'nfl', ats: true,
    teamAlias: { WAS: 'WSH', LA: 'LAR' },
    teamStats: [
      { group: 'Offense', label: 'Points per game', cat: 'passing', stat: 'totalPointsPerGame', lead: true },
      { group: 'Offense', label: 'Total yards per game', cat: 'passing', stat: 'yardsPerGame', lead: true },
      { group: 'Offense', label: 'Passing yards per game', cat: 'passing', stat: 'passingYardsPerGame', lead: true },
      { group: 'Offense', label: 'Rushing yards per game', cat: 'rushing', stat: 'rushingYardsPerGame', lead: true },
      { group: 'Offense', label: 'Yards per carry', cat: 'rushing', stat: 'yardsPerRushAttempt' },
      { group: 'Offense', label: 'Passing touchdowns', cat: 'passing', stat: 'passingTouchdowns', lead: true },
      { group: 'Offense', label: 'Rushing touchdowns', cat: 'rushing', stat: 'rushingTouchdowns' },
      { group: 'Offense', label: 'Third down %', cat: 'miscellaneous', stat: 'thirdDownConvPct', fmt: fixed(1), lead: true },
      { group: 'Offense', label: 'Sacks allowed', cat: 'passing', stat: 'sacks', lower: true },
      { group: 'Offense', label: 'Giveaways', cat: 'miscellaneous', stat: 'totalGiveaways', lower: true },
      { group: 'Defense', label: 'Points allowed per game', cat: 'passing', stat: 'totalPointsPerGame', opp: true, lower: true, lead: true },
      { group: 'Defense', label: 'Yards allowed per game', cat: 'passing', stat: 'yardsPerGame', opp: true, lower: true, lead: true },
      { group: 'Defense', label: 'Passing yards allowed per game', cat: 'passing', stat: 'passingYardsPerGame', opp: true, lower: true, lead: true },
      { group: 'Defense', label: 'Rushing yards allowed per game', cat: 'rushing', stat: 'rushingYardsPerGame', opp: true, lower: true, lead: true },
      { group: 'Defense', label: 'Opponent third down %', cat: 'miscellaneous', stat: 'thirdDownConvPct', fmt: fixed(1), opp: true, lower: true },
      { group: 'Defense', label: 'Sacks', cat: 'passing', stat: 'sacks', opp: true, lead: true },
      { group: 'Defense', label: 'Takeaways', cat: 'miscellaneous', stat: 'totalTakeaways', lead: true },
      { group: 'Overall', label: 'Turnover margin', cat: 'miscellaneous', stat: 'turnOverDifferential', signed: true },
      { group: 'Overall', label: 'Penalty yards', cat: 'miscellaneous', stat: 'totalPenaltyYards', lower: true },
      { group: 'Overall', label: 'Field goal %', cat: 'kicking', stat: 'fieldGoalPct' },
    ],
    leaders: [
      ['passingYards', 'Passing yards', 'Offense', comma, { all: 'passing.passingYards' }],
      ['passingTouchdowns', 'Passing touchdowns', 'Offense', comma, { all: 'passing.passingTouchdowns' }],
      ['rushingYards', 'Rushing yards', 'Offense', comma, { all: 'rushing.rushingYards' }],
      ['rushingTouchdowns', 'Rushing touchdowns', 'Offense', comma, { all: 'rushing.rushingTouchdowns' }],
      ['receivingYards', 'Receiving yards', 'Offense', comma, { all: 'receiving.receivingYards' }],
      ['receptions', 'Receptions', 'Offense', comma, { all: 'receiving.receptions' }],
      ['receivingTouchdowns', 'Receiving touchdowns', 'Offense', comma, { all: 'receiving.receivingTouchdowns' }],
      ['totalTouchdowns', 'Total touchdowns', 'Offense', comma, { all: 'scoring.totalTouchdowns' }],
      ['totalPoints', 'Points', 'Offense', comma, { all: 'scoring.totalPoints' }],
      ['totalTackles', 'Tackles', 'Defense', comma, { all: 'defensive.totalTackles' }],
      ['sacks', 'Sacks', 'Defense', trimmed, { all: 'defensive.sacks' }],
      ['interceptions', 'Interceptions', 'Defense', comma, { all: 'defensiveInterceptions.interceptions' }],
    ],
    tables: [
      { title: 'Passing', name: 'passing', sort: 'passingYards', cols: [['GP', 'gamesPlayed'], ['CMP', 'completions'], ['ATT', 'passingAttempts'], ['CMP%', 'completionPct'], ['YDS', 'passingYards'], ['AVG', 'yardsPerPassAttempt'], ['TD', 'passingTouchdowns'], ['INT', 'interceptions'], ['SACK', 'sacks'], ['RTG', 'QBRating'], ['QBR', 'adjQBR']] },
      { title: 'Rushing', name: 'rushing', sort: 'rushingYards', cols: [['GP', 'gamesPlayed'], ['CAR', 'rushingAttempts'], ['YDS', 'rushingYards'], ['AVG', 'yardsPerRushAttempt'], ['YDS/G', 'rushingYardsPerGame'], ['TD', 'rushingTouchdowns'], ['LNG', 'longRushing'], ['FD', 'rushingFirstDowns'], ['FUM', 'rushingFumbles']] },
      { title: 'Receiving', name: 'receiving', sort: 'receivingYards', cols: [['GP', 'gamesPlayed'], ['REC', 'receptions'], ['TGTS', 'receivingTargets'], ['YDS', 'receivingYards'], ['AVG', 'yardsPerReception'], ['YDS/G', 'receivingYardsPerGame'], ['TD', 'receivingTouchdowns'], ['LNG', 'longReception'], ['YAC', 'receivingYardsAfterCatch'], ['FD', 'receivingFirstDowns']] },
      { title: 'Defense', name: 'defensive', sort: 'totalTackles', cols: [['GP', 'gamesPlayed'], ['TOT', 'totalTackles'], ['SOLO', 'soloTackles'], ['AST', 'assistTackles'], ['SACK', 'sacks'], ['TFL', 'tacklesForLoss'], ['INT', 'interceptions'], ['PD', 'passesDefended'], ['FF', 'fumblesForced'], ['FR', 'fumblesRecovered']] },
      { title: 'Kicking', name: 'kicking', sort: 'fieldGoalsMade', cols: [['GP', 'gamesPlayed'], ['FGM', 'fieldGoalsMade'], ['FGA', 'fieldGoalAttempts'], ['FG%', 'fieldGoalPct'], ['LNG', 'longFieldGoalMade'], ['XPM', 'extraPointsMade'], ['XPA', 'extraPointAttempts'], ['XP%', 'extraPointPct'], ['PTS', 'totalKickingPoints']] },
      { title: 'Punting', name: 'punting', sort: 'puntYards', cols: [['GP', 'gamesPlayed'], ['PUNTS', 'punts'], ['YDS', 'puntYards'], ['AVG', 'grossAvgPuntYards'], ['NET', 'netAvgPuntYards'], ['LNG', 'longPunt'], ['IN20', 'puntsInside20'], ['TB', 'touchbacks']] },
      { title: 'Returns', name: 'returning', sort: 'kickReturnYards', cols: [['GP', 'gamesPlayed'], ['KR', 'kickReturns'], ['KR YDS', 'kickReturnYards'], ['KR AVG', 'yardsPerKickReturn'], ['KR TD', 'kickReturnTouchdowns'], ['PR', 'puntReturns'], ['PR YDS', 'puntReturnYards'], ['PR AVG', 'yardsPerPuntReturn'], ['PR TD', 'puntReturnTouchdowns']] },
    ],
  },
  nba: {
    label: 'NBA', sport: 'basketball', slug: 'nba', ats: true,
    teamAlias: { GSW: 'GS', NOP: 'NO', NYK: 'NY', SAS: 'SA', UTA: 'UTAH', WAS: 'WSH', 'LA CLIPPERS': 'LAC', 'LA LAKERS': 'LAL', 'OKLA CITY': 'OKC' },
    teamStats: [
      { group: 'Offense', label: 'Points per game', cat: 'offensive', stat: 'avgPoints', lead: true },
      { group: 'Offense', label: 'Field goal %', cat: 'offensive', stat: 'fieldGoalPct', lead: true },
      { group: 'Offense', label: 'Three-point %', cat: 'offensive', stat: 'threePointFieldGoalPct', lead: true },
      { group: 'Offense', label: 'Threes made per game', cat: 'offensive', stat: 'avgThreePointFieldGoalsMade', lead: true },
      { group: 'Offense', label: 'Free throw %', cat: 'offensive', stat: 'freeThrowPct' },
      { group: 'Offense', label: 'Assists per game', cat: 'offensive', stat: 'avgAssists', lead: true },
      { group: 'Offense', label: 'Turnovers per game', cat: 'offensive', stat: 'avgTurnovers', lower: true, lead: true },
      { group: 'Offense', label: 'Offensive rebounds per game', cat: 'offensive', stat: 'avgOffensiveRebounds' },
      { group: 'Defense', label: 'Points allowed per game', cat: 'offensive', stat: 'avgPoints', opp: true, lower: true, lead: true },
      { group: 'Defense', label: 'Opponent field goal %', cat: 'offensive', stat: 'fieldGoalPct', opp: true, lower: true },
      { group: 'Defense', label: 'Opponent three-point %', cat: 'offensive', stat: 'threePointFieldGoalPct', opp: true, lower: true },
      { group: 'Defense', label: 'Steals per game', cat: 'defensive', stat: 'avgSteals', lead: true },
      { group: 'Defense', label: 'Blocks per game', cat: 'defensive', stat: 'avgBlocks', lead: true },
      { group: 'Overall', label: 'Point differential', cat: 'differential', stat: 'avgPointsDifferential', signed: true, lead: true },
      { group: 'Overall', label: 'Rebounds per game', cat: 'general', stat: 'avgRebounds', lead: true },
      { group: 'Overall', label: 'Fouls per game', cat: 'general', stat: 'avgFouls', lower: true, lead: true },
    ],
    leaders: [
      ['pointsPerGame', 'Points per game', 'Per game', fixed(1), { all: 'offensive.avgPoints', qualified: true }],
      ['reboundsPerGame', 'Rebounds per game', 'Per game', fixed(1), { all: 'general.avgRebounds', qualified: true }],
      ['assistsPerGame', 'Assists per game', 'Per game', fixed(1), { all: 'offensive.avgAssists', qualified: true }],
      ['stealsPerGame', 'Steals per game', 'Per game', fixed(1), { all: 'defensive.avgSteals', qualified: true }],
      ['blocksPerGame', 'Blocks per game', 'Per game', fixed(1), { all: 'defensive.avgBlocks', qualified: true }],
      ['minutesPerGame', 'Minutes per game', 'Per game', fixed(1), { all: 'general.avgMinutes', qualified: true }],
      ['fieldGoalPercentage', 'Field goal %', 'Shooting and efficiency', fixed(1), { all: 'offensive.fieldGoalPct', qualified: true }],
      ['3PointPct', 'Three-point %', 'Shooting and efficiency', fixed(1), { all: 'offensive.threePointFieldGoalPct', qualified: true, scale: 100 }],   // ESPN's leaders say 0.484
      ['3PointsMadePerGame', 'Threes made per game', 'Shooting and efficiency', fixed(1), { all: 'offensive.avgThreePointFieldGoalsMade', qualified: true }],
      ['FreeThrowPct', 'Free throw %', 'Shooting and efficiency', fixed(1), { all: 'offensive.freeThrowPct', qualified: true }],
      ['doubleDouble', 'Double-doubles', 'Shooting and efficiency', comma, { all: 'general.doubleDouble' }],
      ['PER', 'Player efficiency rating', 'Shooting and efficiency', fixed(1), { all: 'general.avgMinutes', qualified: true, core: 'PER' }],
    ],
    tables: [
      { title: 'Player stats', name: 'game', sort: 'avgPoints', cols: [['GP', 'gamesPlayed'], ['GS', 'gamesStarted'], ['MIN', 'avgMinutes'], ['PTS', 'avgPoints'], ['REB', 'avgRebounds'], ['AST', 'avgAssists'], ['STL', 'avgSteals'], ['BLK', 'avgBlocks'], ['TO', 'avgTurnovers'], ['FG%', 'fieldGoalPct'], ['3PM', 'avgThreePointFieldGoalsMade'], ['3P%', 'threePointPct'], ['FT%', 'freeThrowPct'], ['OR', 'avgOffensiveRebounds'], ['DR', 'avgDefensiveRebounds'], ['PF', 'avgFouls']] },
    ],
  },
  mlb: {
    label: 'MLB', sport: 'baseball', slug: 'mlb',
    teamAlias: { OAK: 'ATH' },
    teamStats: [
      { group: 'Batting', label: 'Runs per game', standing: s => s.pointsFor / s.gamesPlayed, fmt: fixed(2), lead: true },
      { group: 'Batting', label: 'Batting average', cat: 'batting', stat: 'avg', lead: true },
      { group: 'Batting', label: 'On-base %', cat: 'batting', stat: 'onBasePct', lead: true },
      { group: 'Batting', label: 'Slugging %', cat: 'batting', stat: 'slugAvg' },
      { group: 'Batting', label: 'OPS', cat: 'batting', stat: 'OPS', lead: true },
      { group: 'Batting', label: 'Home runs', cat: 'batting', stat: 'homeRuns', lead: true },
      { group: 'Batting', label: 'Stolen bases', cat: 'batting', stat: 'stolenBases', lead: true },
      { group: 'Batting', label: 'Walks', cat: 'batting', stat: 'walks' },
      { group: 'Batting', label: 'Strikeouts', cat: 'batting', stat: 'strikeouts', lower: true },
      { group: 'Pitching', label: 'Runs allowed per game', standing: s => s.pointsAgainst / s.gamesPlayed, fmt: fixed(2), lower: true, lead: true },
      { group: 'Pitching', label: 'ERA', cat: 'pitching', stat: 'ERA', lower: true, lead: true },
      { group: 'Pitching', label: 'WHIP', cat: 'pitching', stat: 'WHIP', lower: true, lead: true },
      { group: 'Pitching', label: 'Strikeouts', cat: 'pitching', stat: 'strikeouts', lead: true },
      { group: 'Pitching', label: 'Walks allowed', cat: 'pitching', stat: 'walks', lower: true },
      { group: 'Pitching', label: 'Opponent batting average', cat: 'pitching', stat: 'opponentAvg', lower: true },
      { group: 'Pitching', label: 'Quality starts', cat: 'pitching', stat: 'qualityStarts', lead: true },
      { group: 'Pitching', label: 'Saves', cat: 'pitching', stat: 'saves', lead: true },
      { group: 'Fielding', label: 'Errors', cat: 'fielding', stat: 'errors', lower: true },
      { group: 'Fielding', label: 'Fielding %', cat: 'fielding', stat: 'fieldingPct', fmt: avg3 },
    ],
    leaders: [
      ['avg', 'Batting average', 'Batting', avg3, { all: 'batting.avg', qualified: true }],
      ['homeRuns', 'Home runs', 'Batting', comma, { all: 'batting.homeRuns' }],
      ['RBIs', 'Runs batted in', 'Batting', comma, { all: 'batting.RBIs' }],
      ['runs', 'Runs', 'Batting', comma, { all: 'batting.runs' }],
      ['OPS', 'OPS', 'Batting', avg3, { all: 'batting.OPS', qualified: true }],
      ['stolenBases', 'Stolen bases', 'Batting', comma, { all: 'batting.stolenBases' }],
      ['ERA', 'ERA', 'Pitching', fixed(2), { all: 'pitching.ERA', qualified: true, lower: true }],
      ['WHIP', 'WHIP', 'Pitching', fixed(2), { all: 'pitching.WHIP', qualified: true, lower: true }],
      ['strikeouts', 'Strikeouts', 'Pitching', comma, { all: 'pitching.strikeouts' }],
      ['wins', 'Wins', 'Pitching', comma, { all: 'pitching.wins' }],
      ['saves', 'Saves', 'Pitching', comma, { all: 'pitching.saves' }],
      ['qualityStarts', 'Quality starts', 'Pitching', comma, { all: 'pitching.qualityStarts' }],
    ],
    tables: [
      { title: 'Batting', name: 'batting', sort: 'atBats', cols: [['GP', 'gamesPlayed'], ['AB', 'atBats'], ['R', 'runs'], ['H', 'hits'], ['2B', 'doubles'], ['3B', 'triples'], ['HR', 'homeRuns'], ['RBI', 'RBIs'], ['BB', 'walks'], ['SO', 'strikeouts'], ['SB', 'stolenBases'], ['AVG', 'avg'], ['OBP', 'onBasePct'], ['SLG', 'slugAvg'], ['OPS', 'OPS'], ['WAR', 'WARBR']] },
      { title: 'Pitching', name: 'pitching', sort: 'innings', cols: [['GP', 'gamesPlayed'], ['GS', 'gamesStarted'], ['W', 'wins'], ['L', 'losses'], ['ERA', 'ERA'], ['WHIP', 'WHIP'], ['IP', 'innings'], ['K', 'strikeouts'], ['BB', 'walks'], ['H', 'hits'], ['HR', 'homeRuns'], ['SV', 'saves'], ['HLD', 'holds'], ['OBA', 'opponentAvg'], ['WAR', 'WARBR']] },
      { title: 'Fielding', name: 'fielding', sort: 'gamesPlayed', cols: [['GP', 'gamesPlayed'], ['GS', 'gamesStarted'], ['TC', 'totalChances'], ['PO', 'putouts'], ['A', 'assists'], ['E', 'errors'], ['DP', 'doublePlays'], ['FP', 'fieldingPct']] },
    ],
  },
};

// ── Pure helpers (tested in tests/stats.test.js) ────────────────
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// "1,470" -> 1470, "+2.8" -> 2.8; anything that isn't one number ("-", "12-20") -> NaN.
function statNum(v) {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').replace(/,/g, '').trim();
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
}

function ordinal(n) {
  const t = n % 100;
  return `${n}${t >= 11 && t <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
}

// ESPN names an NBA season by its second year: 2027 is 2026-27.
const seasonLabel = (league, year) => league === 'nba' ? `${year - 1}-${String(year).slice(-2)}` : String(year);

// Every team from the standings, with its division and its numbers by name.
function standingsTeams(standings) {
  const teams = [];
  const walk = (node, parents) => {
    for (const child of node.children || []) walk(child, [...parents, child.name]);
    for (const e of node.standings?.entries || []) {
      const stats = {}, text = {};
      for (const s of e.stats || []) { stats[s.name] = Number(s.value); text[s.name] = s.displayValue ?? s.summary; }
      teams.push({
        id: String(e.team.id), abbr: e.team.abbreviation, name: e.team.displayName, short: e.team.shortDisplayName,
        location: e.team.location, logo: e.team.logos?.[0]?.href, division: parents[parents.length - 1] || '', stats, text,
      });
    }
  };
  walk(standings, []);
  return teams;
}
const teamGames = t => (t.stats.wins || 0) + (t.stats.losses || 0) + (t.stats.ties || 0);

// Best record first, then ESPN's own order for equal records.
const byRecord = (a, b) => (b.stats.winPercent || 0) - (a.stats.winPercent || 0) || (a.stats.playoffSeed || 99) - (b.stats.playoffSeed || 99);

// One stat for every team, ranked: [{ team, value, text, rank, tied }], best first.
// ESPN lists each team's own stats as split "0" and its opponents' as "900". A
// category appears more than once in the header list, once with no names.
function rankTeams(def, byteam, teams) {
  const names = def.cat && (byteam?.categories || []).find(c => c.name === def.cat && c.names?.length)?.names;
  const byId = new Map((byteam?.teams || []).map(t => [String(t.team?.id), t]));
  const rows = [];
  for (const team of teams) {
    let value, text;
    if (def.standing) {
      value = def.standing(team.stats);
      text = Number.isFinite(value) ? def.fmt(value) : '';
    } else {
      const wanted = def.opp ? '900' : '0';
      const cat = (byId.get(team.id)?.categories || []).find(c => c.name === def.cat && String(c.splitId ?? '0') === wanted);
      text = cat?.totals?.[names ? names.indexOf(def.stat) : -1];
      value = statNum(text);
      if (def.fmt && Number.isFinite(value)) text = def.fmt(value);
      if (def.signed && value > 0) text = `+${String(text).replace('+', '')}`;
    }
    if (Number.isFinite(value)) rows.push({ team, value, text });
  }
  rows.sort((a, b) => (def.lower ? a.value - b.value : b.value - a.value) || a.team.name.localeCompare(b.team.name));
  return withRanks(rows);
}

// Equal values share a rank. Rows must already be in order.
function withRanks(rows) {
  rows.forEach((r, i) => { r.rank = i && rows[i - 1].value === r.value ? rows[i - 1].rank : i + 1; });
  rows.forEach((r, i) => { r.tied = rows[i - 1]?.rank === r.rank || rows[i + 1]?.rank === r.rank; });
  return rows;
}
const rankText = r => `${r.tied ? 'T-' : ''}${ordinal(r.rank)}`;

// ESPN's top 10s. `all` in a leaders entry is where "Show all" finds the full list.
function playerLeaders(cfg, data) {
  const cats = new Map((data?.leaders?.categories || []).map(c => [c.name, c.leaders || []]));
  return cfg.leaders.map(([name, title, group, fmt, opts = {}]) => ({
    title, group, fmt, opts, lower: opts.lower,
    rows: rankPlayers((cats.get(name) || []).filter(l => l.athlete?.id && Number.isFinite(l.value)).map(l => ({
      raw: l.value * (opts.scale || 1), player: l.athlete, team: l.team || l.athlete.team || {},
    })), fmt),
  })).filter(c => c.rows.length);
}
// Equal once formatted counts as tied: ESPN's raw averages differ far past the decimals shown.
const rankPlayers = (rows, fmt) => withRanks(rows.map(r => ({ ...r, value: fmt(r.raw), text: fmt(r.raw) })));

// ESPN's player table for one stat: [{ raw, player, team }]. `values` replaces the
// table's own numbers with a map of player id to value.
function tableRows(opts, data, values) {
  const [cat, stat] = opts.all.toLowerCase().split('.');
  const named = c => c.name.toLowerCase() === cat;
  const at = (data?.categories || []).find(c => named(c) && c.names?.length)?.names.findIndex(n => n.toLowerCase() === stat);
  return (data?.athletes || []).map(({ athlete: a, categories }) => ({
    raw: values ? values.get(String(a.id)) : categories?.find(named)?.values?.[at],
    player: a, team: { id: a.teamId, abbreviation: a.teamShortName, logos: a.teamLogos },
  })).filter(r => Number.isFinite(r.raw));
}

// The full list for a card: its top 10 plus everyone else in the table. Totals leave
// out players with none; averages and percentages are ESPN's qualified players.
function allPlayers(card, rows) {
  const { opts, fmt } = card;
  const seen = new Set(card.rows.map(r => String(r.player.id)));
  // The top 10 has the stricter qualifying rule, so nobody else can rank above its last player.
  const last = card.rows.length >= 10 ? card.rows[card.rows.length - 1].raw : null;
  const above = v => last !== null && (opts.lower ? v < last : v > last);
  const rest = rows.filter(r => !seen.has(String(r.player.id)) && (opts.qualified ? !above(r.raw) : r.raw > 0));
  return rankPlayers([...card.rows, ...rest].sort((a, b) => opts.lower ? a.raw - b.raw : b.raw - a.raw), fmt);
}

// One of ESPN's team player lists as table rows. A stat name can sit in several
// categories (interceptions thrown vs caught), so the table's own category wins.
function playerTableRows(def, results) {
  const list = (results || []).find(r => r.name === def.name)?.leaders || [];
  return list.map(l => {
    const cats = [...(l.statistics || [])].sort((a, b) => (b.name === def.name) - (a.name === def.name));
    const cell = stat => {
      for (const c of cats) { const s = c.stats?.find(x => x.name === stat); if (s) return s.displayValue ?? '-'; }
      return '-';
    };
    return { player: l.athlete, cells: def.cols.map(([, stat]) => cell(stat)) };
  });
}

// Missing values stay last whichever way the column is sorted.
function sortRows(rows, col, dir) {
  const val = r => col < 0 ? r.player.displayName : statNum(r.cells[col]);
  return [...rows].sort((a, b) => {
    const x = val(a), y = val(b);
    if (col < 0) return dir * x.localeCompare(y);
    if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) - Number.isNaN(y);
    return dir * (x - y) || a.player.displayName.localeCompare(b.player.displayName);
  });
}

// Schedule events as finished results and upcoming games for one team, oldest first.
function splitSchedule(events, teamId) {
  const seen = new Set(), results = [], upcoming = [];
  for (const e of events || []) {
    const comp = e.competitions?.[0];
    const us = comp?.competitors?.find(c => String(c.team?.id) === String(teamId));
    const them = comp?.competitors?.find(c => c !== us);
    if (!us || !them || seen.has(e.id)) continue;
    seen.add(e.id);
    const type = comp.status?.type || {};
    const game = { id: e.id, date: e.date, timeValid: comp.timeValid ?? e.timeValid, opp: them.team, at: us.homeAway === 'away', live: type.state === 'in' };
    if (type.completed) {
      const a = us.score?.value, b = them.score?.value;
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;   // cancelled games have no score
      results.push({ ...game, score: `${Math.max(a, b)}-${Math.min(a, b)}`,   // winner first, as ESPN's game logs do
        res: a > b ? 'W' : a < b ? 'L' : 'T' });
    } else if (type.state !== 'post') upcoming.push(game);          // not postponed or cancelled
  }
  const byDate = (a, b) => new Date(a.date) - new Date(b.date);
  return { results: results.sort(byDate), upcoming: upcoming.sort(byDate) };
}

// Our graded picks in this team's games, split by which side we took.
function teamPickRecord(cfg, team, picks) {
  const isTeam = name => {
    const n = String(name || '').toUpperCase();
    return (cfg.teamAlias[n] || n) === team.abbr || n === team.location?.toUpperCase();   // older NBA picks use city names
  };
  const blank = () => ({ wins: 0, losses: 0, pushes: 0, units: 0 });
  const out = { on: blank(), against: blank() };
  for (const p of picks || []) {
    if (!isTeam(p.home_team) && !isTeam(p.away_team)) continue;
    const key = { win: 'wins', loss: 'losses', push: 'pushes' }[String(p.result || '').toLowerCase()];
    if (!key) continue;
    const side = isTeam(p.pick) ? out.on : out.against;
    side[key]++;
    side.units += Number(p.units) || 0;
  }
  return out;
}

// A player's game log, one section per part of the season, newest game first.
function gameLogSections(log) {
  return (log?.seasonTypes || []).filter(s => !/preseason|spring/i.test(s.displayName || '')).map(s => ({
    title: s.displayName,
    games: (s.categories || []).flatMap(c => c.events || [])
      .map(e => ({ ...log.events?.[e.eventId], stats: e.stats || [] }))
      .filter(g => g.id).sort((a, b) => new Date(b.gameDate) - new Date(a.gameDate)),
  })).filter(s => s.games.length);
}

// Season-by-season tables worth showing. ESPN also returns side tables, and for
// the NFL a table for anything a player ever did once (a quarterback's tackles).
function seasonTables(league, data) {
  return (data?.categories || []).filter(c => {
    if (!c.statistics?.length || /expanded|opponent|misc/i.test(c.name)) return false;
    if (league !== 'nfl' || c.name === 'scoring') return league !== 'nfl';
    const games = statNum(c.totals?.[0]);
    const main = Math.max(...(c.totals || []).slice(1, 4).map(statNum).filter(Number.isFinite), 0);
    return !(games > 0) || main / games >= 0.25;
  });
}

// ── Fetching ────────────────────────────────────────────────────
const statsMemo = {};
function statsJSON(url) {
  return statsMemo[url] ||= (async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
        if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
        return await r.json();
      } catch (e) {
        if (attempt || e.status === 404) throw e;
        await new Promise(res => setTimeout(res, 600));   // ESPN fails now and then; one more try
      }
    }
  })().catch(e => { delete statsMemo[url]; throw e; });
}
const sitePath = cfg => `${STATS_API}/site/v2/sports/${cfg.sport}/${cfg.slug}`;
const commonPath = cfg => `${STATS_API}/common/v3/sports/${cfg.sport}/${cfg.slug}`;
const byteamURL = (cfg, year) => `${commonPath(cfg)}/statistics/byteam?season=${year}&seasontype=2&limit=50`;

// Teams and the season to show: the current one, or last season until games are played.
async function loadTeams(cfg) {
  const url = `${STATS_API}/v2/sports/${cfg.sport}/${cfg.slug}/standings?level=3`;
  const yearOf = n => n.standings?.season || (n.children || []).map(yearOf).find(Boolean);
  let data = await statsJSON(url);
  let year = yearOf(data);
  let teams = standingsTeams(data);
  if (year && !teams.some(teamGames)) {
    data = await statsJSON(`${url}&season=${year - 1}`);
    teams = standingsTeams(data);
    year -= 1;
  }
  if (!teams.length || !year) throw new Error('No teams in ESPN standings');
  return { teams, year };
}

// Everyone in the league for one leader card, fetched when "Show all" is clicked.
async function loadAllPlayers(cfg, year, card) {
  const { opts } = card;
  const url = `${commonPath(cfg)}/statistics/byathlete?season=${year}&seasontype=2&limit=500${opts.qualified ? '' : '&isqualified=false'}&sort=${opts.all}:${opts.lower ? 'asc' : 'desc'}`;
  // Efficiency rating is missing from the table, so its values come from ESPN's core API.
  const values = opts.core && statsJSON(`${CORE_API}/sports/${cfg.sport}/leagues/${cfg.slug}/seasons/${year}/types/2/leaders?limit=1000`)
    .then(d => new Map(d.categories.find(c => c.name === opts.core).leaders.map(l => [l.athlete.$ref.match(/athletes\/(\d+)/)[1], l.value])));
  const rows = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const data = await statsJSON(`${url}&page=${page}`);
    const got = tableRows(opts, data, await values);
    rows.push(...got);
    // Best first, so a total of zero means the rest have none either.
    if (opts.qualified || got.every(r => r.raw > 0)) pages = data.pagination?.pages || 1;
    else break;
  }
  return allPlayers(card, rows);
}

// ── Shared HTML ─────────────────────────────────────────────────
const teamURL = (league, id) => `team.html?league=${league}&team=${encodeURIComponent(id)}`;
const playerURL = (league, id) => `player.html?league=${league}&id=${encodeURIComponent(id)}`;
const gameURL = (cfg, id) => `game.html?event=${encodeURIComponent(id)}&sport=${cfg.sport}&slug=${cfg.slug}&league=${cfg.slug}`;
const teamRecord = t => t.text.overall || [t.stats.wins, t.stats.losses, ...(t.stats.ties ? [t.stats.ties] : [])].join('-');
const LEADER_ROWS = 5, PLAYER_EXPANDED_ROWS = 20, INJURY_ROWS = 8, LOG_ROWS = 10, TABLE_ROWS = 15;   // shown before "show all"
const LOADING = '<div class="loading-state"><div class="spinner"></div> Loading stats...</div>';

// An image that swaps to a short label when it can't load.
function imageHTML(cls, src, label) {
  const alt = `<span class="${cls} img-alt"${src ? ' hidden' : ''}>${esc(label)}</span>`;
  return src ? `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy" decoding="async" data-img-alt>${alt}` : alt;
}
// Takes a team from the standings or straight from ESPN; a player without a team keeps the space.
function teamLogo(cls, t) {
  const src = t?.logo || t?.logos?.[0]?.href, abbr = t?.abbr || t?.abbreviation;
  return src || abbr ? imageHTML(cls, src, (abbr || '?').slice(0, 3)) : `<span class="${cls}"></span>`;
}
function playerHeadshotURL(league, player) {
  if (player?.headshot?.href) return player.headshot.href;
  return player?.id ? `${STATS_IMG}/i/headshots/${league}/players/full/${player.id}.png` : '';
}
function playerAvatarHTML(league, player, team, cls = 'leader-img', shotCls = 'leader-headshot') {
  const head = playerHeadshotURL(league, player);
  const logo = team?.logo || team?.logos?.[0]?.href || '';
  const label = (team?.abbreviation || team?.abbr || player?.displayName || '?').slice(0, 3);
  if (!head) return team ? teamLogo(cls, team) : `<span class="${cls} img-alt">${esc(label)}</span>`;
  const fallback = logo
    ? `<img class="${cls}" src="${esc(logo)}" alt="" loading="lazy" decoding="async" data-img-alt hidden>`
    : '';
  const alt = `<span class="${cls} img-alt"${logo ? ' hidden' : ''}>${esc(label)}</span>`;
  return `<img class="${cls} ${shotCls}" src="${esc(head)}" alt="" loading="lazy" decoding="async" data-img-alt data-headshot-fallback>${fallback}${alt}`;
}
const errorHTML = msg => `<div class="empty-state"><p>${esc(msg)}</p><button class="stats-btn" type="button" data-retry>Try again</button></div>`;
const card = (title, body, cls = '') => `<section class="section-card ${cls}"><h2>${title}</h2>${body}</section>`;

// ── stats.html ──────────────────────────────────────────────────
let statsSeq = 0;

let leaderCards = [];   // the cards on screen, by index
function leaderRowsHTML(league, rows, isTeam) {
  return rows.map((r, n) => {
    const t = r.team;
    const href = isTeam ? teamURL(league, t.id) : playerURL(league, r.player.id);
    const pos = r.player?.position?.abbreviation;
    return `<li${n >= LEADER_ROWS ? ' hidden' : ''}><a class="leader-row" href="${href}">
        <span class="leader-rank">${r.rank}</span>
        ${isTeam ? teamLogo('leader-img', t) : playerAvatarHTML(league, r.player, t)}
        <span class="leader-name">${esc(isTeam ? t.name : r.player.displayName)}${isTeam ? '' : `<small>${esc([t.abbreviation, pos].filter(Boolean).join(' · '))}</small>`}</span>
        <span class="leader-val">${esc(r.text)}</span></a></li>`;
  }).join('');
}

function leaderCardHTML(league, c, isTeam) {
  const i = leaderCards.push(c) - 1;
  const more = c.rows.length > LEADER_ROWS
    ? `<button class="card-more" type="button" data-more${isTeam ? '' : ` data-players="${i}"`} aria-expanded="false" data-label="Show all">Show all</button>` : '';
  const notes = [c.lower && 'lowest first', c.opts?.qualified && 'qualified players'].filter(Boolean).join(' · ');
  return `<section class="leader-card" aria-labelledby="lc${i}"><h3 id="lc${i}">${esc(c.title)}${notes ? ` <small>${notes}</small>` : ''}</h3><ol>${leaderRowsHTML(league, c.rows, isTeam)}</ol>${more}</section>`;
}

function leaderGroupsHTML(league, cards, isTeam) {
  const groups = [...new Set(cards.map(c => c.group))];
  leaderCards = [];
  return groups.map(g => `<h2 class="stats-group">${esc(g)}</h2><div class="leader-grid">${
    cards.filter(c => c.group === g).map(c => leaderCardHTML(league, c, isTeam)).join('')}</div>`).join('');
}

function teamDirectoryHTML(league, teams) {
  const divisions = [...new Set(teams.map(t => t.division))];
  return `<h2 class="stats-group">All teams</h2><div class="leader-grid">${divisions.map(d => `
    <section class="leader-card"><h3>${esc(d)}</h3><ul>${teams.filter(t => t.division === d).sort(byRecord).map(t => `
      <li><a class="leader-row" href="${teamURL(league, t.id)}">${teamLogo('leader-img', t)}
        <span class="leader-name">${esc(t.name)}</span><span class="leader-val dir-rec">${esc(teamRecord(t))}</span></a></li>`).join('')}</ul></section>`).join('')}</div>`;
}

async function renderStatsHome() {
  const params = new URLSearchParams(location.search);
  const league = STATS_LEAGUES[params.get('league')?.toLowerCase()] ? params.get('league').toLowerCase() : 'nfl';
  const isTeam = params.get('view') !== 'players';
  const cfg = STATS_LEAGUES[league];
  const seq = ++statsSeq;
  const root = document.getElementById('stats-root');
  const link = (l, players) => `stats.html?league=${l}${players ? '&view=players' : ''}`;

  document.title = `${cfg.label} ${isTeam ? 'Team' : 'Player'} Stats · Orb Analytics`;
  document.getElementById('league-tabs').innerHTML = Object.entries(STATS_LEAGUES).map(([id, l]) =>
    `<a class="league-tab${id === league ? ' active' : ''}" href="${link(id, !isTeam)}" data-nav${id === league ? ' aria-current="page"' : ''}>
      <img src="${STATS_IMG}/i/teamlogos/leagues/500/${id}.png" alt="" height="18"> ${l.label}</a>`).join('');
  document.getElementById('view-tabs').innerHTML = [['Team', false], ['Player', true]].map(([name, players]) =>
    `<a class="league-tab${players !== isTeam ? ' active' : ''}" href="${link(league, players)}" data-nav${players !== isTeam ? ' aria-current="page"' : ''}>${name}</a>`).join('');
  root.innerHTML = LOADING;

  try {
    const { teams, year } = await loadTeams(cfg);
    let html;
    if (isTeam) {
      // The team list still works when the stats table doesn't load.
      const byteam = await statsJSON(byteamURL(cfg, year)).catch(() => null);
      const cards = cfg.teamStats.filter(d => d.lead).map(d => ({ title: d.label, lower: d.lower, group: d.group, rows: rankTeams(d, byteam, teams) })).filter(c => c.rows.length);
      html = (byteam ? '' : errorHTML('Team leaders could not be loaded from ESPN.')) + leaderGroupsHTML(league, cards, true) + teamDirectoryHTML(league, teams);
    } else {
      const data = await statsJSON(`${STATS_API}/site/v3/sports/${cfg.sport}/${cfg.slug}/leaders?season=${year}&seasontype=2`);
      const cards = playerLeaders(cfg, data);
      cards.forEach(c => { c.loadAll = async () => leaderRowsHTML(league, (await loadAllPlayers(cfg, year, c)).slice(0, PLAYER_EXPANDED_ROWS), false); });
      html = cards.length ? leaderGroupsHTML(league, cards, false) : errorHTML('ESPN has no player leaders right now.');
    }
    if (seq !== statsSeq) return;   // another tab was picked meanwhile
    document.getElementById('stats-season').textContent = `${seasonLabel(league, year)} regular season`;
    root.innerHTML = html;
  } catch {
    if (seq === statsSeq) root.innerHTML = errorHTML('Stats could not be loaded from ESPN.');
  }
}

// ── Sortable player tables ──────────────────────────────────────
const statTables = [];

function playerTableHTML(id) {
  const t = statTables[id];
  const rows = sortRows(t.rows, t.sort.col, t.sort.dir);
  const shown = t.all ? rows : rows.slice(0, TABLE_ROWS);
  const th = (label, col) => {
    const on = t.sort.col === col;
    return `<th scope="col"${on ? ` aria-sort="${t.sort.dir > 0 ? 'ascending' : 'descending'}"` : ''}><button type="button" data-sort="${id}:${col}">${esc(label)}<span aria-hidden="true">${on ? (t.sort.dir > 0 ? '▲' : '▼') : ''}</span></button></th>`;
  };
  return `<div class="table-scroll"><table class="stats-table players"><thead><tr>${th('Player', -1)}${t.def.cols.map(([l], i) => th(l, i)).join('')}</tr></thead><tbody>${
    shown.map(r => `<tr><th scope="row"><a href="${playerURL(t.league, r.player.id)}">${esc(r.player.displayName)}</a>
      <small>${esc(r.player.position?.abbreviation || '')}${t.roster && !t.roster.has(String(r.player.id)) ? ' · No longer on roster' : ''}</small></th>${
      r.cells.map((c, i) => `<td${i === t.sort.col ? ' class="sorted"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${
    rows.length > TABLE_ROWS ? `<button class="card-more" type="button" data-all="${id}">${t.all ? 'Show fewer' : `Show all ${rows.length} players`}</button>` : ''}`;
}
function drawTable(id, focus) {
  const el = document.getElementById(`stat-table-${id}`);
  const left = el.querySelector('.table-scroll')?.scrollLeft || 0;
  el.innerHTML = playerTableHTML(id);
  el.querySelector('.table-scroll').scrollLeft = left;
  if (focus) el.querySelector(focus)?.focus({ preventScroll: true });
}

// ── team.html ───────────────────────────────────────────────────
const shortDate = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(Math.abs(new Date(iso) - Date.now()) > 200 * 864e5 ? { year: 'numeric' } : {}) });   // the year only when it isn't obvious
const gameTime = g => g.live ? 'Live' : g.timeValid === false ? 'TBD' : new Date(g.date).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

function gameRowHTML(cfg, g) {
  return `<a class="game-row" href="${gameURL(cfg, g.id)}"><span class="gr-date">${shortDate(g.date)}</span>
    <span class="gr-opp">${g.at ? '@' : 'vs'} ${imageHTML('gr-logo', g.opp.logos?.[0]?.href, '')} ${esc(g.opp.shortDisplayName || g.opp.displayName)}</span>
    <span class="gr-end">${g.res ? `<b class="res ${g.res}">${g.res}</b> ${g.score}` : gameTime(g)}</span></a>`;
}

const longTerm = s => /reserve|60-day|unable|non-football/i.test(s);
function injuriesOf(roster) {   // this week's questions first, long-term absences after
  const groups = roster?.athletes || [];
  const players = groups.flatMap(g => g.items || [g]);
  return players.filter(p => p.injuries?.length).map(p => ({ p, status: p.injuries[0].status, date: p.injuries[0].date }))
    .sort((a, b) => longTerm(a.status) - longTerm(b.status) || a.p.displayName.localeCompare(b.p.displayName));
}

function pickRecordHTML(team, rec) {
  const line = (label, r) => {
    const n = r.wins + r.losses + r.pushes;
    return `<div class="split"><span>${label}</span><b>${n ? `${r.wins}–${r.losses}${r.pushes ? `–${r.pushes}` : ''}` : '–'}</b>${n ? `<small class="${r.units >= 0 ? 'up' : 'down'}">${r.units >= 0 ? '+' : ''}${r.units.toFixed(2)} units</small>` : '<small>No picks yet</small>'}</div>`;
  };
  return `<div class="splits">${line(`Picking ${esc(team.short)}`, rec.on)}${line(`Picking against ${esc(team.short)}`, rec.against)}</div>`;
}

async function renderTeam() {
  const params = new URLSearchParams(location.search);
  const league = params.get('league')?.toLowerCase();
  const cfg = STATS_LEAGUES[league];
  const root = document.getElementById('stats-root');
  const wanted = String(params.get('team') || '').toUpperCase();
  if (!cfg || !wanted) { root.innerHTML = '<div class="empty-state"><p>That team page doesn\'t exist.</p><a class="stats-btn" href="stats.html">All teams</a></div>'; return; }
  document.getElementById('back-link').href = `stats.html?league=${league}`;
  root.innerHTML = LOADING;

  let teams, year;
  try { ({ teams, year } = await loadTeams(cfg)); }
  catch { root.innerHTML = errorHTML('This team could not be loaded from ESPN.'); return; }
  const team = teams.find(t => t.id === wanted || t.abbr.toUpperCase() === (cfg.teamAlias[wanted] || wanted));
  if (!team) { root.innerHTML = `<div class="empty-state"><p>That team page doesn't exist.</p><a class="stats-btn" href="stats.html?league=${league}">All teams</a></div>`; return; }
  document.title = `${team.name} Stats · Orb Analytics`;

  // Each piece is optional: a section whose request fails is left out or says so.
  const base = `${sitePath(cfg)}/teams/${team.id}`;
  const soft = url => statsJSON(url).catch(() => null);
  const [byteam, roster, schedule, players, history] = await Promise.all([
    soft(byteamURL(cfg, year)),
    soft(`${base}/roster`),
    soft(`${base}/schedule?season=${year}&seasontype=2`),
    soft(`${base}/athletes/statistics?season=${year}&seasontype=2`),
    soft(`/data/${league}/predictions_history.json`),
  ]);
  let games = splitSchedule(schedule?.events, team.id);
  if (!games.upcoming.length) {   // season over: ESPN's default schedule has the playoffs or next season
    const next = await soft(`${base}/schedule`);
    games = splitSchedule([...(schedule?.events || []), ...(next?.events || [])], team.id);
  }

  const season = seasonLabel(league, year);
  const coach = roster?.coach?.[0];
  const standing = roster?.team?.standingSummary;
  const streak = team.text.streak;
  const next = games.upcoming[0];
  const header = `<div class="profile-head">${teamLogo('profile-logo', team)}<div class="profile-main">
      <h1>${esc(team.name)}</h1>
      <p class="profile-sub"><b>${esc(teamRecord(team))}</b>${standing ? ` · ${esc(standing)}` : ''}</p>
      <p class="profile-meta">${[`${season} season`, coach && `${cfg.label === 'MLB' ? 'Manager' : 'Coach'} ${coach.firstName} ${coach.lastName}`, streak && `Streak ${streak}`].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')}</p></div>
      ${next ? `<a class="next-game" href="${gameURL(cfg, next.id)}"><span>${next.live ? 'Playing now' : 'Next game'}</span><b>${next.at ? '@' : 'vs'} ${esc(next.opp.shortDisplayName || next.opp.displayName)}</b><span>${shortDate(next.date)} · ${gameTime(next)}</span></a>` : ''}</div>`;

  const splitNames = [['Home', 'Home'], ['Road', 'Road'], ['vs. Div.', 'Division'], ['Intradivision', 'Division'], ['vs. Conf.', 'Conference'], ['Intraleague', 'In league'], ['Last Ten Games', 'Last 10']];
  const splits = splitNames.filter(([k]) => team.text[k]).map(([k, label]) => `<div class="split"><span>${label}</span><b>${esc(team.text[k])}</b></div>`);
  const atsKey = cfg.ats && typeof fetchAtsRecord === 'function' ? `${cfg.sport}/${cfg.slug}/${year}/${team.id}` : null;
  if (atsKey) splits.push('<div class="split" id="ats-split"><span>vs Spread</span><b>…</b></div>');

  const groups = [...new Set(cfg.teamStats.map(d => d.group))];
  const statCols = groups.map(g => {
    const rows = cfg.teamStats.filter(d => d.group === g).map(d => {
      const ranked = rankTeams(d, byteam, teams);
      const r = ranked.find(x => x.team.id === team.id);
      if (!r) return '';
      const tier = r.rank <= ranked.length / 4 ? 'top' : r.rank > ranked.length * 3 / 4 ? 'low' : '';
      return `<div class="ts-row"><span>${d.label}</span><b>${esc(r.text)}</b><small class="${tier}">${rankText(r)}</small></div>`;
    }).join('');
    return rows && `<div><h3>${g}</h3>${rows}</div>`;
  }).join('');

  const injuries = injuriesOf(roster);
  const gameCols = `<div class="two-col"><div><h3>Last 5</h3>${games.results.slice(-5).reverse().map(g => gameRowHTML(cfg, g)).join('') || '<p class="muted-note">No games yet.</p>'}</div>
    <div><h3>Next 5</h3>${games.upcoming.slice(0, 5).map(g => gameRowHTML(cfg, g)).join('') || '<p class="muted-note">No games scheduled.</p>'}</div></div>`;
  const rosterIds = roster?.athletes?.length ? new Set(roster.athletes.flatMap(g => g.items || [g]).map(p => String(p.id))) : null;
  statTables.length = 0;
  const tables = cfg.tables.map(def => {
    const rows = playerTableRows(def, players?.results);
    if (!rows.length) return '';
    const id = statTables.push({ def, rows, league, roster: rosterIds, all: false, sort: { col: def.cols.findIndex(c => c[1] === def.sort), dir: -1 } }) - 1;
    return card(def.title, `<div id="stat-table-${id}">${playerTableHTML(id)}</div>`);
  }).join('');
  const picks = history?.picks ? teamPickRecord(cfg, team, history.picks) : null;

  root.innerHTML = header
    + (splits.length ? card('Record', `<div class="splits">${splits.join('')}</div>`) : '')
    + (statCols ? card('Team stats', `<div class="team-stats">${statCols}</div><p class="table-note">Rank is among all ${teams.length} ${cfg.label} teams. 1st is best.</p>`) : card('Team stats', errorHTML('Team stats could not be loaded from ESPN.')))
    + (schedule ? card('Schedule', gameCols) : '')
    + (roster ? card('Injuries', injuries.length ? `<div class="injuries">${injuries.map((i, n) => `<a class="inj"${n >= INJURY_ROWS ? ' hidden' : ''} href="${playerURL(league, i.p.id)}"><span>${esc(i.p.displayName)} <small>${esc(i.p.position?.abbreviation || '')}</small></span><b class="${/day-to-day|quest/i.test(i.status) ? '' : 'out'}">${esc(i.status)}</b></a>`).join('')}</div>${injuries.length > INJURY_ROWS ? `<button class="card-more" type="button" data-more aria-expanded="false" data-label="Show all ${injuries.length} injuries">Show all ${injuries.length} injuries</button>` : ''}` : '<p class="muted-note">No injuries reported.</p>') : '')
    + (picks ? card('Orb picks', pickRecordHTML(team, picks) + '<p class="table-note">All graded Orb picks in this team\'s games, every season.</p>') : '')
    + `<h2 class="stats-group" id="players">${season} player stats</h2>`
    + (tables || card('Players', players ? '<p class="muted-note">No player stats yet this season.</p>' : errorHTML('Player stats could not be loaded from ESPN.')));

  if (atsKey) {
    const rec = await fetchAtsRecord(atsKey).catch(() => null);
    const el = document.getElementById('ats-split');
    if (rec) el.querySelector('b').textContent = atsRecordText(rec).replace(/–/g, '-');
    else el?.remove();
  }
}

// ── player.html ─────────────────────────────────────────────────
function seasonTableHTML(league, cat, teams) {
  const teamOf = Object.fromEntries(Object.values(teams || {}).map(t => [String(t.id), t.abbreviation]));
  const rows = [...cat.statistics].sort((a, b) => b.season.year - a.season.year);
  // A traded player has a row per team, plus one for the whole season with no team.
  const teamCell = r => teamOf[String(r.teamId)] || (rows.filter(x => x.season.year === r.season.year).length > 1 ? 'Total' : '');
  return `<div class="table-scroll"><table class="stats-table"><thead><tr><th scope="col">Season</th>${cat.labels.map((l, i) => `<th scope="col" title="${esc(cat.displayNames?.[i])}">${esc(l)}</th>`).join('')}</tr></thead><tbody>${
    rows.map(r => `<tr><th scope="row">${esc(r.season.displayName)} <small>${esc(teamCell(r))}</small></th>${r.stats.map(s => `<td>${esc(s)}</td>`).join('')}</tr>`).join('')}</tbody>${
    cat.totals?.length ? `<tfoot><tr><th scope="row">Career</th>${cat.totals.map(s => `<td>${esc(s)}</td>`).join('')}</tr></tfoot>` : ''}</table></div>`;
}

function gameLogHTML(cfg, log, section) {
  const groups = log.categories?.length > 1 && log.categories.reduce((n, c) => n + c.count, 0) === log.labels.length
    ? `<tr class="group-row"><th colspan="3"></th>${log.categories.map(c => `<th colspan="${c.count}">${esc(c.displayName)}</th>`).join('')}</tr>` : '';
  return `<div class="table-scroll"><table class="stats-table log-table"><thead>${groups}<tr><th scope="col">Date</th><th scope="col">Opp</th><th scope="col">Result</th>${log.labels.map((l, i) => `<th scope="col" title="${esc(log.displayNames?.[i])}">${esc(l)}</th>`).join('')}</tr></thead><tbody>${
    section.games.map((g, i) => `<tr${i >= LOG_ROWS ? ' hidden' : ''}><th scope="row"><a href="${gameURL(cfg, g.id)}">${shortDate(g.gameDate)}</a></th>
      <td>${g.atVs === '@' ? '@' : 'vs'} ${esc(g.opponent?.abbreviation || '')}</td><td>${g.gameResult ? `<b class="res ${esc(g.gameResult)}">${esc(g.gameResult)}</b> ` : ''}${esc(g.score || '')}</td>
      ${g.stats.map(s => `<td>${esc(s)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${
    section.games.length > LOG_ROWS ? `<button class="card-more" type="button" data-more aria-expanded="false" data-label="Show all ${section.games.length} games">Show all ${section.games.length} games</button>` : ''}`;
}

async function renderPlayer() {
  const params = new URLSearchParams(location.search);
  const league = params.get('league')?.toLowerCase();
  const cfg = STATS_LEAGUES[league];
  const id = params.get('id');
  const root = document.getElementById('stats-root');
  const missing = '<div class="empty-state"><p>That player page doesn\'t exist.</p><a class="stats-btn" href="stats.html?view=players">Player leaders</a></div>';
  if (!cfg || !/^\d+$/.test(id || '')) { root.innerHTML = missing; return; }
  const back = document.getElementById('back-link');
  back.href = `stats.html?league=${league}&view=players`;
  if (!root.children.length || root.querySelector('.empty-state')) root.innerHTML = LOADING;

  // Two-way baseball players have both batting and pitching; ESPN picks a default.
  const kind = /^(batting|pitching)$/.test(params.get('stats') || '') ? params.get('stats') : null;
  const q = kind ? `?category=${kind}` : '';
  const base = `${commonPath(cfg)}/athletes/${id}`;
  let athlete;
  try { athlete = (await statsJSON(base)).athlete; if (!athlete) throw new Error('No athlete'); }
  catch (e) { root.innerHTML = e.status === 404 ? missing : errorHTML('This player could not be loaded from ESPN.'); return; }
  const [stats, log] = await Promise.all([statsJSON(`${base}/stats${q}`).catch(() => null), statsJSON(`${base}/gamelog${q}`).catch(() => null)]);
  document.title = `${athlete.displayName} Stats · Orb Analytics`;

  const team = athlete.team;
  const teamActive = team && team.isActive !== false;   // retired players can point at a former club
  if (teamActive) { back.href = teamURL(league, team.id); back.querySelector('span').textContent = `Back to ${team.shortDisplayName || team.displayName}`; }
  const injury = athlete.injuries?.[0];
  const injuryText = injury && (injury.type?.description || injury.status || '');
  const status = injury ? injury.status || injuryText : athlete.status?.type !== 'active' ? athlete.status?.name : '';
  const meta = [athlete.displayHeight, athlete.displayWeight, athlete.age && `Age ${athlete.age}`, athlete.displayBatsThrows && `Bats/throws ${athlete.displayBatsThrows}`, athlete.displayExperience, athlete.college?.name].filter(Boolean);
  const header = `<div class="profile-head">${playerAvatarHTML(league, athlete, team, 'profile-logo', 'profile-headshot')}<div class="profile-main">
      <h1>${esc(athlete.displayName)}</h1>
      <p class="profile-sub">${[teamActive ? `<a href="${teamURL(league, team.id)}">${esc(team.displayName)}</a>` : team && esc(team.displayName), esc(athlete.position?.displayName), esc(athlete.displayJersey)].filter(Boolean).join(' · ')}${status ? ` <span class="status-pill">${esc(status)}</span>` : ''}</p>
      <p class="profile-meta">${meta.map(x => `<span>${esc(x)}</span>`).join('')}</p></div></div>`;

  const summary = athlete.statsSummary;
  const tiles = summary?.statistics?.length ? card(esc(summary.displayName), `<div class="splits">${summary.statistics.map(s => `<div class="split"><span>${esc(s.displayName === 'OBP Pct + SLG Pct' ? 'OPS' : s.displayName)}</span><b>${esc(s.displayValue)}</b>${s.rankDisplayValue ? `<small>${esc(s.rankDisplayValue.replace('Tied-', 'T-'))} in ${cfg.label}</small>` : ''}</div>`).join('')}</div>`) : '';

  // ESPN lists batting and pitching for everyone; the switch is only for players with real stats in both.
  const kinds = stats?.filters?.find(f => f.name === 'category');
  const current = kind || kinds?.value;
  let toggle = '';
  if (kinds && current) {
    const other = current === 'pitching' ? 'batting' : 'pitching';
    const otherStats = kinds.options?.some(o => o.value === other) ? await statsJSON(`${base}/stats?category=${other}`).catch(() => null) : null;
    const main = (otherStats?.categories || []).find(c => c.name === (other === 'batting' ? 'career-batting' : 'pitching'));
    const games = statNum(main?.statistics?.length ? main.totals?.[main.labels.indexOf('GP')] : NaN);
    if (games >= 20 || kind) toggle = `<div class="league-tabs">${['batting', 'pitching'].map(k => `<a class="league-tab${k === current ? ' active' : ''}" data-nav href="${playerURL(league, id)}&stats=${k}">${k === 'batting' ? 'Batting' : 'Pitching'}</a>`).join('')}</div>`;
  }

  const seasonTitle = c => c.name === 'averages' ? 'Averages by season' : c.name === 'totals' ? 'Totals by season'
    : `${esc(c.displayName.replace(/^career /i, '').replace(/^./, x => x.toUpperCase()))} by season`;
  const seasons = seasonTables(league, stats).map(c => card(seasonTitle(c), seasonTableHTML(league, c, stats.teams))).join('');
  const logs = log?.labels ? gameLogSections(log).map(s => card(`Game log · ${esc(s.title)}`, gameLogHTML(cfg, log, s))).join('') : '';

  root.innerHTML = header
    + (injury?.shortComment ? card('Injury', `<p class="injury-note">${esc(injury.shortComment)}</p>`) : '')
    + tiles + toggle + logs + seasons
    + (stats || log ? (logs || seasons ? '' : card('Stats', '<p class="muted-note">ESPN has no stats for this player yet.</p>')) : card('Stats', errorHTML('Stats could not be loaded from ESPN.')));
}

// ── Page wiring ─────────────────────────────────────────────────
function toggleMore(b) {
  const open = b.getAttribute('aria-expanded') !== 'true';
  const box = b.closest('.leader-card');
  const limit = box ? LEADER_ROWS : b.parentElement.querySelector('.injuries') ? INJURY_ROWS : LOG_ROWS;
  b.parentElement.querySelectorAll('ol > li, tbody > tr, .inj').forEach((row, i) => { row.hidden = !open && i >= limit; });
  if (box) {   // the full list scrolls inside its card
    const list = box.querySelector('ol');
    list.classList.toggle('open', open);
    list.scrollTop = 0;
  }
  b.setAttribute('aria-expanded', open);
  b.textContent = open ? 'Show less' : b.dataset.label;
}

async function loadCard(b) {
  if (b.disabled) return;
  b.disabled = true;
  b.textContent = 'Loading...';
  try {
    const html = await leaderCards[b.dataset.players].loadAll();
    b.closest('.leader-card').querySelector('ol').innerHTML = html;
    b.dataset.loaded = 1;
    toggleMore(b);
  } catch {
    b.textContent = "Couldn't load, try again";
  }
  b.disabled = false;
}

function initStatsPage(render) {
  document.addEventListener('error', e => {   // image errors don't bubble, hence capture
    const img = e.target;
    if (!img.matches?.('img[data-img-alt]')) return;
    if (img.dataset.headshotFallback !== undefined) {
      img.hidden = true;
      const next = img.nextElementSibling;
      if (next) next.hidden = false;
      return;
    }
    img.hidden = true;
    if (img.nextElementSibling) img.nextElementSibling.hidden = false;
  }, true);
  document.addEventListener('click', e => {
    const nav = e.target.closest('a[data-nav]');
    if (nav && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) {
      e.preventDefault();
      history.pushState(null, '', nav.href);
      render();
      return;
    }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.retry !== undefined) render();
    else if (b.dataset.players && !b.dataset.loaded) loadCard(b);
    else if (b.dataset.more !== undefined) {
      toggleMore(b);
    } else if (b.dataset.sort) {
      const [id, col] = b.dataset.sort.split(':').map(Number);
      const t = statTables[id];
      t.sort = { col, dir: t.sort.col === col ? -t.sort.dir : col < 0 ? 1 : -1 };
      drawTable(id, `[data-sort="${id}:${col}"]`);
    } else if (b.dataset.all) {
      const t = statTables[b.dataset.all];
      t.all = !t.all;
      drawTable(b.dataset.all, '[data-all]');
    }
  });
  window.addEventListener('popstate', render);
  render();
}

if (typeof module !== 'undefined') module.exports = { STATS_LEAGUES, esc, statNum, ordinal, seasonLabel, standingsTeams, byRecord, rankTeams, rankText, playerLeaders, tableRows, allPlayers, playerTableRows, sortRows, splitSchedule, teamPickRecord, gameLogSections, seasonTables, playerHeadshotURL, playerAvatarHTML };
