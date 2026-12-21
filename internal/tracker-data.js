/* Orb internal book tracker — data adapter
   -----------------------------------------
   Turns the trading bot's Firestore records (trader_orders, read by
   firebase-internal.js for signed-in staff only) into the book the page draws.
   Everything shown is from the real Novig account: fill price, cost, fees,
   result and profit. There is no sample data and nothing from data/.

   A bet is a live order with at least one contract filled. Unfilled and
   canceled orders appear only in the Live trading table.
   Field guide: docs/trader_data.md in the trading-bot repo.
*/
(function (global) {
  const RESULTS = { WIN: 'Win', LOSS: 'Loss', PUSH: 'Push' };

  function cents(n) {
    return Math.round(n * 100) / 100;
  }

  function num(v) {
    const n = Number(v);
    return v == null || v === '' || !Number.isFinite(n) ? null : n;
  }

  function parseTime(v) {
    if (!v) return null;
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  }

  // "2026-12-14" as that calendar day in the viewer's time zone.
  function gameDay(o) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(o.game_date || ''));
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
    return parseTime(o.starts_at) || parseTime(o.order_created_at);
  }

  function probToAmerican(p) {
    const n = num(p);
    if (n == null || n <= 0 || n >= 1) return null;
    return n >= 0.5 ? Math.round(-100 * n / (1 - n)) : Math.round(100 * (1 - n) / n);
  }

  function toBet(o) {
    // Anything graded that is not WIN/LOSS/PUSH counts toward money, not the record.
    const result = o.result ? (RESULTS[o.result] || 'Other') : 'Pending';
    const cost = num(o.filled_cost_usd) || 0;
    const net = result === 'Pending' ? null : num(o.net_pnl_usd);
    const placed = parseTime(o.acked_at);
    const latency = num(o.latency_signal_to_placed_ms);
    return {
      id: String(o.client_id || o.pick_id),
      sport: o.league || '',
      model: o.league || '',
      pick: o.pick_team || '',
      matchup: (o.away || '?') + ' @ ' + (o.home || '?'),
      gameDate: gameDay(o),
      line: num(o.line),
      fillProb: num(o.avg_fill_price),
      fillAmerican: probToAmerican(o.avg_fill_price),
      stakeDollars: cost,
      feeDollars: num(o.fees_usd) || 0,
      payoutDollars: result === 'Pending' ? null : num(o.payout_usd),
      result: result,
      pnlDollars: net,
      units: net != null && cost > 0 ? net / cost : null,
      signalAt: parseTime(o.signal_at),
      placedAt: placed,
      latencyMs: placed && latency != null && latency >= 0 ? latency : null,
      order: o
    };
  }

  function fromOrders(orders) {
    const bets = (orders || [])
      .filter(function (o) { return o && o.mode === 'live' && o.filled_qty > 0; })
      .map(toBet)
      .filter(function (b) { return b.gameDate; })
      .sort(function (a, b) { return a.gameDate - b.gameDate || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
    let total = 0;
    bets.forEach(function (b) {
      if (b.pnlDollars != null) total += b.pnlDollars;
      b.runningEquity = cents(total);
    });
    return {
      bets: bets,
      settled: bets.filter(function (b) { return b.result !== 'Pending'; }),
      pending: bets.filter(function (b) { return b.result === 'Pending'; })
    };
  }

  global.OrbBook = { fromOrders: fromOrders, probToAmerican: probToAmerican };
})(window);
