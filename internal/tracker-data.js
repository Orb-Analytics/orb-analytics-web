/* Orb internal book tracker — data adapter
   -----------------------------------------
   Read-only. This file never writes to data/.
   The page shows a short v1. Later pieces are listed in internal/ROADMAP.md.

   HOW TO EDIT
   1. STAKE_POLICY — starting bankroll and the stake taken on each pick.
   2. EXECUTION_OVERRIDES — paste real Novig fills, keyed by bet id.
      Hover a matchup in the blotter to see that row's id.
   3. Leave data/ alone. Graded picks are fetched at runtime from
      https://orbanalytics.limited/data/{nfl,nba,mlb}/. If that request
      fails, the page falls back to the relative data/ copies.

   WHAT IS REAL
   From predictions_history.json and predictions.json on
   orbanalytics.limited (the local data/ copies only if that fetch fails),
   read the same way the public pages do:
     date, sport, model, matchup, pick, spread, American line (`line`),
     model probability (confidence), edge, result, units, and scores.
   Dollar stake, P&L, and book value are computed from those results.
   Each pick stakes STAKE_POLICY.stakePct of the bankroll at its game
   date (compounding, same-day order is bet id). A win pays the posted
   American `line`. A loss costs the stake. A push is flat. Open picks
   from predictions.json are staked and do not move the book until graded.

   WHAT IS SAMPLE
   Anything the files (and EXECUTION_OVERRIDES) don't provide:
     Novig fill line and price, closing line and price, CLV, signal time,
     placement time, latency, and full Kelly.
   Sample numbers are deterministic (a hash of the bet id) so a refresh
   does not reshuffle them. They are marked in the UI. They are not used
   to size the stake or to compute P&L.

   LIVE TRADES
   When a staff member is signed in, internal/firebase-internal.js reads the
   trading bot's records from Firestore (trader_orders). applyLive() below
   swaps in the real signal, placement, latency and Novig fill for matching
   bets. Signed out, everything stays as described above.

   EXECUTION_OVERRIDES schema — any field may be omitted:
   {
     "NFL|2026-10-18|SF|ATL|SF": {
       "novig_fill_american": -108,          // price filled on Novig
       "novig_fill_line": -3,                // spread filled; omit for moneylines
       "closing_american": -115,
       "closing_line": -3.5,
       "clv_pts": 0.5,                       // spread CLV in points; else derived
       "signal_at": "2026-10-18T15:04:00Z",  // model signal
       "placed_at": "2026-10-18T15:06:14Z",  // bet sent to Novig
       "kelly_full": 0.034,                  // full Kelly as a fraction (0–1)
       "kelly_fraction": 0.25,               // fraction of full Kelly staked
       "stake_dollars": 850
     }
   }
   Id shape: "SPORT|YYYY-MM-DD|AWAY|HOME|PICK", or "SPORT|game_id|PICK"
   when the pick has a game_id (today's open NFL slate uses game ids).
*/
(function (global) {
  // Stated staking rule. 1.5% of the bankroll at the time the pick is placed.
  const STAKE_POLICY = {
    startingBankroll: 20000,
    stakePct: 0.015
  };

  // Real executions. Empty on purpose — sample fills stand in until these exist.
  const EXECUTION_OVERRIDES = {
    // "NFL|2026-10-18|SF|ATL|SF": { novig_fill_american: -108, stake_dollars: 850 }
  };

  // Last resort if the ESPN scoreboard cannot be read. Keyed by bet id
  // ("SPORT|game_id|PICK"). Ignored once predictions_history.json has a
  // graded result, and ignored when the scoreboard already graded the game.
  const RESULT_OVERRIDES = {
    'NFL|2026_13_CAR_MIN|CAR': {
      result: 'Loss',
      source: 'manual',
      note: 'Graded by Andres 12/8; site not yet graded'
    },
    'NFL|2026_13_DAL_SEA|DAL': {
      result: 'Loss',
      source: 'manual',
      note: 'Graded by Andres 12/8; site not yet graded'
    }
  };

  const LIVE_ORIGIN = 'https://orbanalytics.limited';
  const LEAGUES = [
    { sport: 'NFL', slug: 'nfl' },
    { sport: 'NBA', slug: 'nba' },
    { sport: 'MLB', slug: 'mlb' }
  ];

  // origin is the live host, or '' for the relative data/ copies.
  function fileEntries(kind, origin) {
    const root = origin ? origin + '/data/' : '../data/';
    const file = kind === 'history' ? 'predictions_history.json' : 'predictions.json';
    return LEAGUES.map(function (lg) {
      return { sport: lg.sport, url: root + lg.slug + '/' + file, kind: kind };
    });
  }

  const FILE_FILL_KEYS = ['novig_fill_american', 'novig_odds', 'fill_odds', 'fill_price'];
  const FILE_FILL_LINE_KEYS = ['novig_fill_line', 'fill_line'];
  const FILE_CLOSE_KEYS = ['closing_american', 'closing_odds', 'close_odds', 'close_price'];
  const FILE_CLOSE_LINE_KEYS = ['closing_line', 'close_line'];
  const FILE_CLV_KEYS = ['clv', 'clv_pts', 'clv_points'];
  const FILE_SIGNAL_KEYS = ['signal_at', 'signal_timestamp', 'signaled_at'];
  const FILE_PLACED_KEYS = ['placed_at', 'placement_timestamp', 'bet_placed_at'];
  const FILE_KELLY_KEYS = ['kelly_full', 'kelly'];
  const FILE_KELLY_FRAC_KEYS = ['kelly_fraction', 'kelly_fraction_used'];
  const FILE_STAKE_KEYS = ['stake_dollars', 'stake', 'kelly_stake'];

  function hashString(str) {
    let h = 2166136261;
    const s = String(str);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function cents(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function num(value) {
    if (value == null || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function firstNum(obj, keys) {
    if (!obj) return null;
    for (let i = 0; i < keys.length; i++) {
      const n = num(obj[keys[i]]);
      if (n != null) return n;
    }
    return null;
  }

  function firstString(obj, keys) {
    if (!obj) return null;
    for (let i = 0; i < keys.length; i++) {
      const v = obj[keys[i]];
      if (v != null && String(v).trim() !== '') return String(v).trim();
    }
    return null;
  }

  // Calendar date at local noon so "2026-04-07" and "9/17/2023" don't shift a day.
  function parseGameDate(raw) {
    if (raw == null || raw === '') return null;
    const s = String(raw).trim();
    let y;
    let m;
    let d;
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (iso) {
      y = +iso[1];
      m = +iso[2];
      d = +iso[3];
    } else {
      const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
      if (!us) return null;
      m = +us[1];
      d = +us[2];
      y = +us[3];
    }
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    return new Date(y, m - 1, d, 12, 0, 0, 0);
  }

  function parseTimestamp(raw) {
    if (raw == null || raw === '') return null;
    const d = new Date(raw);
    return isNaN(d.getTime()) ? null : d;
  }

  function isoDate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function normTeam(value) {
    return String(value || '').trim().toLowerCase();
  }

  function normalizeResult(raw) {
    const s = String(raw == null ? '' : raw).trim().toLowerCase();
    if (s === 'win' || s === 'w') return 'Win';
    if (s === 'loss' || s === 'l' || s === 'lose') return 'Loss';
    if (s === 'push' || s === 'p' || s === 'tie') return 'Push';
    if (!s || s === 'null' || s === 'undefined' || s === 'pending' || s === 'open') return 'Pending';
    return String(raw).trim();
  }

  // NBA history stores edge as a decimal (0.0545 = 5.45%). NFL and MLB store percent points.
  function edgePercent(sport, edge) {
    const n = num(edge);
    if (n == null) return null;
    const pct = sport === 'NBA' && Math.abs(n) <= 1 ? n * 100 : n;
    return Math.abs(pct);
  }

  function asProb(value) {
    const n = num(value);
    if (n == null) return null;
    if (n > 1 && n <= 100) return n / 100;
    if (n < 0 || n > 1) return null;
    return n;
  }

  function snapAmerican(n) {
    let v = Math.round(Number(n));
    if (!Number.isFinite(v) || v === 0) return -110;
    if (v > -100 && v < 100) v = v > 0 ? 100 : -101;
    return v;
  }

  function netOdds(american) {
    const a = num(american);
    if (a == null || a === 0) return null;
    return a > 0 ? a / 100 : 100 / Math.abs(a);
  }

  function impliedProb(american) {
    const a = num(american);
    if (a == null || a === 0) return null;
    if (a < 0) return Math.abs(a) / (Math.abs(a) + 100);
    return 100 / (a + 100);
  }

  // Full Kelly fraction for a price. Negative means the sample fill has no edge.
  function fullKelly(prob, american) {
    if (prob == null || prob <= 0 || prob >= 1) return null;
    const b = netOdds(american);
    if (b == null || b <= 0) return null;
    return ((b * prob) - (1 - prob)) / b;
  }

  function betId(sport, gameDate, away, home, pick, gameId) {
    if (gameId) return sport + '|' + gameId + '|' + pick;
    return sport + '|' + isoDate(gameDate) + '|' + away + '|' + home + '|' + pick;
  }

  function blankSample() {
    return {
      novigLine: true,
      novigPrice: true,
      closeLine: true,
      closePrice: true,
      clv: true,
      signal: true,
      placed: true,
      kelly: true,
      kellyFraction: true,
      stake: true,
      pnl: true
    };
  }

  function sampleClock(id, gameDate) {
    const h = hashString(id + ':t');
    const signal = new Date(
      gameDate.getFullYear(),
      gameDate.getMonth(),
      gameDate.getDate(),
      9 + (h % 4),
      (h >>> 8) % 60,
      (h >>> 16) % 60
    );
    const latencySec = 25 + (h % (20 * 60));
    const placed = new Date(signal.getTime() + latencySec * 1000);
    return { signal: signal, placed: placed };
  }

  function samplePrices(id, modelAmerican, modelSpread) {
    const h = hashString(id + ':px');
    const published = modelAmerican == null ? -110 : modelAmerican;
    const fill = snapAmerican(published + ((h % 13) - 6));
    const close = snapAmerican(fill + (((h >>> 8) % 11) - 5));
    let fillSpread = null;
    let closeSpread = null;
    let clvPts = null;
    if (modelSpread != null) {
      const steps = [-1, -0.5, 0, 0.5, 1];
      fillSpread = roundHalf(modelSpread + steps[h % 5]);
      closeSpread = roundHalf(fillSpread + steps[(h >>> 4) % 5]);
      // Positive: the number we got was better than the close, in the pick's spread sign.
      clvPts = roundHalf(fillSpread - closeSpread);
    }
    const fillImp = impliedProb(fill);
    const closeImp = impliedProb(close);
    const clvPricePct = fillImp == null || closeImp == null ? null : (closeImp - fillImp) * 100;
    return {
      fill: fill,
      close: close,
      fillSpread: fillSpread,
      closeSpread: closeSpread,
      clvPts: clvPts,
      clvPricePct: clvPricePct
    };
  }

  function roundHalf(n) {
    return Math.round(Number(n) * 2) / 2;
  }

  function shellFromPick(sport, modelName, modelVersion, pick, gameDate, pending) {
    const away = pick.away_team || pick.away || '';
    const home = pick.home_team || pick.home || '';
    const side = pick.pick;
    const id = betId(sport, gameDate, away, home, side, pick.game_id || '');
    const modelSpread = num(pick.spread);
    const modelAmerican = num(pick.line);
    const result = pending ? 'Pending' : normalizeResult(pick.result);
    return {
      id: id,
      sport: sport,
      model: modelName || sport,
      modelVersion: modelVersion || '',
      gameId: pick.game_id || '',
      gameDate: gameDate,
      away: away,
      home: home,
      matchup: (away || '?') + ' @ ' + (home || '?'),
      pick: side,
      market: modelSpread == null ? 'Moneyline' : 'Spread',
      modelSpread: modelSpread,
      modelAmerican: modelAmerican,
      modelProb: asProb(pick.confidence),
      edgePct: edgePercent(sport, pick.edge),
      result: result,
      units: result === 'Pending' ? null : (num(pick.units) == null ? 0 : num(pick.units)),
      homeScore: num(pick.home_score),
      awayScore: num(pick.away_score),
      file: {
        fill: firstNum(pick, FILE_FILL_KEYS),
        fillLine: firstNum(pick, FILE_FILL_LINE_KEYS),
        close: firstNum(pick, FILE_CLOSE_KEYS),
        closeLine: firstNum(pick, FILE_CLOSE_LINE_KEYS),
        clv: firstNum(pick, FILE_CLV_KEYS),
        signal: parseTimestamp(firstString(pick, FILE_SIGNAL_KEYS)),
        placed: parseTimestamp(firstString(pick, FILE_PLACED_KEYS)),
        kelly: firstNum(pick, FILE_KELLY_KEYS),
        kellyFraction: firstNum(pick, FILE_KELLY_FRAC_KEYS),
        stake: firstNum(pick, FILE_STAKE_KEYS)
      },
      sample: blankSample(),
      sizing: 'fixed'
    };
  }

  function applyQuotesAndClock(bet, openSignal) {
    const over = EXECUTION_OVERRIDES[bet.id] || {};
    const prices = samplePrices(bet.id, bet.modelAmerican, bet.modelSpread);
    const clock = sampleClock(bet.id, bet.gameDate);

    bet.novigAmerican = over.novig_fill_american != null
      ? snapAmerican(over.novig_fill_american)
      : (bet.file.fill != null ? snapAmerican(bet.file.fill) : prices.fill);
    bet.sample.novigPrice = over.novig_fill_american == null && bet.file.fill == null;

    if (bet.modelSpread == null) {
      bet.novigSpread = null;
      bet.sample.novigLine = false;
    } else if (over.novig_fill_line != null) {
      bet.novigSpread = Number(over.novig_fill_line);
      bet.sample.novigLine = false;
    } else if (bet.file.fillLine != null) {
      bet.novigSpread = bet.file.fillLine;
      bet.sample.novigLine = false;
    } else {
      bet.novigSpread = prices.fillSpread;
      bet.sample.novigLine = true;
    }

    bet.closeAmerican = over.closing_american != null
      ? snapAmerican(over.closing_american)
      : (bet.file.close != null ? snapAmerican(bet.file.close) : prices.close);
    bet.sample.closePrice = over.closing_american == null && bet.file.close == null;

    if (bet.modelSpread == null) {
      bet.closeSpread = null;
      bet.sample.closeLine = false;
    } else if (over.closing_line != null) {
      bet.closeSpread = Number(over.closing_line);
      bet.sample.closeLine = false;
    } else if (bet.file.closeLine != null) {
      bet.closeSpread = bet.file.closeLine;
      bet.sample.closeLine = false;
    } else {
      bet.closeSpread = prices.closeSpread;
      bet.sample.closeLine = true;
    }

    if (over.clv_pts != null) {
      bet.clvPts = Number(over.clv_pts);
      bet.sample.clv = false;
    } else if (bet.file.clv != null) {
      bet.clvPts = bet.file.clv;
      bet.sample.clv = false;
    } else if (bet.modelSpread != null) {
      bet.clvPts = roundHalf(bet.novigSpread - bet.closeSpread);
      bet.sample.clv = bet.sample.novigLine || bet.sample.closeLine;
    } else {
      bet.clvPts = null;
      bet.sample.clv = true;
    }

    const fillImp = impliedProb(bet.novigAmerican);
    const closeImp = impliedProb(bet.closeAmerican);
    bet.clvPricePct = fillImp == null || closeImp == null ? null : (closeImp - fillImp) * 100;
    bet.sample.clvPrice = bet.sample.novigPrice || bet.sample.closePrice;

    const signalOverride = over.signal_at ? parseTimestamp(over.signal_at) : null;
    const placedOverride = over.placed_at ? parseTimestamp(over.placed_at) : null;
    if (signalOverride) {
      bet.signalAt = signalOverride;
      bet.sample.signal = false;
    } else if (bet.file.signal) {
      bet.signalAt = bet.file.signal;
      bet.sample.signal = false;
    } else if (openSignal) {
      bet.signalAt = openSignal;
      bet.sample.signal = false;
    } else {
      bet.signalAt = clock.signal;
      bet.sample.signal = true;
    }

    if (placedOverride) {
      bet.placedAt = placedOverride;
      bet.sample.placed = false;
    } else if (bet.file.placed) {
      bet.placedAt = bet.file.placed;
      bet.sample.placed = false;
    } else if (openSignal) {
      const lag = 25 + (hashString(bet.id + ':lag') % (20 * 60));
      bet.placedAt = new Date(openSignal.getTime() + lag * 1000);
      bet.sample.placed = true;
    } else {
      bet.placedAt = clock.placed;
      bet.sample.placed = true;
    }

    const latency = bet.placedAt && bet.signalAt ? bet.placedAt.getTime() - bet.signalAt.getTime() : null;
    bet.latencyMs = latency != null && latency >= 0 ? latency : null;
    bet.sample.latency = bet.sample.signal || bet.sample.placed || bet.latencyMs == null;
  }

  function priceBook(bets) {
    // Game date, then id. Placement clocks are sample, so they must not
    // decide compounding order. Pending picks on a shared day are last.
    const ordered = bets.slice().sort(function (a, b) {
      const dt = a.gameDate - b.gameDate;
      if (dt) return dt;
      if (a.result === 'Pending' && b.result !== 'Pending') return 1;
      if (b.result === 'Pending' && a.result !== 'Pending') return -1;
      if (a.id < b.id) return -1;
      if (a.id > b.id) return 1;
      return 0;
    });

    let equity = cents(STAKE_POLICY.startingBankroll);
    ordered.forEach(function (bet) {
      const over = EXECUTION_OVERRIDES[bet.id] || {};
      let kelly = fullKelly(bet.modelProb, bet.modelAmerican);
      if (over.kelly_full != null && num(over.kelly_full) != null) {
        kelly = num(over.kelly_full);
        bet.sample.kelly = false;
      } else if (bet.file.kelly != null) {
        kelly = bet.file.kelly;
        bet.sample.kelly = false;
      } else {
        bet.sample.kelly = true;
      }
      bet.kellyFull = kelly;
      bet.kellyFractionUsed = STAKE_POLICY.stakePct;
      bet.sample.kellyFraction = false;

      bet.bankrollBefore = equity;
      let stake;
      if (over.stake_dollars != null && num(over.stake_dollars) != null) {
        stake = cents(over.stake_dollars);
        bet.sizing = 'logged';
      } else if (bet.file.stake != null) {
        stake = cents(bet.file.stake);
        bet.sizing = 'logged';
      } else {
        stake = cents(equity * STAKE_POLICY.stakePct);
        bet.sizing = 'fixed';
      }
      if (stake < 0) stake = 0;
      bet.stakeDollars = stake;
      bet.stakePct = equity > 0 ? stake / equity : 0;
      bet.sample.stake = false;

      // P&L uses the posted site American line, not the sample Novig fill.
      const price = netOdds(bet.modelAmerican);
      const priced = price != null;
      if (bet.result === 'Win') {
        const profit = priced ? cents(stake * price) : null;
        bet.pnlDollars = profit;
        bet.sample.pnl = !priced;
        if (priced) equity = cents(equity + profit);
        bet.runningEquity = equity;
      } else if (bet.result === 'Loss') {
        bet.pnlDollars = priced ? cents(-stake) : null;
        bet.sample.pnl = !priced;
        if (priced) equity = cents(equity - stake);
        bet.runningEquity = equity;
      } else if (bet.result === 'Push') {
        bet.pnlDollars = 0;
        bet.sample.pnl = false;
        bet.runningEquity = equity;
      } else {
        bet.pnlDollars = null;
        bet.sample.pnl = false;
        bet.runningEquity = equity;
      }
    });

    return ordered;
  }

  function sameSlate(graded, openBet) {
    if (graded.sport !== openBet.sport) return false;
    if (openBet.gameId && graded.gameId && graded.gameId === openBet.gameId) return true;
    if (normTeam(graded.away) !== normTeam(openBet.away)) return false;
    if (normTeam(graded.home) !== normTeam(openBet.home)) return false;
    if (normTeam(graded.pick) !== normTeam(openBet.pick)) return false;
    const days = Math.abs(graded.gameDate - openBet.gameDate) / 86400000;
    return days <= 14;
  }

  async function fetchJson(url) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(url + ' returned ' + res.status);
    return res.json();
  }

  async function loadOne(entry) {
    try {
      const data = await fetchJson(entry.url);
      return { entry: entry, data: data, error: null };
    } catch (err) {
      return { entry: entry, data: null, error: err && err.message ? err.message : String(err) };
    }
  }

  function picksOf(data) {
    if (!data) return [];
    if (Array.isArray(data.picks)) return data.picks;
    if (Array.isArray(data)) return data;
    return [];
  }

  function sameOriginDataMode() {
    let host = '';
    try { host = String(location.hostname || '').toLowerCase(); } catch (err) { host = ''; }
    if (host === 'orb-analytics-dev.web.app') return 'dev';
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') return 'local';
    return '';
  }

  async function loadBook() {
    const sameOrigin = sameOriginDataMode();
    let historyEntries;
    let openEntries;
    let loaded;
    let source;
    if (sameOrigin) {
      source = sameOrigin;
      historyEntries = fileEntries('history', '');
      openEntries = fileEntries('open', '');
      loaded = await Promise.all(historyEntries.concat(openEntries).map(loadOne));
    } else {
      historyEntries = fileEntries('history', LIVE_ORIGIN);
      openEntries = fileEntries('open', LIVE_ORIGIN);
      loaded = await Promise.all(historyEntries.concat(openEntries).map(loadOne));
      source = 'live';
      if (loaded.some(function (row) { return row.error; })) {
        source = 'local';
        historyEntries = fileEntries('history', '');
        openEntries = fileEntries('open', '');
        loaded = await Promise.all(historyEntries.concat(openEntries).map(loadOne));
      }
    }

    const errors = [];
    const files = [];
    const graded = [];
    let clvRealCount = 0;
    let skipped = 0;

    historyEntries.forEach(function (entry) {
      const found = loaded.find(function (row) { return row.entry === entry; });
      if (!found || found.error) {
        errors.push({ url: entry.url, message: found ? found.error : 'missing' });
        files.push({ url: entry.url, sport: entry.sport, kind: 'history', count: 0, generatedAt: null, error: true });
        return;
      }
      const data = found.data || {};
      const modelName = data.model || entry.sport;
      let count = 0;
      picksOf(data).forEach(function (pick) {
        const gameDate = parseGameDate(pick.date);
        if (!gameDate || !pick.pick) {
          skipped += 1;
          return;
        }
        const bet = shellFromPick(entry.sport, modelName, data.version, pick, gameDate, false);
        if (bet.file.clv != null) clvRealCount += 1;
        applyQuotesAndClock(bet, null);
        graded.push(bet);
        count += 1;
      });
      files.push({
        url: entry.url,
        sport: entry.sport,
        kind: 'history',
        count: count,
        generatedAt: data.generated_at || null,
        version: data.version || '',
        error: false
      });
    });

    const pending = [];
    openEntries.forEach(function (entry) {
      const found = loaded.find(function (row) { return row.entry === entry; });
      if (!found || found.error) {
        errors.push({ url: entry.url, message: found ? found.error : 'missing' });
        files.push({ url: entry.url, sport: entry.sport, kind: 'open', count: 0, generatedAt: null, error: true });
        return;
      }
      const data = found.data || {};
      const modelName = data.model || entry.sport;
      const signal = parseTimestamp(data.generated_at);
      const slateDate = signal
        ? new Date(signal.getFullYear(), signal.getMonth(), signal.getDate(), 12, 0, 0, 0)
        : null;
      let count = 0;
      picksOf(data).forEach(function (pick) {
        if (pick.has_pick === false || !pick.pick) return;
        const gameDate = parseGameDate(pick.date) || slateDate;
        if (!gameDate) {
          skipped += 1;
          return;
        }
        const bet = shellFromPick(entry.sport, modelName, data.version, pick, gameDate, true);
        if (graded.some(function (g) { return sameSlate(g, bet); })) return;
        applyQuotesAndClock(bet, signal);
        pending.push(bet);
        count += 1;
      });
      files.push({
        url: entry.url,
        sport: entry.sport,
        kind: 'open',
        count: count,
        generatedAt: data.generated_at || null,
        version: data.version || '',
        error: false
      });
    });

    if (!graded.length && errors.length) {
      const detail = errors.map(function (e) { return e.message; }).join('; ');
      throw new Error('Could not read graded picks. ' + detail);
    }

    const scoreboards = await gradeOpenFromLiveScores(pending, graded);
    applyResultOverrides(pending, graded);

    const bets = priceBook(graded.concat(pending));
    const settled = bets.filter(function (b) { return b.result === 'Win' || b.result === 'Loss' || b.result === 'Push'; });
    const open = bets.filter(function (b) { return b.result === 'Pending'; });
    const equityIsSample = settled.some(function (b) { return b.sample.pnl || b.sample.stake; }) || !settled.length;
    let latestPickDate = null;
    bets.forEach(function (bet) {
      if (!bet.gameDate) return;
      if (!latestPickDate || bet.gameDate > latestPickDate) latestPickDate = bet.gameDate;
    });

    return {
      policy: STAKE_POLICY,
      bets: bets,
      settled: settled,
      pending: open,
      errors: errors,
      files: files,
      skipped: skipped,
      clvRealCount: clvRealCount,
      equityIsSample: equityIsSample,
      source: source,
      latestPickDate: latestPickDate,
      scoreboards: scoreboards
    };
  }

  // Same cover rule as js/nfl-picks.js gradeSpreadPick: pick.spread is the
  // picked side's number. ESPN scoreboard status.type.state "post" is final.
  function gradeSpreadPick(pickTeam, homeTeam, homeScore, awayScore, spread) {
    const pickScore = pickTeam === homeTeam ? homeScore : awayScore;
    const oppScore = pickTeam === homeTeam ? awayScore : homeScore;
    const adjusted = pickScore + (spread == null ? 0 : Number(spread));
    if (adjusted === oppScore) return 'Push';
    return adjusted > oppScore ? 'Win' : 'Loss';
  }

  function espnAbbrNFL(name) {
    const raw = String(name || '').toUpperCase();
    if (raw === 'WAS') return 'WSH';
    if (raw === 'LA') return 'LAR';
    return raw;
  }

  function nflScoreboardUrl(gameId) {
    const parts = String(gameId || '').split('_');
    const season = parseInt(parts[0], 10);
    const rawWeek = parseInt(parts[1], 10);
    if (!Number.isFinite(season) || !Number.isFinite(rawWeek)) return null;
    const seasontype = rawWeek > 18 ? 3 : 2;
    const week = rawWeek > 18 ? rawWeek - 18 : rawWeek;
    return 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?year=' +
      season + '&seasontype=' + seasontype + '&week=' + week;
  }

  function matchScoreboardEvent(events, bet) {
    const wantAway = espnAbbrNFL(bet.away);
    const wantHome = espnAbbrNFL(bet.home);
    for (let i = 0; i < events.length; i++) {
      const comp = events[i].competitions && events[i].competitions[0];
      if (!comp || !comp.competitors) continue;
      const away = comp.competitors.find(function (c) { return c.homeAway === 'away'; });
      const home = comp.competitors.find(function (c) { return c.homeAway === 'home'; });
      const awayAbbr = away && away.team ? String(away.team.abbreviation || '').toUpperCase() : '';
      const homeAbbr = home && home.team ? String(home.team.abbreviation || '').toUpperCase() : '';
      if (awayAbbr === wantAway && homeAbbr === wantHome) return events[i];
    }
    return null;
  }

  function isSettledResult(result) {
    return result === 'Win' || result === 'Loss' || result === 'Push';
  }

  async function loadScoreboard(liveUrl) {
    try {
      return { data: await fetchJson(liveUrl), from: 'live', url: liveUrl };
    } catch (err) {
      const fallback = '../data/nfl/espn_scoreboard.json';
      try {
        return { data: await fetchJson(fallback), from: 'local', url: fallback, liveError: err && err.message ? err.message : String(err) };
      } catch (err2) {
        return { data: null, from: 'none', url: liveUrl, fallback: fallback, liveError: err && err.message ? err.message : String(err) };
      }
    }
  }

  async function gradeOpenFromLiveScores(pending, graded) {
    const notes = [];
    const groups = {};
    pending.forEach(function (bet) {
      if (bet.sport !== 'NFL' || bet.result !== 'Pending' || !bet.gameId) return;
      if (graded.some(function (g) { return sameSlate(g, bet) && isSettledResult(g.result); })) return;
      const url = nflScoreboardUrl(bet.gameId);
      if (!url) return;
      if (!groups[url]) groups[url] = [];
      groups[url].push(bet);
    });
    const urls = Object.keys(groups);
    for (let i = 0; i < urls.length; i++) {
      const loaded = await loadScoreboard(urls[i]);
      notes.push({ url: urls[i], from: loaded.from, fallback: loaded.fallback || null });
      const events = loaded.data && loaded.data.events ? loaded.data.events : [];
      groups[urls[i]].forEach(function (bet) {
        const ev = matchScoreboardEvent(events, bet);
        const stateName = ev && ev.status && ev.status.type ? ev.status.type.state : '';
        if (!ev || stateName !== 'post') return;
        const comp = ev.competitions[0];
        const away = comp.competitors.find(function (c) { return c.homeAway === 'away'; });
        const home = comp.competitors.find(function (c) { return c.homeAway === 'home'; });
        const awayScore = parseInt(away && away.score, 10);
        const homeScore = parseInt(home && home.score, 10);
        if (!Number.isFinite(awayScore) || !Number.isFinite(homeScore)) return;
        const result = gradeSpreadPick(bet.pick, bet.home, homeScore, awayScore, bet.modelSpread);
        if (!isSettledResult(result)) return;
        bet.result = result;
        bet.homeScore = homeScore;
        bet.awayScore = awayScore;
        bet.manual = { source: 'live-score', note: 'graded from live score, pending history' };
        if (bet.units == null) bet.units = 0;
      });
    }
    return notes;
  }

  function applyResultOverrides(pending, graded) {
    pending.forEach(function (bet) {
      if (bet.result !== 'Pending') return;
      if (graded.some(function (g) { return sameSlate(g, bet) && isSettledResult(g.result); })) return;
      const grade = RESULT_OVERRIDES[bet.id];
      if (!grade) return;
      const result = normalizeResult(grade.result);
      if (!isSettledResult(result)) return;
      bet.result = result;
      bet.manual = { source: grade.source || 'manual', note: grade.note || '' };
      if (bet.units == null) bet.units = 0;
    });
  }

  // ---- Live trader records (internal/firebase-internal.js) --------------
  // Each trader_orders doc carries book_bet_id ("SPORT|game_id|PICK", same as
  // betId above) and book_bet_key ("SPORT|YYYY-MM-DD|AWAY|HOME|PICK") for
  // graded rows that have no game_id (NFL history). Where a bet matches, the
  // real signal, placement, latency and Novig fill replace the sample ones
  // and the gold asterisk goes away. Stakes and P&L still follow STAKE_POLICY.
  const LIVE_FIELDS = ['signalAt', 'placedAt', 'latencyMs', 'novigAmerican', 'novigSpread', 'sample', 'live'];

  function probToAmerican(p) {
    const n = Number(p);
    if (!Number.isFinite(n) || n <= 0 || n >= 1) return null;
    return n >= 0.5 ? Math.round(-100 * n / (1 - n)) : Math.round(100 * (1 - n) / n);
  }

  function liveKey(sport, date, away, home, pick) {
    return [sport, date, normTeam(away), normTeam(home), normTeam(pick)].join('|');
  }

  function liveRank(o) {
    // Prefer the record that got furthest: filled, then open, then anything else.
    if (o.filled_qty > 0) return 3;
    if (o.status === 'OPEN' || o.status === 'FILLED') return 2;
    return 1;
  }

  function applyLive(book, orders) {
    if (!book || !book.bets) return 0;
    const byId = {};
    const byKey = {};
    (orders || []).forEach(function (o) {
      if (!o || o.mode === 'dry-run') return;
      if (o.book_bet_id && (!byId[o.book_bet_id] || liveRank(o) > liveRank(byId[o.book_bet_id]))) byId[o.book_bet_id] = o;
      if (o.league && o.game_date) {
        const k = liveKey(o.league, o.game_date, o.away, o.home, o.pick_team);
        if (!byKey[k] || liveRank(o) > liveRank(byKey[k])) byKey[k] = o;
      }
    });
    let matched = 0;
    book.bets.forEach(function (bet) {
      if (bet._sampleClock) {
        // restore the sample values first, so sign-out or a removed record falls back cleanly
        LIVE_FIELDS.forEach(function (f) { bet[f] = bet._sampleClock[f]; });
        bet.sample = Object.assign({}, bet._sampleClock.sample);
      }
      const o = byId[bet.id] || (bet.gameDate ? byKey[liveKey(bet.sport, isoDate(bet.gameDate), bet.away, bet.home, bet.pick)] : null);
      if (!o) return;
      if (!bet._sampleClock) {
        bet._sampleClock = {};
        LIVE_FIELDS.forEach(function (f) { bet._sampleClock[f] = bet[f]; });
        bet._sampleClock.sample = Object.assign({}, bet.sample);
      }
      bet.sample = Object.assign({}, bet.sample);
      bet.live = o;
      matched += 1;
      const signal = parseTimestamp(o.signal_at);
      // "Placed" = Novig confirmed the order. A rejected or unconfirmed order shows no placement time.
      const placed = parseTimestamp(o.acked_at);
      if (signal) { bet.signalAt = signal; bet.sample.signal = false; }
      bet.placedAt = placed;
      bet.sample.placed = false;
      const lat = o.latency_signal_to_placed_ms;
      bet.latencyMs = placed && lat != null && lat >= 0 ? lat : null;
      bet.sample.latency = false;
      if (o.filled_qty > 0 && o.avg_fill_price != null) {
        const am = probToAmerican(o.avg_fill_price);
        if (am != null) { bet.novigAmerican = am; bet.sample.novigPrice = false; }
        if (bet.modelSpread != null && o.line != null) { bet.novigSpread = Number(o.line); bet.sample.novigLine = false; }
      }
    });
    book.liveMatched = matched;
    return matched;
  }

  global.OrbBook = {
    policy: STAKE_POLICY,
    overrides: EXECUTION_OVERRIDES,
    loadBook: loadBook,
    applyLive: applyLive,
    probToAmerican: probToAmerican
  };
})(window);
