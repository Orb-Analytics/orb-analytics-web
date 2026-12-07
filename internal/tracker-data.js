/* Orb internal book tracker — data adapter
   -----------------------------------------
   Read-only. This file never writes to data/.
   The page shows a short v1. Later pieces are listed in internal/ROADMAP.md.

   HOW TO EDIT
   1. SAMPLE_POLICY — starting bankroll and the Kelly fraction the book uses.
   2. EXECUTION_OVERRIDES — paste real Novig fills, keyed by bet id.
      Hover a matchup in the blotter to see that row's id.
   3. Leave data/ alone. Graded picks are fetched from the JSON files below.

   WHAT IS REAL
   From data/{nfl,nba,mlb}/predictions_history.json and predictions.json:
     date, sport, model, matchup, pick, spread, American line, model
     probability (confidence), edge, result, units, scores, and — when a
     pick actually has them — clv / closing line / fill / timestamps / stake.
   Those execution fields are not in the files today. The adapter still
   looks for them, so a future export will light up as real with no UI change.

   WHAT IS SAMPLE
   Anything the files (and EXECUTION_OVERRIDES) don't provide:
     Novig fill line and price, closing line and price, CLV, signal time,
     placement time, latency, full Kelly, Kelly fraction, dollar stake,
     dollar P&L, and the running book.
   Sample numbers are deterministic (a hash of the bet id) so a refresh
   does not reshuffle the book. They are marked in the UI.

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
  // Dollar sizing until the trader logs real Novig stakes.
  // kellyFraction is the "current Kelly fraction" headline: 0.25 = quarter Kelly.
  const SAMPLE_POLICY = {
    startingBankroll: 100000,
    kellyFraction: 0.25,
    maxStakePct: 0.05,
    flatStakePct: 0.01
  };

  // Real executions. Empty on purpose — sample fills stand in until these exist.
  const EXECUTION_OVERRIDES = {
    // "NFL|2026-10-18|SF|ATL|SF": { novig_fill_american: -108, stake_dollars: 850 }
  };

  const HISTORY_FILES = [
    { sport: 'NFL', url: '../data/nfl/predictions_history.json' },
    { sport: 'NBA', url: '../data/nba/predictions_history.json' },
    { sport: 'MLB', url: '../data/mlb/predictions_history.json' }
  ];

  const OPEN_FILES = [
    { sport: 'NFL', url: '../data/nfl/predictions.json' },
    { sport: 'NBA', url: '../data/nba/predictions.json' },
    { sport: 'MLB', url: '../data/mlb/predictions.json' }
  ];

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
      sizing: 'kelly'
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
    const ordered = bets.slice().sort(function (a, b) {
      const dt = a.placedAt - b.placedAt;
      if (dt) return dt;
      if (a.result === 'Pending' && b.result !== 'Pending') return 1;
      if (b.result === 'Pending' && a.result !== 'Pending') return -1;
      return a.id < b.id ? -1 : 1;
    });

    let equity = cents(SAMPLE_POLICY.startingBankroll);
    ordered.forEach(function (bet) {
      const over = EXECUTION_OVERRIDES[bet.id] || {};
      let kelly = fullKelly(bet.modelProb, bet.novigAmerican);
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

      if (over.kelly_fraction != null && num(over.kelly_fraction) != null) {
        bet.kellyFractionUsed = num(over.kelly_fraction);
        bet.sample.kellyFraction = false;
      } else if (bet.file.kellyFraction != null) {
        bet.kellyFractionUsed = bet.file.kellyFraction;
        bet.sample.kellyFraction = false;
      } else {
        bet.kellyFractionUsed = SAMPLE_POLICY.kellyFraction;
        bet.sample.kellyFraction = true;
      }

      bet.bankrollBefore = equity;
      let stake;
      if (over.stake_dollars != null && num(over.stake_dollars) != null) {
        stake = cents(over.stake_dollars);
        bet.sizing = 'logged';
        bet.sample.stake = false;
      } else if (bet.file.stake != null) {
        stake = cents(bet.file.stake);
        bet.sizing = 'logged';
        bet.sample.stake = false;
      } else if (kelly != null && kelly > 0) {
        const pct = Math.min(kelly * bet.kellyFractionUsed, SAMPLE_POLICY.maxStakePct);
        stake = cents(equity * pct);
        bet.sizing = 'kelly';
        bet.sample.stake = true;
      } else {
        stake = cents(equity * SAMPLE_POLICY.flatStakePct);
        bet.sizing = 'flat';
        bet.sample.stake = true;
      }
      if (stake < 0) stake = 0;
      bet.stakeDollars = stake;
      bet.stakePct = equity > 0 ? stake / equity : 0;

      if (bet.result === 'Win') {
        const b = netOdds(bet.novigAmerican);
        const profit = b == null ? 0 : cents(stake * b);
        bet.pnlDollars = profit;
        bet.sample.pnl = bet.sample.stake || bet.sample.novigPrice;
        equity = cents(equity + profit);
        bet.runningEquity = equity;
      } else if (bet.result === 'Loss') {
        bet.pnlDollars = cents(-stake);
        bet.sample.pnl = bet.sample.stake;
        equity = cents(equity - stake);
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

  async function loadBook() {
    const loaded = await Promise.all(HISTORY_FILES.concat(OPEN_FILES).map(loadOne));
    const errors = [];
    const files = [];
    const graded = [];
    let clvRealCount = 0;
    let skipped = 0;

    HISTORY_FILES.forEach(function (entry) {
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
    OPEN_FILES.forEach(function (entry) {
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

    const bets = priceBook(graded.concat(pending));
    const settled = bets.filter(function (b) { return b.result === 'Win' || b.result === 'Loss' || b.result === 'Push'; });
    const open = bets.filter(function (b) { return b.result === 'Pending'; });
    const equityIsSample = settled.some(function (b) { return b.sample.pnl || b.sample.stake; }) || !settled.length;

    return {
      policy: SAMPLE_POLICY,
      bets: bets,
      settled: settled,
      pending: open,
      errors: errors,
      files: files,
      skipped: skipped,
      clvRealCount: clvRealCount,
      equityIsSample: equityIsSample
    };
  }

  global.OrbBook = {
    policy: SAMPLE_POLICY,
    overrides: EXECUTION_OVERRIDES,
    loadBook: loadBook
  };
})(window);
