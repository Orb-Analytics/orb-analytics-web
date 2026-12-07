/* Internal book tracker UI.
   The page is driven by OrbBook.loadBook() in tracker-data.js.
   Timeframe, sport, and model change the cards, chart window, splits, and log.
   The chart itself is always the combined account, so a sport filter cannot
   draw a second, imaginary bankroll. Result only filters the bet log.
*/
(function () {
  const PRESET_LABELS = {
    '1m': '1M',
    '6m': '6M',
    ytd: 'YTD',
    '1y': '1Y',
    '5y': '5Y',
    '10y': '10Y',
    all: 'All',
    custom: 'Custom'
  };

  const COLUMNS = [
    { key: 'placedAt', label: 'Date / time', sample: true },
    { key: 'sport', label: 'Sport' },
    { key: 'matchup', label: 'Matchup' },
    { key: 'pickLabel', label: 'Pick' },
    { key: 'modelLine', label: 'Model line' },
    { key: 'modelProb', label: 'Model %' },
    { key: 'novigSpread', label: 'Novig line', sample: true },
    { key: 'novigAmerican', label: 'Novig price', sample: true },
    { key: 'closeSpread', label: 'Close line', sample: true },
    { key: 'closeAmerican', label: 'Close price', sample: true },
    { key: 'clv', label: 'CLV', sample: true },
    { key: 'edgePct', label: 'Edge' },
    { key: 'kellyFull', label: 'Kelly full', sample: true },
    { key: 'kellyFractionUsed', label: 'Kelly frac', sample: true },
    { key: 'stakeDollars', label: 'Stake $', sample: true },
    { key: 'stakePct', label: 'Stake %', sample: true },
    { key: 'result', label: 'Result' },
    { key: 'pnlDollars', label: 'P&L', sample: true },
    { key: 'runningEquity', label: 'Book', sample: true },
    { key: 'latencyMs', label: 'Latency', sample: true }
  ];

  const state = {
    book: null,
    preset: 'all',
    sport: 'all',
    model: 'all',
    result: 'all',
    customStart: null,
    customEnd: null,
    sortKey: 'placedAt',
    sortDir: 'desc',
    chart: null,
    series: []
  };

  const $ = (id) => document.getElementById(id);

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function endOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
  }

  function addMonths(date, months) {
    const d = new Date(date.getFullYear(), date.getMonth(), 1);
    d.setMonth(d.getMonth() + months);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(date.getDate(), last));
    return d;
  }

  function isoInput(d) {
    if (!d) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function parseInput(value) {
    if (!value) return null;
    const parts = value.split('-');
    if (parts.length !== 3) return null;
    return new Date(+parts[0], +parts[1] - 1, +parts[2]);
  }

  function formatDate(d) {
    if (!d) return '—';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatTime(d) {
    if (!d) return '—';
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }

  function formatDateTime(d) {
    if (!d) return '—';
    return formatDate(d) + ' ' + formatTime(d);
  }

  function formatMoney(n, signed) {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    const v = Number(n);
    const body = Math.abs(v).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
    if (signed && v > 0) return '+' + body;
    if (v < 0) return '-' + body;
    return body;
  }

  function formatUnits(n) {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    const v = Number(n);
    return (v > 0 ? '+' : '') + v.toFixed(2) + 'u';
  }

  function formatPct(n, digits) {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    return Number(n).toFixed(digits == null ? 2 : digits) + '%';
  }

  function formatAmerican(n) {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    const v = Math.round(Number(n));
    return v > 0 ? '+' + v : String(v);
  }

  function formatSpread(n) {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    const v = Number(n);
    const text = v.toFixed(1);
    return v > 0 ? '+' + text : text;
  }

  function formatProb(p) {
    if (p == null || !Number.isFinite(p)) return '—';
    return (p * 100).toFixed(1) + '%';
  }

  function formatLatency(ms) {
    if (ms == null || !Number.isFinite(ms) || ms < 0) return '—';
    const s = Math.round(ms / 1000);
    if (s < 60) return s + 's';
    const m = Math.floor(s / 60);
    const rem = s % 60;
    if (m < 60) return rem ? m + 'm ' + rem + 's' : m + 'm';
    const h = Math.floor(m / 60);
    return h + 'h ' + (m % 60) + 'm';
  }

  function percentile(sorted, p) {
    if (!sorted.length) return null;
    if (sorted.length === 1) return sorted[0];
    const idx = (sorted.length - 1) * p;
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    return sorted[lo] * (hi - idx) + sorted[hi] * (idx - lo);
  }

  function signClass(n) {
    if (n == null || !Number.isFinite(Number(n)) || Number(n) === 0) return '';
    return Number(n) > 0 ? 'pos' : 'neg';
  }

  function mark(sample, text) {
    if (!sample) return text;
    return text + '<span class="sample-mark" title="Sample data">*</span>';
  }

  function modelSummary(picks) {
    const rows = picks.map(function (b) { return { result: b.result, units: b.units || 0 }; });
    if (window.OrbModelRoi) {
      const summary = OrbModelRoi.computeSummary(rows);
      return {
        wins: summary.wins,
        losses: summary.losses,
        pushes: picks.filter(function (b) { return b.result === 'Push'; }).length,
        winRate: summary.total_picks ? Number(summary.win_rate) : null,
        units: summary.total_units,
        roi: OrbModelRoi.roiFromSummary(summary)
      };
    }
    const wins = picks.filter(function (b) { return b.result === 'Win'; }).length;
    const losses = picks.filter(function (b) { return b.result === 'Loss'; }).length;
    const pushes = picks.filter(function (b) { return b.result === 'Push'; }).length;
    const graded = wins + losses;
    const units = picks.reduce(function (sum, b) { return sum + (b.units || 0); }, 0);
    return {
      wins: wins,
      losses: losses,
      pushes: pushes,
      winRate: graded ? (wins / graded) * 100 : null,
      units: Math.round(units * 100) / 100,
      roi: graded ? (units / graded) * 100 : null
    };
  }

  function equityBefore(sorted, start) {
    let eq = state.book.policy.startingBankroll;
    if (!start) return eq;
    const t = startOfDay(start).getTime();
    for (let i = 0; i < sorted.length; i++) {
      if (startOfDay(sorted[i].gameDate).getTime() < t) eq = sorted[i].runningEquity;
      else break;
    }
    return eq;
  }

  function inRange(date, start, end) {
    const t = startOfDay(date).getTime();
    if (start && t < startOfDay(start).getTime()) return false;
    if (end && t > startOfDay(end).getTime()) return false;
    return true;
  }

  function requestedRange(now) {
    const end = endOfDay(now);
    if (state.preset === 'custom') {
      let start = state.customStart ? startOfDay(state.customStart) : null;
      let customEnd = state.customEnd ? endOfDay(state.customEnd) : end;
      if (start && customEnd && start > customEnd) {
        const swap = start;
        start = startOfDay(customEnd);
        customEnd = endOfDay(swap);
      }
      return { start: start, end: customEnd };
    }
    if (state.preset === 'all') return { start: null, end: end };
    if (state.preset === 'ytd') return { start: new Date(now.getFullYear(), 0, 1), end: end };
    const months = { '1m': -1, '6m': -6, '1y': -12, '5y': -60, '10y': -120 };
    return { start: startOfDay(addMonths(now, months[state.preset])), end: end };
  }

  function sliceMatches(bet) {
    if (state.sport !== 'all' && bet.sport !== state.sport) return false;
    if (state.model !== 'all' && bet.model !== state.model) return false;
    return true;
  }

  function syncDateInputs(range, settled) {
    const from = $('date-from');
    const to = $('date-to');
    let start = range.start;
    if (!start && settled.length) start = startOfDay(settled[0].gameDate);
    const fromValue = start ? isoInput(start) : '';
    const toValue = isoInput(range.end);
    if (from.value !== fromValue) from.value = fromValue;
    if (to.value !== toValue) to.value = toValue;
  }

  function setPresets() {
    document.querySelectorAll('#presets .tab-btn').forEach(function (btn) {
      const on = btn.dataset.preset === state.preset;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  function fillFilters() {
    const sports = [];
    const models = [];
    state.book.bets.forEach(function (b) {
      if (sports.indexOf(b.sport) === -1) sports.push(b.sport);
      if (models.indexOf(b.model) === -1) models.push(b.model);
    });
    const sportOrder = ['NFL', 'NBA', 'MLB'];
    sports.sort(function (a, b) {
      const ia = sportOrder.indexOf(a);
      const ib = sportOrder.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    $('filter-sport').innerHTML = '<option value="all">All sports</option>' + sports.map(function (s) {
      return '<option value="' + esc(s) + '">' + esc(s) + '</option>';
    }).join('');
    $('filter-model').innerHTML = '<option value="all">All models</option>' + models.map(function (s) {
      return '<option value="' + esc(s) + '">' + esc(s) + ' model</option>';
    }).join('');
  }

  function renderFiles() {
    $('file-list').innerHTML = state.book.files.map(function (file) {
      const when = file.generatedAt ? ' · generated ' + esc(file.generatedAt) : '';
      const flag = file.error ? ' · failed' : '';
      return '<li><code>' + esc(file.url) + '</code> · ' + esc(file.kind) + ' · ' +
        esc(file.sport) + ' · ' + file.count + ' picks' + when + esc(flag) + '</li>';
    }).join('');
  }

  function renderSummary() {
    const book = state.book;
    const bySport = {};
    book.settled.forEach(function (b) { bySport[b.sport] = (bySport[b.sport] || 0) + 1; });
    const parts = Object.keys(bySport).map(function (s) { return s + ' ' + bySport[s]; });
    $('load-summary').textContent =
      'Loaded ' + book.settled.length + ' graded picks (' + (parts.join(', ') || 'none') +
      ') and ' + book.pending.length + ' open picks. ' +
      book.clvRealCount + ' graded picks have a real CLV field.';
    const err = $('load-error');
    if (book.errors.length) {
      err.hidden = false;
      err.textContent = 'Some files did not load: ' + book.errors.map(function (e) { return e.message; }).join('; ');
    } else {
      err.hidden = true;
    }
  }

  function maxDrawdown(values) {
    if (!values.length) return { pct: 0, dollars: 0 };
    let peak = values[0];
    let dollars = 0;
    let pct = 0;
    values.forEach(function (y) {
      if (y > peak) peak = y;
      const drop = peak - y;
      if (drop > dollars) {
        dollars = drop;
        pct = peak > 0 ? drop / peak : 0;
      }
    });
    return { pct: pct, dollars: dollars };
  }

  function unitDrawdown(picks) {
    const sorted = picks.slice().sort(function (a, b) { return a.gameDate - b.gameDate || a.placedAt - b.placedAt; });
    let cum = 0;
    let peak = 0;
    let dd = 0;
    sorted.forEach(function (b) {
      cum += b.units || 0;
      if (cum > peak) peak = cum;
      dd = Math.max(dd, peak - cum);
    });
    return dd;
  }

  function kpiCard(label, value, sub, sample, valueClass) {
    return '<article class="stat-card"><div class="stat-label"><span>' + esc(label) + '</span>' +
      (sample ? '<span class="sample-pill">Sample</span>' : '') +
      '</div><div class="stat-value ' + (valueClass || 'stat-neutral') + '">' + value +
      '</div><div class="stat-sub">' + sub + '</div></article>';
  }

  function renderKpis(view) {
    const slice = view.sliceSettled;
    const summary = modelSummary(slice);
    const record = summary.wins + '-' + summary.losses + '-' + summary.pushes;
    const pnl = slice.reduce(function (sum, b) { return sum + (b.pnlDollars || 0); }, 0);
    const staked = slice.reduce(function (sum, b) { return sum + (b.stakeDollars || 0); }, 0);
    const dollarRoi = staked > 0 ? (pnl / staked) * 100 : null;
    const modelRoiText = summary.roi == null ? '—' : (summary.roi >= 0 ? '+' : '') + summary.roi.toFixed(2) + '%';
    const clv = clvStats(slice);
    const bookNow = view.bookNow;
    const periodChange = view.periodChange;
    const dd = view.drawdown;
    const unitDd = unitDrawdown(view.windowSettled);
    const kelly = state.book.policy.kellyFraction;

    $('kpis').innerHTML = [
      kpiCard(
        'Book value',
        formatMoney(bookNow),
        'This window ' + formatMoney(periodChange, true) + '. Started at ' + formatMoney(state.book.policy.startingBankroll) + '.',
        state.book.equityIsSample,
        periodChange > 0 ? 'stat-positive' : periodChange < 0 ? 'stat-negative' : 'stat-neutral'
      ),
      kpiCard(
        'P&L',
        formatMoney(pnl, true),
        formatUnits(summary.units) + ' real units' + (view.filtered ? ' in this slice' : ''),
        true,
        signClass(pnl) === 'pos' ? 'stat-positive' : signClass(pnl) === 'neg' ? 'stat-negative' : 'stat-neutral'
      ),
      kpiCard(
        'ROI',
        dollarRoi == null ? '—' : (dollarRoi >= 0 ? '+' : '') + dollarRoi.toFixed(2) + '%',
        'Model ROI ' + modelRoiText + ' on flat units (real).',
        true,
        dollarRoi == null ? 'stat-neutral' : dollarRoi >= 0 ? 'stat-positive' : 'stat-negative'
      ),
      kpiCard(
        'Units',
        formatUnits(summary.units),
        summary.wins + summary.losses + summary.pushes + ' settled picks',
        false,
        summary.units > 0 ? 'stat-positive' : summary.units < 0 ? 'stat-negative' : 'stat-neutral'
      ),
      kpiCard(
        'Win rate',
        summary.winRate == null ? '—' : summary.winRate.toFixed(1) + '%',
        'Pushes stay out of the rate, same as the public tile.',
        false,
        'stat-neutral'
      ),
      kpiCard(
        'Record',
        record,
        'W-L-P',
        false,
        'stat-neutral'
      ),
      kpiCard(
        'Max drawdown',
        (dd.pct * 100).toFixed(1) + '%',
        formatMoney(dd.dollars) + ' from peak. Real units drawdown ' + unitDd.toFixed(2) + 'u.',
        state.book.equityIsSample,
        dd.pct > 0 ? 'stat-negative' : 'stat-neutral'
      ),
      kpiCard(
        'Kelly fraction',
        kelly.toFixed(2) + '×',
        Math.round(kelly * 100) + '% of full Kelly. Cap ' + Math.round(state.book.policy.maxStakePct * 100) + '% of book per bet.',
        true,
        'stat-neutral'
      ),
      kpiCard(
        'Avg CLV',
        clv.primary,
        clv.sub,
        clv.sample,
        clv.good == null ? 'stat-neutral' : clv.good ? 'stat-positive' : 'stat-negative'
      )
    ].join('');
  }

  function clvStats(picks) {
    const spread = picks.filter(function (b) { return b.clvPts != null && b.market === 'Spread'; });
    const prices = picks.filter(function (b) { return b.clvPricePct != null && b.market !== 'Spread'; });
    const avg = function (rows, read) {
      if (!rows.length) return null;
      return rows.reduce(function (sum, b) { return sum + read(b); }, 0) / rows.length;
    };
    const spreadAvg = avg(spread, function (b) { return b.clvPts; });
    const priceAvg = avg(prices, function (b) { return b.clvPricePct; });
    const sample = spread.some(function (b) { return b.sample.clv; }) || prices.some(function (b) { return b.sample.clvPrice; }) || (!spread.length && !prices.length);
    if (spreadAvg == null && priceAvg == null) {
      return { primary: '—', sub: 'No closing number on this slice.', sample: true, good: null };
    }
    if (spreadAvg != null) {
      const sub = spread.length + ' spread picks' +
        (priceAvg == null ? '' : ' · ML price CLV ' + (priceAvg >= 0 ? '+' : '') + priceAvg.toFixed(2) + '%');
      return {
        primary: (spreadAvg > 0 ? '+' : '') + spreadAvg.toFixed(2) + ' pts',
        sub: sub,
        sample: sample,
        good: spreadAvg >= 0
      };
    }
    return {
      primary: (priceAvg > 0 ? '+' : '') + priceAvg.toFixed(2) + '%',
      sub: prices.length + ' moneylines, implied-probability CLV.',
      sample: sample,
      good: priceAvg >= 0
    };
  }

  function renderChart(view) {
    const colors = chartColors();
    const points = view.points;
    state.series = points;
    const canvas = $('book-chart');
    if (state.chart) {
      state.chart.destroy();
      state.chart = null;
    }
    const bookData = points.map(function (p) { return { x: p.x, y: p.y }; });
    const baseY = points.length ? points[0].y : state.book.policy.startingBankroll;
    const baseData = points.length
      ? [{ x: points[0].x, y: baseY }, { x: points[points.length - 1].x, y: baseY }]
      : [];
    const tooltip = {
      filter: function (item) { return item.datasetIndex === 1; },
      backgroundColor: colors.tipBg,
      borderColor: colors.tipBorder,
      borderWidth: 1,
      cornerRadius: 8,
      padding: 10,
      displayColors: false,
      titleColor: colors.tipTitle,
      titleFont: { family: "'Inter', sans-serif", size: 14, weight: 'bold' },
      bodyColor: colors.tipBody,
      bodyFont: { family: "'Inter', sans-serif", size: 12 },
      callbacks: {
        title: function (items) {
          const p = state.series[items[0].dataIndex];
          return p ? formatMoney(p.y) : '';
        },
        label: function (item) {
          const p = state.series[item.dataIndex];
          if (!p) return '';
          if (!p.bet) return formatDateTime(new Date(p.x));
          const pnl = p.bet.pnlDollars == null ? 'open' : formatMoney(p.bet.pnlDollars, true);
          return formatDate(p.bet.gameDate) + ' · ' + p.bet.pickLabel + ' · ' + pnl;
        }
      }
    };
    const ys = points.map(function (p) { return p.y; });
    const lo = Math.min.apply(null, ys);
    const hi = Math.max.apply(null, ys);
    const pad = Math.max((hi - lo) * 0.12, 2500);
    const scales = {
      x: {
        grid: { color: colors.grid },
        ticks: { color: colors.tick, maxTicksLimit: 8 },
        border: { display: false }
      },
      y: {
        min: lo - pad,
        max: hi + pad,
        grid: { color: colors.grid },
        ticks: {
          color: colors.tick,
          maxTicksLimit: 6,
          callback: function (v) { return formatMoney(v); }
        },
        border: { display: false }
      }
    };
    const datasets = [
      {
        data: baseData,
        borderColor: colors.base,
        borderDash: [4, 4],
        borderWidth: 1,
        pointRadius: 0,
        pointHoverRadius: 0,
        fill: false
      },
      {
        data: bookData,
        borderColor: colors.line,
        backgroundColor: colors.fill,
        borderWidth: 2,
        pointRadius: 0,
        pointHoverRadius: 4,
        pointHoverBackgroundColor: colors.line,
        pointHoverBorderColor: colors.tipBg,
        pointHoverBorderWidth: 2,
        tension: 0.15,
        fill: false
      }
    ];
    const options = {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: tooltip },
      scales: scales
    };

    try {
      options.scales.x.type = 'time';
      options.scales.x.time = { tooltipFormat: 'MMM d, yyyy' };
      state.chart = new Chart(canvas, { type: 'line', data: { datasets: datasets }, options: options });
    } catch (err) {
      if (state.chart) state.chart.destroy();
      delete options.scales.x.type;
      delete options.scales.x.time;
      const labels = points.map(function (p) { return formatDate(new Date(p.x)); });
      state.chart = new Chart(canvas, {
        type: 'line',
        data: {
          labels: labels,
          datasets: [
            { data: points.map(function () { return baseY; }), borderColor: colors.base, borderDash: [4, 4], borderWidth: 1, pointRadius: 0, fill: false },
            {
              data: points.map(function (p) { return p.y; }),
              borderColor: colors.line,
              backgroundColor: colors.fill,
              borderWidth: 2,
              pointRadius: 0,
              pointHoverRadius: 4,
              tension: 0.15,
              fill: false
            }
          ]
        },
        options: options
      });
    }

    const change = view.periodChange;
    $('chart-sub').textContent =
      formatDate(new Date(points[0].x)) + ' → ' + formatDate(new Date(points[points.length - 1].x)) +
      ' · ' + formatMoney(change, true) +
      ' · real units ' + formatUnits(modelSummary(view.windowSettled).units);
    $('chart-note').textContent = view.note;
  }

  function chartColors() {
    const dark = document.body.classList.contains('dark');
    return {
      grid: dark ? 'rgba(161,161,170,0.16)' : 'rgba(133,32,254,0.10)',
      tick: dark ? '#A1A1AA' : '#71717A',
      line: '#9A29E9',
      fill: dark ? 'rgba(154,41,233,0.20)' : 'rgba(154,41,233,0.12)',
      base: dark ? 'rgba(161,161,170,0.75)' : 'rgba(113,113,122,0.85)',
      tipBg: dark ? '#1C1C1F' : '#FFFFFF',
      tipTitle: dark ? '#F4F4F5' : '#18181B',
      tipBody: dark ? '#A1A1AA' : '#52525B',
      tipBorder: 'rgba(154,41,233,0.35)'
    };
  }

  function renderSplits(slice) {
    const groups = new Map();
    slice.forEach(function (b) {
      const key = b.model === b.sport ? b.model : b.model + ' · ' + b.sport;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(b);
    });
    const order = ['NFL', 'NBA', 'MLB'];
    const keys = Array.from(groups.keys()).sort(function (a, b) {
      return (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b));
    });
    if (!keys.length) {
      $('splits').innerHTML = '<div class="empty-state"><p>No settled picks in this window.</p></div>';
      return;
    }
    $('splits').innerHTML = keys.map(function (key) {
      const rows = groups.get(key);
      const summary = modelSummary(rows);
      const roi = summary.roi == null ? '—' : (summary.roi >= 0 ? '+' : '') + summary.roi.toFixed(2) + '%';
      return '<div class="split-row"><span class="split-label">' + esc(key) + '</span>' +
        '<span class="split-meta">' + rows.length + ' bets</span>' +
        '<span class="split-meta">' + summary.wins + '-' + summary.losses + '-' + summary.pushes + '</span>' +
        '<span class="split-num ' + signClass(summary.units) + '">' + formatUnits(summary.units) + '</span>' +
        '<span class="split-num ' + signClass(summary.roi) + '">' + roi + '</span></div>';
    }).join('');
  }

  function renderLatency(timed, allTimed) {
    const values = timed.map(function (b) { return b.latencyMs; }).filter(function (n) { return n != null; }).sort(function (a, b) { return a - b; });
    const all = allTimed.map(function (b) { return b.latencyMs; }).filter(function (n) { return n != null; }).sort(function (a, b) { return a - b; });
    if (!values.length) {
      const fallback = all.length
        ? 'All-time median ' + formatLatency(percentile(all, 0.5)) + ', 90th ' + formatLatency(percentile(all, 0.9)) + ' (sample).'
        : 'No placement times yet.';
      $('latency').innerHTML = '<p class="latency-foot">No placements in this window. ' + esc(fallback) + '</p>';
      return;
    }
    const med = percentile(values, 0.5);
    const p90 = percentile(values, 0.9);
    $('latency').innerHTML =
      '<div class="latency-stat"><span>Median</span><strong>' + esc(formatLatency(med)) + '<span class="sample-mark">*</span></strong></div>' +
      '<div class="latency-stat"><span>90th percentile</span><strong>' + esc(formatLatency(p90)) + '<span class="sample-mark">*</span></strong></div>' +
      '<p class="latency-foot">' + values.length + ' placements in this window, from model signal to the Novig bet. ' +
      'Times are sample until signal_at and placed_at are logged.</p>';
  }

  function pickLabel(bet) {
    if (bet.modelSpread != null) return bet.pick + ' ' + formatSpread(bet.modelSpread);
    return bet.pick + ' ML';
  }

  function scoreTitle(bet) {
    if (bet.homeScore == null || bet.awayScore == null) return '';
    return bet.away + ' ' + bet.awayScore + ', ' + bet.home + ' ' + bet.homeScore;
  }

  function renderOpen(pending) {
    const rows = pending.slice().sort(function (a, b) { return b.placedAt - a.placedAt; });
    const risk = rows.reduce(function (sum, b) { return sum + (b.stakeDollars || 0); }, 0);
    $('open-count').textContent = rows.length
      ? rows.length + ' open · ' + formatMoney(risk) + ' sample stake at risk'
      : 'None';
    if (!rows.length) {
      $('open-wrap').innerHTML = '<div class="empty-state"><p>No ungraded picks. Today\'s files are either empty or already in the history.</p></div>';
      return;
    }
    const body = rows.map(function (bet) {
      bet.pickLabel = pickLabel(bet);
      return '<tr>' +
        '<td class="num">' + esc(formatDate(bet.gameDate)) + '<span class="sub">' + mark(bet.sample.placed, esc(formatTime(bet.placedAt))) + '</span></td>' +
        '<td>' + esc(bet.sport) + '</td>' +
        '<td class="matchup" title="' + esc(bet.id) + '">' + esc(bet.matchup) + '</td>' +
        '<td>' + esc(bet.pickLabel) + '</td>' +
        '<td class="num">' + esc(formatProb(bet.modelProb)) + '</td>' +
        '<td class="num">' + mark(bet.sample.novigPrice, esc(formatAmerican(bet.novigAmerican))) + '</td>' +
        '<td class="num">' + mark(bet.sample.stake, esc(formatMoney(bet.stakeDollars))) + '</td>' +
        '<td class="num">' + mark(bet.sample.latency, esc(formatLatency(bet.latencyMs))) + '</td>' +
        '<td><span class="badge badge-pending">Pending</span></td>' +
        '</tr>';
    }).join('');
    $('open-wrap').innerHTML =
      '<table class="data-table book-table"><thead><tr>' +
      '<th>Date</th><th>Sport</th><th>Matchup</th><th>Pick</th><th>Model %</th><th>Novig price</th><th>Stake</th><th>Latency</th><th>Result</th>' +
      '</tr></thead><tbody>' + body + '</tbody></table>';
  }

  function cell(bet, key) {
    if (key === 'placedAt') {
      return '<td class="num" title="' + esc('Signal ' + formatDateTime(bet.signalAt)) + '">' +
        esc(formatDate(bet.gameDate)) + '<span class="sub">' + mark(bet.sample.placed, esc(formatTime(bet.placedAt))) + '</span></td>';
    }
    if (key === 'sport') return '<td>' + esc(bet.sport) + '</td>';
    if (key === 'matchup') return '<td class="matchup" title="Bet id ' + esc(bet.id) + '">' + esc(bet.matchup) + '</td>';
    if (key === 'pickLabel') return '<td>' + esc(bet.pickLabel) + '</td>';
    if (key === 'modelLine') {
      const line = bet.modelSpread != null ? formatSpread(bet.modelSpread) : 'ML';
      const price = bet.modelAmerican == null ? '' : ' <span class="sub">' + esc(formatAmerican(bet.modelAmerican)) + '</span>';
      return '<td class="num">' + esc(line) + price + '</td>';
    }
    if (key === 'modelProb') return '<td class="num">' + esc(formatProb(bet.modelProb)) + '</td>';
    if (key === 'novigSpread') {
      const text = bet.market === 'Moneyline' ? 'ML' : formatSpread(bet.novigSpread);
      return '<td class="num">' + mark(bet.market !== 'Moneyline' && bet.sample.novigLine, esc(text)) + '</td>';
    }
    if (key === 'novigAmerican') return '<td class="num">' + mark(bet.sample.novigPrice, esc(formatAmerican(bet.novigAmerican))) + '</td>';
    if (key === 'closeSpread') {
      const text = bet.market === 'Moneyline' ? 'ML' : formatSpread(bet.closeSpread);
      return '<td class="num">' + mark(bet.market !== 'Moneyline' && bet.sample.closeLine, esc(text)) + '</td>';
    }
    if (key === 'closeAmerican') return '<td class="num">' + mark(bet.sample.closePrice, esc(formatAmerican(bet.closeAmerican))) + '</td>';
    if (key === 'clv') {
      if (bet.market === 'Spread' && bet.clvPts != null) {
        return '<td class="num ' + signClass(bet.clvPts) + '">' + mark(bet.sample.clv, esc((bet.clvPts > 0 ? '+' : '') + bet.clvPts.toFixed(1) + ' pts')) + '</td>';
      }
      if (bet.clvPricePct != null) {
        return '<td class="num ' + signClass(bet.clvPricePct) + '">' + mark(bet.sample.clvPrice, esc((bet.clvPricePct > 0 ? '+' : '') + bet.clvPricePct.toFixed(2) + '%')) + '</td>';
      }
      return '<td class="num">—</td>';
    }
    if (key === 'edgePct') {
      return '<td class="num">' + (bet.edgePct == null ? '—' : esc('+' + bet.edgePct.toFixed(2) + '%')) + '</td>';
    }
    if (key === 'kellyFull') {
      const text = bet.kellyFull == null ? '—' : formatPct(bet.kellyFull * 100);
      const flatPct = Math.round(state.book.policy.flatStakePct * 1000) / 10;
      const flat = bet.sizing === 'flat' ? '<span class="sub">flat ' + esc(String(flatPct)) + '%</span>' : '';
      return '<td class="num">' + mark(bet.sample.kelly, esc(text)) + flat + '</td>';
    }
    if (key === 'kellyFractionUsed') {
      return '<td class="num">' + mark(bet.sample.kellyFraction, esc(bet.kellyFractionUsed.toFixed(2) + '×')) + '</td>';
    }
    if (key === 'stakeDollars') return '<td class="num">' + mark(bet.sample.stake, esc(formatMoney(bet.stakeDollars))) + '</td>';
    if (key === 'stakePct') return '<td class="num">' + mark(bet.sample.stake, esc(formatPct(bet.stakePct * 100))) + '</td>';
    if (key === 'result') {
      const cls = bet.result === 'Win' ? 'badge-win' : bet.result === 'Loss' ? 'badge-loss' : bet.result === 'Push' ? 'badge-push' : 'badge-pending';
      const title = scoreTitle(bet);
      return '<td><span class="badge ' + cls + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(bet.result) + '</span></td>';
    }
    if (key === 'pnlDollars') {
      if (bet.pnlDollars == null) return '<td class="num muted">—</td>';
      const units = bet.units == null ? '' : '<span class="sub">' + esc(formatUnits(bet.units)) + '</span>';
      return '<td class="num ' + signClass(bet.pnlDollars) + '">' + mark(bet.sample.pnl, esc(formatMoney(bet.pnlDollars, true))) + units + '</td>';
    }
    if (key === 'runningEquity') {
      return '<td class="num">' + mark(state.book.equityIsSample, esc(formatMoney(bet.runningEquity))) + '</td>';
    }
    if (key === 'latencyMs') return '<td class="num">' + mark(bet.sample.latency, esc(formatLatency(bet.latencyMs))) + '</td>';
    return '<td></td>';
  }

  function sortValue(bet, key) {
    if (key === 'placedAt') return bet.placedAt ? bet.placedAt.getTime() : 0;
    if (key === 'pickLabel') return pickLabel(bet);
    if (key === 'modelLine') return bet.modelSpread == null ? bet.modelAmerican : bet.modelSpread;
    if (key === 'clv') return bet.market === 'Spread' ? bet.clvPts : bet.clvPricePct;
    if (key === 'result') return bet.result || '';
    const v = bet[key];
    if (v == null) return null;
    return v;
  }

  function renderBlotter(rows) {
    const head = $('blotter-head');
    head.innerHTML = COLUMNS.map(function (col) {
      const arrow = state.sortKey === col.key ? (state.sortDir === 'asc' ? '▲' : '▼') : '';
      const sample = col.sample ? '<span class="sample-mark" title="Sample unless a real value is logged">*</span>' : '';
      return '<th scope="col"><button type="button" data-sort="' + col.key + '">' +
        esc(col.label) + sample + '<span class="sort-arrow">' + arrow + '</span></button></th>';
    }).join('');

    const sorted = rows.slice().sort(function (a, b) {
      const av = sortValue(a, state.sortKey);
      const bv = sortValue(b, state.sortKey);
      const dir = state.sortDir === 'asc' ? 1 : -1;
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === 'string' || typeof bv === 'string') return String(av).localeCompare(String(bv)) * dir;
      return (av - bv) * dir;
    });

    $('blotter-count').textContent = sorted.length + ' rows';
    const empty = $('blotter-empty');
    const table = $('blotter');
    if (!sorted.length) {
      empty.hidden = false;
      table.hidden = true;
      $('blotter-body').innerHTML = '';
      return;
    }
    empty.hidden = true;
    table.hidden = false;
    $('blotter-body').innerHTML = sorted.map(function (bet) {
      bet.pickLabel = pickLabel(bet);
      return '<tr>' + COLUMNS.map(function (col) { return cell(bet, col.key); }).join('') + '</tr>';
    }).join('');
  }

  function buildView() {
    const book = state.book;
    const now = new Date();
    const range = requestedRange(now);
    const settled = book.settled;
    syncDateInputs(range, settled);
    setPresets();

    const windowSettled = settled.filter(function (b) { return inRange(b.gameDate, range.start, range.end); });
    const windowBets = book.bets.filter(function (b) { return inRange(b.gameDate, range.start, range.end); });
    const sliceSettled = windowSettled.filter(sliceMatches);
    const sliceBets = windowBets.filter(sliceMatches);
    const filtered = state.sport !== 'all' || state.model !== 'all';

    const first = settled[0] ? settled[0].gameDate : null;
    const last = settled.length ? settled[settled.length - 1].gameDate : null;
    let axisStart = range.start || (first ? startOfDay(first) : startOfDay(now));
    let note = '';
    const historyInside = range.start && first && startOfDay(first).getTime() > startOfDay(range.start).getTime() && windowSettled.length;
    if (!windowSettled.length) {
      note = 'No settled bets in this window. The line is book value carried forward' +
        (last ? ', last graded ' + formatDate(last) : '') + '.';
    } else if (historyInside) {
      axisStart = startOfDay(first);
      const coversAll = !last || range.end.getTime() >= startOfDay(last).getTime();
      const label = PRESET_LABELS[state.preset] || 'range';
      note = coversAll
        ? 'The graded record starts ' + formatDate(first) + ', so this ' + label + ' view is the entire book.'
        : 'The graded record starts ' + formatDate(first) + ', so the chart starts at the first bet instead of the beginning of this range.';
    } else if (state.preset === 'all' && first) {
      note = 'Full record from ' + formatDate(first) + (last ? ' through ' + formatDate(last) : '') + '.';
    }

    const carried = equityBefore(settled, axisStart);
    let points;
    if (!windowSettled.length) {
      const y = equityBefore(settled, range.start || axisStart);
      const endX = range.end.getTime();
      const startX = (range.start || axisStart).getTime();
      points = [{ x: startX, y: y, bet: null }, { x: Math.max(endX, startX + 1), y: y, bet: null }];
    } else {
      points = [{ x: axisStart.getTime(), y: carried, bet: null }];
      windowSettled.forEach(function (b) {
        points.push({ x: (b.placedAt || b.gameDate).getTime(), y: b.runningEquity, bet: b });
      });
      const endX = range.end.getTime();
      if (endX > points[points.length - 1].x) {
        points.push({ x: endX, y: points[points.length - 1].y, bet: null });
      }
    }

    const bookNow = settled.length ? settled[settled.length - 1].runningEquity : book.policy.startingBankroll;
    const atStart = equityBefore(settled, range.start);
    const periodChange = (windowSettled.length ? windowSettled[windowSettled.length - 1].runningEquity : atStart) - atStart;
    const drawdown = maxDrawdown(points.map(function (p) { return p.y; }));

    return {
      range: range,
      windowSettled: windowSettled,
      windowBets: windowBets,
      sliceSettled: sliceSettled,
      sliceBets: sliceBets,
      filtered: filtered,
      points: points,
      note: note,
      bookNow: bookNow,
      periodChange: periodChange,
      drawdown: drawdown
    };
  }

  function render() {
    const view = buildView();
    const note = $('filter-note');
    if (view.filtered) {
      note.hidden = false;
      note.textContent = 'Record, P&L, ROI, units, win rate, CLV, splits, and latency follow the sport and model filters. Book value, drawdown, and the chart stay on the whole account.';
    } else {
      note.hidden = true;
    }
    renderKpis(view);
    renderChart(view);
    renderSplits(view.sliceSettled);
    const timed = view.sliceBets.filter(function (b) { return b.latencyMs != null; });
    const allTimed = state.book.bets.filter(sliceMatches).filter(function (b) { return b.latencyMs != null; });
    renderLatency(timed, allTimed);
    renderOpen(state.book.pending.filter(sliceMatches));
    let log = view.sliceBets;
    if (state.result !== 'all') log = log.filter(function (b) { return b.result === state.result; });
    renderBlotter(log);
  }

  function preferredDark() {
    try {
      const stored = localStorage.getItem('orb-theme');
      if (stored === 'dark') return true;
      if (stored === 'light') return false;
      return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch (e) {
      return false;
    }
  }

  function applyTheme(dark) {
    document.body.classList.toggle('dark', dark);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    const btn = $('theme-toggle');
    btn.textContent = dark ? '☀️' : '🌙';
    btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    if (state.book) renderChart(buildView());
  }

  function bind() {
    $('presets').addEventListener('click', function (event) {
      const btn = event.target.closest('[data-preset]');
      if (!btn) return;
      state.preset = btn.dataset.preset;
      state.customStart = null;
      state.customEnd = null;
      render();
    });
    $('date-from').addEventListener('change', function () {
      state.preset = 'custom';
      state.customStart = parseInput($('date-from').value);
      state.customEnd = parseInput($('date-to').value) || new Date();
      render();
    });
    $('date-to').addEventListener('change', function () {
      state.preset = 'custom';
      state.customStart = parseInput($('date-from').value);
      state.customEnd = parseInput($('date-to').value);
      render();
    });
    $('filter-sport').addEventListener('change', function () {
      state.sport = $('filter-sport').value;
      render();
    });
    $('filter-model').addEventListener('change', function () {
      state.model = $('filter-model').value;
      render();
    });
    $('filter-result').addEventListener('change', function () {
      state.result = $('filter-result').value;
      render();
    });
    $('blotter-head').addEventListener('click', function (event) {
      const btn = event.target.closest('[data-sort]');
      if (!btn) return;
      const key = btn.dataset.sort;
      if (state.sortKey === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      else {
        state.sortKey = key;
        state.sortDir = key === 'matchup' || key === 'sport' || key === 'pickLabel' || key === 'result' ? 'asc' : 'desc';
      }
      render();
    });
    $('theme-toggle').addEventListener('click', function () {
      const dark = !document.body.classList.contains('dark');
      try { localStorage.setItem('orb-theme', dark ? 'dark' : 'light'); } catch (e) {}
      applyTheme(dark);
    });
    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
        try { if (localStorage.getItem('orb-theme')) return; } catch (e) { return; }
        applyTheme(preferredDark());
      });
    }
  }

  async function start() {
    applyTheme(preferredDark());
    bind();
    try {
      state.book = await OrbBook.loadBook();
      window.OrbBook.last = state.book;
      fillFilters();
      renderFiles();
      renderSummary();
      $('loading').hidden = true;
      $('app').hidden = false;
      render();
    } catch (err) {
      $('loading').hidden = true;
      $('load-summary').textContent = 'The book did not load.';
      const el = $('load-error');
      el.hidden = false;
      el.textContent = err && err.message ? err.message : String(err);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
