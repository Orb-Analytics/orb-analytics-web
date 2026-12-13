/* v1 model book.
   Chart treatment is the Benites Capital performance chart: an SVG line,
   range pills in the card header, labels on the right, a hairline grid,
   and a hover readout. Gains are Orb purple. Losses are graphite.
   Stakes are 1.5% of the book and P&L uses the posted American line.
   Novig fills, closing numbers, and clocks stay sample unless a staff
   member is signed in and the trading bot has a matching record
   (internal/firebase-internal.js, see renderLive). Later work is
   listed in ROADMAP.md.
*/
(function () {
  const PRESETS = {
    '1m': '1M',
    '6m': '6M',
    ytd: 'YTD',
    '1y': '1Y',
    '5y': '5Y',
    '10y': '10Y',
    all: 'All'
  };

  // Time to Trade = model finished (signal) to Novig confirmed the order (acked_at).
  const TTT_TIP = 'Time to Trade: from the model finishing its picks to Novig confirming the order. Goal: 120 seconds.';
  const TTT_GOAL_MS = 120 * 1000;
  const ET_ZONE = 'America/New_York';

  const COLS = [
    { key: 'placedAt', label: 'Date', align: 'left' },
    { key: 'sport', label: 'Sport', align: 'left', filter: 'focus' },
    { key: 'pick', label: 'Pick', align: 'left' },
    { key: 'type', label: 'Type', align: 'left', filter: 'type' },
    { key: 'line', label: 'Line' },
    { key: 'odds', label: 'Odds' },
    { key: 'stakePct', label: 'Stake' },
    { key: 'result', label: 'Result', align: 'left', filter: 'result' },
    { key: 'clv', label: 'CLV' },
    { key: 'pnlDollars', label: 'P&L' },
    { key: 'latencyMs', label: 'Time to Trade', sample: true, title: TTT_TIP }
  ];

  const MODELS = [
    { id: 'NFL', color: '#9A29E9' },
    { id: 'NBA', color: '#D97706' },
    { id: 'MLB', color: '#0284C7' }
  ];

  const state = {
    book: null,
    preset: 'all',
    focus: 'all',
    ma: false,
    sport: 'all',
    model: 'all',
    result: 'all',
    type: 'all',
    sortKey: 'placedAt',
    sortDir: 'desc',
    openId: null,
    menu: null,
    points: null,
    color: '#9A29E9',
    chartW: 0,
    windowBets: [],
    live: null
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
    return startOfDay(d);
  }

  function formatDate(d) {
    if (!d) return '—';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatMonth(d) {
    return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  }

  function formatTime(d) {
    if (!d) return '—';
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }

  function formatDateTime(d) {
    return d ? formatDate(d) + ' ' + formatTime(d) : '—';
  }

  // Time to Trade in seconds, e.g. 84.2 s
  function formatSeconds(ms) {
    if (ms == null || !Number.isFinite(Number(ms)) || Number(ms) < 0) return '—';
    const s = Number(ms) / 1000;
    if (s < 100) return s.toFixed(1) + ' s';
    return Math.round(s).toLocaleString('en-US') + ' s';
  }

  // Trader timestamps are UTC ISO strings; show them in Eastern time.
  function etDay(d) {
    return d.toLocaleDateString('en-US', { timeZone: ET_ZONE });
  }

  function etClock(d, withDate) {
    if (!d) return '—';
    const opts = { timeZone: ET_ZONE, hour: 'numeric', minute: '2-digit', second: '2-digit' };
    if (withDate) { opts.month = 'short'; opts.day = 'numeric'; }
    return d.toLocaleString('en-US', opts) + ' ET';
  }

  function formatMoney(n, signed) {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    const v = Number(n);
    const body = Math.abs(v).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
    if (v < 0) return '-' + body;
    if (signed && v > 0) return '+' + body;
    return body;
  }

  function formatAxisMoney(n) {
    const v = Math.round(n);
    const sign = v < 0 ? '-' : '';
    const abs = Math.abs(v);
    if (abs >= 1000) return sign + '$' + Math.round(abs / 1000) + 'k';
    return sign + '$' + abs.toLocaleString('en-US');
  }

  function formatPct(n, digits) {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    const v = Number(n);
    return (v > 0 ? '+' : '') + v.toFixed(digits == null ? 2 : digits) + '%';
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
    return Math.floor(m / 60) + 'h ' + (m % 60) + 'm';
  }

  function tone(n) {
    if (n == null || !Number.isFinite(Number(n)) || Number(n) === 0) return '';
    return Number(n) > 0 ? 'up' : 'dn';
  }

  function mark(sample, text) {
    return sample ? text + '<span class="sample-mark" title="Sample">*</span>' : text;
  }

  function logoHTML(sport, name, size) {
    const teams = window.OrbTeams;
    const url = teams ? teams.url(sport, name) : null;
    const cls = size === 'inline' ? 'logo-inline' : (size >= 32 ? 'logo-lg' : 'logo-sm');
    if (!url) return leagueHTML(sport, cls);
    const league = teams.leagueUrl(sport);
    const label = teams.short(name) || '?';
    const leagueImg = league
      ? '<img src="' + esc(league) + '" alt="" loading="lazy" decoding="async" hidden onerror="this.hidden=true;this.nextElementSibling.hidden=false">'
      : '';
    return '<span class="logo-tile ' + cls + '"><img src="' + esc(url) + '" alt="" loading="lazy" decoding="async" onerror="this.hidden=true;this.nextElementSibling.hidden=false">' +
      leagueImg + '<span class="logo-fallback" hidden>' + esc(label) + '</span></span>';
  }

  function leagueHTML(sport, sizeClass) {
    const url = window.OrbTeams ? OrbTeams.leagueUrl(sport) : null;
    const cls = sizeClass || 'league';
    const fb = '<span class="logo-fallback">' + esc(sport || '?') + '</span>';
    if (!url) return '<span class="logo-tile ' + cls + '">' + fb + '</span>';
    return '<span class="logo-tile ' + cls + '"><img src="' + esc(url) + '" alt="" loading="lazy" decoding="async" onerror="this.hidden=true;this.nextElementSibling.hidden=false">' +
      '<span class="logo-fallback" hidden>' + esc(sport || '?') + '</span></span>';
  }

  // Only the side we are on. A total or a pick that is not a team gets the league mark.
  // Inline marks have no tile: the same size in the log and in open bets.
  function exposureLogo(bet) {
    const known = window.OrbTeams && OrbTeams.espn(bet.sport, bet.pick);
    if (known) return logoHTML(bet.sport, bet.pick, 'inline');
    return leagueHTML(bet.sport, 'logo-inline');
  }

  function betType(bet) {
    const pick = String(bet.pick || '').trim().toLowerCase();
    if (pick === 'over' || pick === 'o' || pick.indexOf('over') === 0) return 'Total';
    if (pick === 'under' || pick === 'u' || pick.indexOf('under') === 0) return 'Total';
    if (bet.modelSpread == null) return 'ML';
    return 'Spread';
  }

  function lineNumber(bet) {
    const type = betType(bet);
    if (type === 'ML' || bet.modelSpread == null) return null;
    return bet.modelSpread;
  }

  function lineText(bet) {
    const type = betType(bet);
    if (type === 'ML') return null;
    const n = lineNumber(bet);
    if (n == null) return null;
    if (type === 'Total') {
      const under = String(bet.pick || '').trim().toLowerCase().indexOf('u') === 0;
      return (under ? 'U ' : 'O ') + Math.abs(Number(n)).toFixed(1);
    }
    return formatSpread(n);
  }

  // NBA `clv` is spread points: how far the number moved toward the pick
  // from the morning line to tip-off. Same reading as the public history table.
  function realClv(bet) {
    if (!bet || bet.sport !== 'NBA' || !bet.file || bet.file.clv == null) return null;
    return bet.file.clv;
  }

  function formatClv(v, digits) {
    const d = digits == null ? 1 : digits;
    const r = Math.abs(v) < 0.5 * Math.pow(10, -d) ? 0 : Number(v);
    return (r > 0 ? '+' : '') + r.toFixed(d) + ' pts';
  }

  function postedText(bet) {
    const price = formatAmerican(bet.modelAmerican);
    if (bet.modelSpread == null) return 'ML ' + price;
    return formatSpread(bet.modelSpread) + ' · ' + price;
  }

  function novigText(bet) {
    const line = bet.market === 'Moneyline' || bet.novigSpread == null ? 'ML' : formatSpread(bet.novigSpread);
    return line + ' · ' + formatAmerican(bet.novigAmerican);
  }

  function modelSummary(picks) {
    const rows = picks.map(function (b) { return { result: b.result, units: b.units || 0 }; });
    const pushes = picks.filter(function (b) { return b.result === 'Push'; }).length;
    if (window.OrbModelRoi) {
      const summary = OrbModelRoi.computeSummary(rows);
      return {
        wins: summary.wins,
        losses: summary.losses,
        pushes: pushes,
        winRate: summary.total_picks ? Number(summary.win_rate) : null,
        units: summary.total_units,
        roi: OrbModelRoi.roiFromSummary(summary)
      };
    }
    const wins = picks.filter(function (b) { return b.result === 'Win'; }).length;
    const losses = picks.filter(function (b) { return b.result === 'Loss'; }).length;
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
    if (state.preset === 'all') return { start: null, end: end };
    if (state.preset === 'ytd') return { start: new Date(now.getFullYear(), 0, 1), end: end };
    const months = { '1m': -1, '6m': -6, '1y': -12, '5y': -60, '10y': -120 };
    return { start: addMonths(now, months[state.preset]), end: end };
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

  function niceTicks(lo, hi, count) {
    const span = hi - lo || 1;
    const rough = span / count;
    const mag = Math.pow(10, Math.floor(Math.log10(rough)));
    const res = rough / mag;
    const nice = res >= 7 ? 10 : res >= 3 ? 5 : res >= 1.5 ? 2 : 1;
    const step = nice * mag;
    const out = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + step * 0.01; v += step) out.push(v);
    return out.length ? out : [lo, hi];
  }

  function addDays(date, n) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() + n);
    return d;
  }

  function useWeekly() {
    return state.preset === '1y' || state.preset === '5y' || state.preset === '10y' || state.preset === 'all';
  }

  function modelEquityBefore(bets, from) {
    let prior = 0;
    const t = startOfDay(from).getTime();
    bets.forEach(function (b) {
      if (startOfDay(b.gameDate).getTime() < t && b.pnlDollars != null) prior += b.pnlDollars;
    });
    return state.book.policy.startingBankroll + prior;
  }

  // One close per calendar day. Empty days keep the previous close, so a
  // quiet stretch is a flat line. Nothing is interpolated between days.
  function dailyCloses(bets, from, to, mode) {
    const byDay = new Map();
    bets.forEach(function (b) {
      const k = startOfDay(b.gameDate).getTime();
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push(b);
    });
    let eq = mode === 'combined' ? equityBefore(state.book.settled, from) : modelEquityBefore(bets, from);
    const points = [];
    let cursor = startOfDay(from);
    const end = startOfDay(to);
    while (cursor.getTime() <= end.getTime()) {
      const t = cursor.getTime();
      const dayBets = byDay.get(t) || [];
      let pnl = 0;
      dayBets.forEach(function (b) {
        if (b.pnlDollars != null) pnl += b.pnlDollars;
      });
      if (mode === 'combined') {
        if (dayBets.length) eq = dayBets[dayBets.length - 1].runningEquity;
      } else {
        eq = Math.round((eq + pnl) * 100) / 100;
      }
      points.push({
        x: t + 12 * 60 * 60 * 1000,
        y: eq,
        pnl: Math.round(pnl * 100) / 100,
        bets: dayBets
      });
      cursor = addDays(cursor, 1);
    }
    return points;
  }

  // Sunday close, plus the last day if the range does not end on Sunday.
  function toWeekly(daily) {
    if (daily.length < 2) return daily.slice();
    const out = [];
    let bucket = [];
    function flush() {
      if (!bucket.length) return;
      const endPoint = bucket[bucket.length - 1];
      out.push({
        x: endPoint.x,
        y: endPoint.y,
        pnl: Math.round(bucket.reduce(function (s, p) { return s + p.pnl; }, 0) * 100) / 100,
        bets: bucket.reduce(function (s, p) { return s.concat(p.bets); }, []),
        weekly: true
      });
      bucket = [];
    }
    daily.forEach(function (p) {
      bucket.push(p);
      if (new Date(p.x).getDay() === 0) flush();
    });
    flush();
    return out.length ? out : daily.slice();
  }

  function withMa(plotted, daily) {
    const idx = new Map();
    daily.forEach(function (p, i) { idx.set(startOfDay(new Date(p.x)).getTime(), i); });
    return plotted.map(function (p) {
      const i = idx.get(startOfDay(new Date(p.x)).getTime());
      if (i == null || i < 6) return Object.assign({}, p, { ma: null });
      let sum = 0;
      for (let k = i - 6; k <= i; k++) sum += daily[k].y;
      return Object.assign({}, p, { ma: sum / 7 });
    });
  }

  function seriesFor(bets, range, mode) {
    const sorted = bets.slice().sort(function (a, b) {
      return a.gameDate - b.gameDate || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });
    const first = sorted.length ? startOfDay(sorted[0].gameDate) : null;
    let start = range.start ? startOfDay(range.start) : (first || startOfDay(new Date()));
    const end = startOfDay(range.end);
    const inWindow = sorted.filter(function (b) { return inRange(b.gameDate, range.start, range.end); });
    let clipped = false;
    if (range.start && first && first.getTime() > start.getTime() && inWindow.length) {
      start = first;
      clipped = true;
    }
    if (end.getTime() < start.getTime()) start = end;
    return { start: start, end: end, clipped: clipped, daily: dailyCloses(sorted, start, end, mode), inWindow: inWindow };
  }

  function buildView() {
    const book = state.book;
    const range = requestedRange(new Date());
    const focused = state.focus === 'all' ? book.settled : book.settled.filter(function (b) { return b.sport === state.focus; });
    const mode = state.focus === 'all' ? 'combined' : 'model';
    const built = seriesFor(focused, range, mode);
    const daily = built.daily;
    let plotted = useWeekly() ? toWeekly(daily) : daily;
    const atStart = mode === 'combined' ? equityBefore(book.settled, built.start) : modelEquityBefore(focused, built.start);
    if (plotted.length && Math.abs(plotted[0].y - atStart) > 0.5) {
      plotted = [{ x: built.start.getTime(), y: atStart, pnl: 0, bets: [], anchor: true, weekly: useWeekly() }].concat(plotted);
    }
    plotted = withMa(plotted, daily);
    const endLevel = daily.length ? daily[daily.length - 1].y : atStart;
    const periodChange = endLevel - atStart;
    const windowBets = book.bets.filter(function (b) { return inRange(b.gameDate, range.start, range.end); });
    const grain = useWeekly() ? 'Weekly close' : 'Daily close';
    let note = grain + '. ' + (useWeekly() ? 'Empty weeks stay flat.' : 'Empty days stay flat.') + ' The line is not curved.';
    if (!built.inWindow.length) note = 'No settled bets in this window. The line is the book carried forward. ' + note;
    else if (built.clipped) note = 'Record starts ' + formatDate(built.start) + ', so this ' + PRESETS[state.preset] + ' view begins there. ' + note;
    if (state.ma) note += ' The dashed line is the 7-day average of the daily closes.';
    note += ' Each pick stakes 1.5% of the book on its game date. Dollar P&L uses the posted line.';
    if (state.focus !== 'all') note += ' ' + state.focus + ' is tracked as its own book from the same starting bankroll.';
    const bookNow = state.focus === 'all'
      ? (book.settled.length ? book.settled[book.settled.length - 1].runningEquity : book.policy.startingBankroll)
      : book.policy.startingBankroll + focused.reduce(function (s, b) { return s + (b.pnlDollars || 0); }, 0);

    return {
      range: range,
      windowSettled: built.inWindow,
      windowBets: windowBets,
      daily: daily,
      points: plotted,
      note: note,
      bookNow: bookNow,
      periodChange: periodChange,
      periodPct: atStart ? (periodChange / atStart) * 100 : null,
      drawdown: maxDrawdown(daily.map(function (p) { return p.y; })),
      summary: modelSummary(built.inWindow),
      color: state.focus === 'all' ? '#9A29E9' : (MODELS.find(function (m) { return m.id === state.focus; }) || MODELS[0]).color
    };
  }

  function pathFrom(points, sx, sy, read) {
    let d = '';
    let started = false;
    points.forEach(function (p) {
      const v = read(p);
      if (v == null || !Number.isFinite(v)) { started = false; return; }
      d += (started ? 'L' : 'M') + sx(p.x).toFixed(1) + ' ' + sy(v).toFixed(1) + ' ';
      started = true;
    });
    return d.trim();
  }

  function drawChart(host, points, color) {
    if (!points || !points.length) return;
    const dark = document.body.classList.contains('dark');
    const W = Math.max(320, host.clientWidth || 640);
    state.chartW = W;
    const H = Math.max(240, host.clientHeight > 80 ? host.clientHeight : (window.innerWidth < 700 ? 240 : 320));
    state.chartH = H;
    const pad = { l: 4, r: 64, t: 14, b: 28 };
    const ys = points.map(function (p) { return p.y; });
    let lo = Math.min.apply(null, ys);
    let hi = Math.max.apply(null, ys);
    const yPad = Math.max((hi - lo) * 0.08, 2500);
    lo -= yPad;
    hi += yPad;
    const innerW = W - pad.l - pad.r;
    const x0 = points[0].x;
    const x1 = points[points.length - 1].x || (x0 + 1);
    const sx = function (t) {
      return pad.l + (x1 === x0 ? innerW / 2 : ((t - x0) / (x1 - x0)) * innerW);
    };
    const sy = function (v) {
      return pad.t + ((hi - v) / (hi - lo)) * (H - pad.t - pad.b);
    };
    const grid = dark ? 'rgba(255,255,255,0.08)' : 'rgba(28,31,36,0.08)';
    const mute = dark ? '#A1A1AA' : '#6B7280';
    const ink = dark ? '#E4E4E7' : '#1C1F24';
    const accent = color || '#9A29E9';
    const spanDays = (x1 - x0) / 86400000;
    let g = '';
    niceTicks(lo, hi, 4).forEach(function (v) {
      const y = sy(v).toFixed(1);
      g += '<line x1="' + pad.l + '" x2="' + (W - pad.r) + '" y1="' + y + '" y2="' + y + '" stroke="' + grid + '"/>';
      g += '<text x="' + (W - pad.r + 8) + '" y="' + (Number(y) + 4) + '" fill="' + mute + '" font-size="12">' + esc(formatAxisMoney(v)) + '</text>';
    });
    const baseY = sy(points[0].y).toFixed(1);
    g += '<line x1="' + pad.l + '" x2="' + (W - pad.r) + '" y1="' + baseY + '" y2="' + baseY + '" stroke="' + mute + '" stroke-dasharray="4 4" stroke-opacity="0.55"/>';
    const labels = W < 640 ? 3 : (spanDays > 400 ? 4 : 3);
    for (let i = 0; i < labels; i++) {
      const t = x0 + (x1 - x0) * (labels === 1 ? 0 : i / (labels - 1));
      const anchor = i === 0 ? 'start' : i === labels - 1 ? 'end' : 'middle';
      const text = spanDays > 120 ? formatMonth(new Date(t)) : formatDate(new Date(t)).replace(/, \d{4}$/, '');
      g += '<text x="' + sx(t).toFixed(1) + '" y="' + (H - 8) + '" fill="' + mute + '" font-size="12" text-anchor="' + anchor + '">' + esc(text) + '</text>';
    }
    if (state.ma) {
      const ma = pathFrom(points, sx, sy, function (p) { return p.ma; });
      if (ma) g += '<path d="' + ma + '" fill="none" stroke="' + mute + '" stroke-width="1.5" stroke-dasharray="5 4" stroke-linejoin="round" stroke-linecap="round"/>';
    }
    const d = pathFrom(points, sx, sy, function (p) { return p.y; });
    g += '<path d="' + d + '" fill="none" stroke="' + accent + '" stroke-width="2.25" stroke-linejoin="miter" stroke-linecap="round"/>';
    const last = points[points.length - 1];
    g += '<circle cx="' + sx(last.x).toFixed(1) + '" cy="' + sy(last.y).toFixed(1) + '" r="3.5" fill="' + accent + '"/>';
    g += '<line id="xh" y1="' + pad.t + '" y2="' + (H - pad.b) + '" stroke="' + ink + '" stroke-dasharray="3 3" visibility="hidden"/>';
    g += '<circle id="xd" r="4.5" fill="' + accent + '" stroke="' + (dark ? '#1C1C1F' : '#FFFFFF') + '" stroke-width="2" visibility="hidden"/>';

    host.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Book value over the selected range">' + g + '</svg>';
    const tip = document.createElement('div');
    tip.className = 'tip';
    tip.hidden = true;
    host.appendChild(tip);
    const svg = host.querySelector('svg');
    const cross = svg.querySelector('#xh');
    const dot = svg.querySelector('#xd');

    function nearest(clientX) {
      const rect = svg.getBoundingClientRect();
      const vx = ((clientX - rect.left) / rect.width) * W;
      const t = x0 + ((vx - pad.l) / innerW) * (x1 - x0);
      let best = 0;
      let bestD = Infinity;
      for (let i = 0; i < points.length; i++) {
        const dist = Math.abs(points[i].x - t);
        if (dist < bestD) { bestD = dist; best = i; }
      }
      return points[best];
    }

    function show(clientX) {
      const p = nearest(clientX);
      const x = sx(p.x).toFixed(1);
      const y = sy(p.y).toFixed(1);
      cross.setAttribute('x1', x);
      cross.setAttribute('x2', x);
      cross.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', x);
      dot.setAttribute('cy', y);
      dot.setAttribute('visibility', 'visible');
      const n = (p.bets || []).length;
      const when = p.weekly ? 'Week ending ' + formatDate(new Date(p.x)) : formatDate(new Date(p.x));
      const move = (p.weekly ? 'Week ' : 'Day ') + formatMoney(p.pnl || 0, true) + ' · ' + n + (n === 1 ? ' bet' : ' bets');
      let extra = '<div class="tr"><span>' + esc(move) + '</span></div>';
      if (state.ma && p.ma != null) extra += '<div class="tr"><span>7-day avg</span><span>' + esc(formatMoney(p.ma)) + '</span></div>';
      tip.innerHTML = '<div class="td">' + esc(when) + '</div><div class="tv">' + esc(formatMoney(p.y)) + '</div>' + extra;
      tip.hidden = false;
      const rect = svg.getBoundingClientRect();
      const hostRect = host.getBoundingClientRect();
      const px = ((Number(x) / W) * rect.width) + (rect.left - hostRect.left);
      let left = px + 12;
      if (left + tip.offsetWidth > host.clientWidth) left = px - 12 - tip.offsetWidth;
      tip.style.left = Math.max(0, left) + 'px';
    }

    function hide() {
      cross.setAttribute('visibility', 'hidden');
      dot.setAttribute('visibility', 'hidden');
      tip.hidden = true;
    }

    svg.addEventListener('pointermove', function (e) { show(e.clientX); });
    svg.addEventListener('pointerdown', function (e) { show(e.clientX); });
    svg.addEventListener('pointerleave', hide);
  }

  function kpi(label, value, sub, sample, valueClass, title) {
    return '<article class="kpi"' + (title ? ' title="' + esc(title) + '"' : '') + '><div class="n"><span>' + esc(label) + '</span>' +
      (sample ? '<span class="sample-pill">Sample</span>' : '') +
      '</div><div class="v ' + (valueClass || '') + '">' + value + '</div><div class="s">' + sub + '</div></article>';
  }

  function renderKpis(view) {
    const s = view.summary;
    const label = PRESETS[state.preset];
    const roiText = s.roi == null ? '—' : formatPct(s.roi, 2);
    const wr = s.winRate == null ? 'No graded picks' : s.winRate.toFixed(1) + '% win rate';
    $('kpis').innerHTML = [
      kpi('Book value', esc(formatMoney(view.bookNow)), esc(formatMoney(view.periodChange, true)) + ' in ' + label, state.book.equityIsSample, ''),
      kpi('P&L · ' + label, esc(formatMoney(view.periodChange, true)), 'Posted line, 1.5% of bankroll', state.book.equityIsSample, tone(view.periodChange)),
      kpi('ROI', esc(roiText), esc((s.units > 0 ? '+' : '') + Number(s.units).toFixed(2) + ' units, real'), false, tone(s.roi)),
      kpi('Record', esc(s.wins + '-' + s.losses + '-' + s.pushes), esc(wr), false, ''),
      kpi('Max drawdown', esc((view.drawdown.pct * 100).toFixed(1) + '%'), esc(formatMoney(view.drawdown.dollars)) + ' from peak', state.book.equityIsSample, view.drawdown.pct > 0 ? 'dn' : ''),
      kpi('Stake', (state.book.policy.stakePct * 100).toFixed(1) + '%', 'Of the bankroll when the pick is placed', false, ''),
      sampleTiles(view)
    ].join('');
  }

  function sampleTiles(view) {
    const timedBets = view.windowBets.filter(function (b) { return b.latencyMs != null; });
    const latSample = !timedBets.length || timedBets.some(function (b) { return b.sample.latency; });
    const timed = timedBets.map(function (b) { return b.latencyMs; }).sort(function (a, b) { return a - b; });
    const med = percentile(timed, 0.5);
    const p90 = percentile(timed, 0.9);
    const latValue = timed.length ? esc(formatSeconds(med)) + (latSample ? '<span class="sample-mark">*</span>' : '') : '—';
    const latSub = timed.length
      ? 'Median of ' + timed.length + ' · goal 120 s · 90th ' + formatSeconds(p90)
      : 'No placements in this window. Goal 120 s.';
    let clvValue = '<span class="dash">—</span>';
    let clvSub = 'NBA only';
    let clvTone = '';
    if (state.focus !== 'NFL' && state.focus !== 'MLB') {
      const rows = view.windowSettled.filter(function (b) { return realClv(b) != null; });
      clvSub = 'NBA only · ' + rows.length + ' picks';
      if (rows.length) {
        const avg = rows.reduce(function (s, b) { return s + realClv(b); }, 0) / rows.length;
        clvValue = esc(formatClv(avg, 2));
        clvTone = tone(avg);
      }
    }
    return [
      kpi('Time to Trade', latValue, esc(latSub), latSample, !latSample && timed.length ? (med <= TTT_GOAL_MS ? 'up' : 'warn') : '', TTT_TIP),
      kpi('Avg CLV', clvValue, esc(clvSub), false, clvTone)
    ].join('');
  }

  function renderRange(view) {
    document.querySelectorAll('#presets .main-tab').forEach(function (btn) {
      const on = btn.dataset.preset === state.preset;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const pctText = view.periodPct == null ? '' : formatPct(view.periodPct, 1);
    $('range-chg').innerHTML = pctText ? '<span class="' + tone(view.periodPct) + '">' + esc(pctText) + '</span>' : '';
    $('chart-name').textContent = 'Book value';
    $('chart-note').textContent = view.note;
    state.points = view.points;
    state.color = view.color;
    document.querySelectorAll('#focus .main-tab').forEach(function (btn) {
      const on = btn.dataset.focus === state.focus;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const maBtn = $('ma-toggle');
    maBtn.classList.toggle('on', state.ma);
    maBtn.setAttribute('aria-pressed', state.ma ? 'true' : 'false');
    drawChart($('chart'), view.points, view.color);
  }

  function sparkline(points, color) {
    if (!points.length) return '';
    const W = 320;
    const H = 56;
    const pad = 4;
    const ys = points.map(function (p) { return p.y; });
    let lo = Math.min.apply(null, ys);
    let hi = Math.max.apply(null, ys);
    if (hi - lo < 1) { lo -= 1; hi += 1; }
    const x0 = points[0].x;
    const x1 = points[points.length - 1].x || (x0 + 1);
    const sx = function (t) { return pad + ((t - x0) / (x1 - x0)) * (W - pad * 2); };
    const sy = function (v) { return pad + ((hi - v) / (hi - lo)) * (H - pad * 2); };
    const d = pathFrom(points, sx, sy, function (p) { return p.y; });
    const last = points[points.length - 1];
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="1.75" stroke-linejoin="miter" stroke-linecap="round"/><circle cx="' + sx(last.x).toFixed(1) + '" cy="' + sy(last.y).toFixed(1) + '" r="2.4" fill="' + color + '"/></svg>';
  }

  function renderModels(range) {
    $('models').innerHTML = MODELS.map(function (model) {
      const bets = state.book.settled.filter(function (b) { return b.sport === model.id; });
      const built = seriesFor(bets, range, 'model');
      const plotted = useWeekly() ? toWeekly(built.daily) : built.daily;
      const summary = modelSummary(built.inWindow);
      const dd = maxDrawdown(built.daily.map(function (p) { return p.y; }));
      const atStart = modelEquityBefore(bets, built.start);
      const endY = built.daily.length ? built.daily[built.daily.length - 1].y : atStart;
      const bookPct = atStart ? ((endY - atStart) / atStart) * 100 : null;
      const perf = bookPct == null ? '—' : formatPct(bookPct, 2);
      const units = (summary.units > 0 ? '+' : '') + Number(summary.units).toFixed(2) + 'u';
      const wr = summary.winRate == null ? '—' : summary.winRate.toFixed(1) + '%';
      return '<button type="button" class="model' + (state.focus === model.id ? ' on' : '') + '" data-focus="' + model.id + '">' +
        '<div class="mh"><span class="mh-name">' + leagueHTML(model.id) + '<b>' + model.id + '</b></span><span class="' + tone(bookPct) + '">' + esc(perf) + '</span></div>' +
        '<div class="spark">' + sparkline(plotted, model.color) + '</div>' +
        '<div class="mstats">' +
        '<div><div class="k">Units</div><div class="v ' + tone(summary.units) + '">' + esc(units) + '</div></div>' +
        '<div><div class="k">Record</div><div class="v">' + summary.wins + '-' + summary.losses + '-' + summary.pushes + '</div></div>' +
        '<div><div class="k">Win rate</div><div class="v">' + esc(wr) + '</div></div>' +
        '<div><div class="k">Drawdown</div><div class="v dn">' + (dd.pct * 100).toFixed(1) + '%</div></div>' +
        '</div></button>';
    }).join('');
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

  const HEADER_FILTERS = {
    focus: [
      { id: 'all', label: 'All' },
      { id: 'NFL', label: 'NFL' },
      { id: 'NBA', label: 'NBA' },
      { id: 'MLB', label: 'MLB' }
    ],
    type: [
      { id: 'all', label: 'All' },
      { id: 'Spread', label: 'Spread' },
      { id: 'ML', label: 'ML' },
      { id: 'Total', label: 'Total' }
    ],
    result: [
      { id: 'all', label: 'All' },
      { id: 'Win', label: 'Win' },
      { id: 'Loss', label: 'Loss' },
      { id: 'Push', label: 'Push' },
      { id: 'Pending', label: 'Pending' }
    ]
  };

  function filtersActive() {
    return state.focus !== 'all' || state.type !== 'all' || state.result !== 'all';
  }

  function filterState(name) {
    if (name === 'focus') return state.focus;
    return state[name];
  }

  function closeMenu(which) {
    state.menu = null;
    render();
    const btn = document.querySelector('[data-filter-menu="' + which + '"]');
    if (btn) btn.focus();
  }

  function passesLog(bet) {
    if (state.focus !== 'all' && bet.sport !== state.focus) return false;
    if (state.sport !== 'all' && bet.sport !== state.sport) return false;
    if (state.model !== 'all' && bet.model !== state.model) return false;
    if (state.result !== 'all' && bet.result !== state.result) return false;
    if (state.type !== 'all' && betType(bet) !== state.type) return false;
    return true;
  }

  function sortValue(bet, key) {
    if (key === 'placedAt') return bet.gameDate ? bet.gameDate.getTime() : 0;
    if (key === 'pick') return bet.pick || '';
    if (key === 'type') return betType(bet);
    if (key === 'line') return lineNumber(bet);
    if (key === 'odds') return bet.modelAmerican;
    if (key === 'clv') return realClv(bet);
    if (key === 'result') return bet.result || '';
    const v = bet[key];
    return v == null ? null : v;
  }

  function headerCell(col) {
    const on = state.sortKey === col.key;
    const arrow = on ? (state.sortDir === 'asc' ? '▲' : '▼') : '';
    const stillSample = col.key === 'latencyMs'
      ? !state.windowBets.length || state.windowBets.some(function (b) { return b.sample.latency; })
      : col.sample;
    const sample = stillSample ? '<span class="sample-mark" title="Sample">*</span>' : '';
    const text = col.align === 'left';
    const filtered = col.filter && filterState(col.filter) !== 'all';
    const open = col.filter && state.menu === col.filter;
    let caret = '';
    let menu = '';
    if (col.filter) {
      caret = '<button type="button" class="caret" data-filter-menu="' + col.filter + '" aria-haspopup="listbox" aria-expanded="' + (open ? 'true' : 'false') + '" aria-controls="menu-' + col.filter + '" aria-label="Filter ' + esc(col.label) + '">' +
        '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 4.2 6 8l3.8-3.8"/></svg></button>' +
        (filtered ? '<span class="fdot" aria-hidden="true"></span>' : '');
      if (open) {
        menu = '<div class="filter-menu" id="menu-' + col.filter + '" role="listbox" aria-label="' + esc(col.label) + '">' +
          HEADER_FILTERS[col.filter].map(function (opt) {
            const selected = filterState(col.filter) === opt.id;
            return '<button type="button" role="option" data-filter="' + col.filter + '" data-value="' + esc(opt.id) + '" aria-selected="' + (selected ? 'true' : 'false') + '">' + esc(opt.label) + '</button>';
          }).join('') + '</div>';
      }
    }
    return '<th scope="col" class="' + (text ? 'col-text' : '') + (on ? ' on' : '') + (filtered ? ' filtered' : '') + '"' + (col.title ? ' title="' + esc(col.title) + '"' : '') + '>' +
      '<div class="th-in' + (text ? '' : ' right') + '">' +
      '<button type="button" class="sort-btn" data-sort="' + col.key + '">' + esc(col.label) + sample + '<span>' + arrow + '</span></button>' +
      caret + '</div>' + menu + '</th>';
  }

  function renderLog(rows) {
    $('log-head').innerHTML = COLS.map(headerCell).join('');

    const matched = rows.filter(passesLog);
    const sorted = matched.slice().sort(function (a, b) {
      const av = sortValue(a, state.sortKey);
      const bv = sortValue(b, state.sortKey);
      const dir = state.sortDir === 'asc' ? 1 : -1;
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === 'string' || typeof bv === 'string') return String(av).localeCompare(String(bv)) * dir;
      return (av - bv) * dir;
    });

    const total = rows.length;
    const shown = matched.length;
    const active = filtersActive();
    $('log-count').textContent = total
      ? (active ? shown.toLocaleString('en-US') + ' of ' + total.toLocaleString('en-US') + ' bets' : shown.toLocaleString('en-US') + ' bets')
      : '';
    const clear = $('clear-filters');
    if (clear) clear.hidden = !active;
    const empty = $('log-empty');
    const table = $('log');
    table.hidden = false;
    if (!sorted.length) {
      empty.hidden = false;
      $('log-body').innerHTML = '';
      return;
    }
    empty.hidden = true;

    const html = [];
    sorted.forEach(function (bet) {
      const open = state.openId === bet.id;
      const pnl = bet.pnlDollars == null
        ? '<span class="dash">—</span>'
        : mark(bet.sample.pnl, esc(formatMoney(bet.pnlDollars, true)));
      const line = lineText(bet);
      const clv = realClv(bet);
      const clvCell = clv == null
        ? '<span class="dash">—</span>'
        : '<span class="' + tone(clv) + '">' + esc(formatClv(clv, 1)) + '</span>';
      html.push(
        '<tr class="bet' + (open ? ' open' : '') + '" data-id="' + esc(bet.id) + '" tabindex="0" aria-expanded="' + (open ? 'true' : 'false') + '">' +
        '<td class="col-text">' + esc(formatDate(bet.gameDate)) + '</td>' +
        '<td class="col-text">' + esc(bet.sport) + '</td>' +
        '<td class="col-text"><span class="pick-with">' + exposureLogo(bet) +
          '<span class="stack"><span class="tk">' + esc(bet.pick) + '</span><span class="nm">' + esc(bet.matchup) + '</span></span></span></td>' +
        '<td class="col-text">' + esc(betType(bet)) + '</td>' +
        '<td class="num">' + (line ? esc(line) : '<span class="dash">—</span>') + '</td>' +
        '<td class="num">' + esc(formatAmerican(bet.modelAmerican)) + '</td>' +
        '<td class="num">' + esc((bet.stakePct * 100).toFixed(2) + '%') + '</td>' +
        '<td class="col-text ' + (bet.result === 'Win' ? 'up' : bet.result === 'Loss' ? 'dn' : '') + '">' + esc(bet.result) +
          (bet.manual ? '<span class="manual-mark" title="' + esc(bet.manual.note || '') + '">' + esc(bet.manual.source === 'live-score' ? 'live score' : 'manual') + '</span>' : '') + '</td>' +
        '<td class="num">' + clvCell + '</td>' +
        '<td class="num ' + tone(bet.pnlDollars) + '">' + pnl + '</td>' +
        '<td class="num">' + mark(bet.sample.latency, esc(formatSeconds(bet.latencyMs))) + '</td>' +
        '</tr>'
      );
      if (open) html.push(detailRow(bet));
    });
    $('log-body').innerHTML = html.join('');
  }

  function detailRow(bet) {
    const fields = [
      ['Model line', postedText(bet), false],
      ['Model %', formatProb(bet.modelProb), false],
      ['Edge', bet.edgePct == null ? '—' : '+' + bet.edgePct.toFixed(2) + '%', false],
      ['Novig fill', novigText(bet), bet.sample.novigPrice || bet.sample.novigLine],
      ['Close', (bet.closeSpread == null ? 'ML' : formatSpread(bet.closeSpread)) + ' · ' + formatAmerican(bet.closeAmerican), bet.sample.closePrice || bet.sample.closeLine],
      ['Stake %', (bet.stakePct * 100).toFixed(2) + '%', false],
      ['Full Kelly', bet.kellyFull == null ? '—' : formatPct(bet.kellyFull * 100, 2), bet.sample.kelly],
      ['Stake', formatMoney(bet.stakeDollars), bet.sample.stake],
      ['Units', bet.units == null ? '—' : (bet.units > 0 ? '+' : '') + Number(bet.units).toFixed(2) + 'u', false],
      ['Book after', formatMoney(bet.runningEquity), state.book.equityIsSample],
      ['Signal', formatDateTime(bet.signalAt), bet.sample.signal],
      ['Placed', formatDateTime(bet.placedAt), bet.sample.placed],
      ['Time to Trade', formatSeconds(bet.latencyMs), bet.sample.latency]
    ];
    if (bet.live) {
      const o = bet.live;
      fields.push(['Trader', liveStatusText(o) + ' · ' + (o.filled_qty || 0) + '/' + (o.qty || 0) + ' filled', false]);
      fields.push(['Filled', formatDateTime(parseTs(o.first_fill_at)), false]);
      fields.push(['Trader stake', formatMoney(o.stake_usd), false]);
    }
    const clv = realClv(bet);
    if (clv != null) fields.splice(5, 0, ['CLV', formatClv(clv, 1), false]);
    if (bet.manual) fields.push(['Grade', bet.manual.note || 'Manual', false]);
    const cells = fields.map(function (f) {
      return '<div><div class="k">' + esc(f[0]) + '</div><div class="v">' + mark(f[2], esc(f[1])) + '</div></div>';
    }).join('');
    return '<tr class="detail-row"><td colspan="' + COLS.length + '"><div class="detail"><div class="detail-grid">' + cells +
      '<div class="id">Bet id ' + esc(bet.id) + ' — paste a real fill under this key in tracker-data.js</div></div></div></td></tr>';
  }

  function clvText(bet) {
    if (bet.market === 'Spread' && bet.clvPts != null) return (bet.clvPts > 0 ? '+' : '') + bet.clvPts.toFixed(1) + ' pts';
    if (bet.clvPricePct != null) return formatPct(bet.clvPricePct, 2);
    return '—';
  }

  function renderOpen() {
    const rows = state.book.pending.filter(function (b) {
      if (state.focus !== 'all' && b.sport !== state.focus) return false;
      if (state.sport !== 'all' && b.sport !== state.sport) return false;
      if (state.model !== 'all' && b.model !== state.model) return false;
      return true;
    }).sort(function (a, b) { return b.gameDate - a.gameDate || (a.id < b.id ? -1 : 1); });
    const card = $('open-card');
    if (!rows.length) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    const risk = rows.reduce(function (sum, b) { return sum + (b.stakeDollars || 0); }, 0);
    $('open-count').innerHTML = rows.length + ' open · ' + esc(formatMoney(risk)) + ' at risk';
    $('open-list').innerHTML = rows.map(function (bet) {
      return '<article class="open-bet">' +
        '<div class="ob-logos">' + exposureLogo(bet) + '</div>' +
        '<div class="ob-main"><div class="ob-pick">' + esc(bet.pick) + '</div>' +
        '<div class="cap">' + esc(betType(bet)) + (lineText(bet) ? ' · ' + esc(lineText(bet)) : '') + ' · ' + esc(bet.matchup) + ' · ' + esc(formatDate(bet.gameDate)) + ' · ' + mark(bet.sample.latency, esc(formatSeconds(bet.latencyMs))) + '</div></div>' +
        '<div class="ob-px"><div class="ob-price">' + esc(formatAmerican(bet.modelAmerican)) + '</div>' +
        '<div class="cap">' + esc(formatMoney(bet.stakeDollars)) + '</div></div>' +
        '</article>';
    }).join('');
  }

  function render() {
    const view = buildView();
    state.windowBets = view.windowBets;
    renderRange(view);
    renderKpis(view);
    renderModels(view.range);
    renderOpen();
    renderLog(view.windowBets);
    renderLive();
  }

  // ---- Live trading (internal/firebase-internal.js) ----------------------
  const LIVE_STALE_MS = 10 * 60 * 1000;
  const LIVE_STATUS = {
    NEW: 'Queued', SENDING: 'Sending', OPEN: 'Resting', FILLED: 'Filled', CANCELED: 'Canceled',
    CANCEL_REQUESTED: 'Canceling', REJECTED: 'Rejected', UNKNOWN: 'Unknown', LOST: 'Not at Novig'
  };

  function parseTs(v) {
    if (!v) return null;
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  }

  function liveStatusText(o) {
    if (o.status === 'OPEN' && o.filled_qty > 0) return 'Partly filled';
    if (o.status === 'CANCELED' && o.filled_qty > 0) return 'Partly filled';
    return LIVE_STATUS[o.status] || o.status || '—';
  }

  function liveTone(o) {
    if (o.filled_qty > 0) return 'up';
    if (o.status === 'REJECTED' || o.status === 'UNKNOWN' || o.status === 'LOST') return 'warn';
    return '';
  }

  function liveOrders() {
    const live = state.live;
    if (!live || live.status !== 'live') return [];
    return (live.orders || []).filter(function (o) {
      if (o.mode === 'dry-run') return false;
      if (state.focus !== 'all' && o.league !== state.focus) return false;
      return true;
    });
  }

  function clock(d) {
    if (!d) return '<span class="dash">—</span>';
    return esc(etClock(d, etDay(d) !== etDay(new Date())));
  }

  function ago(ms) {
    if (ms == null) return '';
    if (ms < 60000) return 'just now';
    return formatLatency(ms) + ' ago';
  }

  function liveTiles(orders, statusDoc) {
    const now = Date.now();
    const lat = function (key) {
      return orders.map(function (o) { return o[key]; }).filter(function (n) { return n != null && n >= 0; }).sort(function (a, b) { return a - b; });
    };
    const placed = orders.filter(function (o) { return o.acked_at; }).map(function (o) { return o.latency_signal_to_placed_ms; }).filter(function (n) { return n != null && Number.isFinite(n) && n >= 0; }).sort(function (a, b) { return a - b; });
    const filled = lat('latency_signal_to_filled_ms');
    const confirmed = orders.filter(function (o) { return o.acked_at; });
    const withFill = confirmed.filter(function (o) { return o.filled_qty > 0; });
    const rejected = orders.filter(function (o) { return o.status === 'REJECTED'; }).length;
    const notOver = function (o) {
      const s = parseTs(o.starts_at);
      return !s || s.getTime() > now - 4 * 3600 * 1000;  // game not yet final
    };
    const resting = orders.reduce(function (s, o) { return s + (o.resting_usd || 0); }, 0);
    const worst = orders.filter(notOver).reduce(function (s, o) { return s + (o.worst_case_loss_usd || 0); }, 0);
    const todayKey = new Date().toDateString();
    const stakedToday = statusDoc && statusDoc.staked_today_usd != null && state.focus === 'all'
      ? statusDoc.staked_today_usd
      : orders.filter(function (o) {
        const c = parseTs(o.order_created_at);
        return c && c.toDateString() === todayKey && o.status !== 'REJECTED';
      }).reduce(function (s, o) { return s + (o.stake_usd || 0); }, 0);
    const pct = function (arr, p) { return arr.length ? formatSeconds(percentile(arr, p)) : '—'; };
    return [
      kpi('Time to Trade', esc(pct(placed, 0.5)), esc(placed.length ? 'Median of ' + placed.length + ' · goal 120 s · p90 ' + pct(placed, 0.9) : 'No confirmed orders yet · goal 120 s'), false, '', TTT_TIP),
      kpi('Signal to filled', esc(pct(filled, 0.5)), esc(filled.length ? 'Median of ' + filled.length + ' · p90 ' + pct(filled, 0.9) : 'No fills yet'), false, ''),
      kpi('Fill rate', confirmed.length ? esc((withFill.length / confirmed.length * 100).toFixed(0) + '%') : '—',
        esc(withFill.length + ' of ' + confirmed.length + ' placed' + (rejected ? ' · ' + rejected + ' rejected' : '')), false, ''),
      kpi('Open exposure', esc(formatMoney(resting)), 'Resting on the Novig book', false, ''),
      kpi('Staked today', esc(formatMoney(stakedToday)), 'Orders sent today', false, ''),
      kpi('Worst case', esc(formatMoney(worst)), 'Filled cost plus resting, games not final', false, worst > 0 ? 'dn' : '')
    ].join('');
  }

  function renderLive() {
    const card = $('live-card');
    if (!card) return;
    const live = state.live;
    if (!live || live.status !== 'live') {
      clearLiveDom();
      return;
    }
    card.hidden = false;
    renderReal();
    const statusDoc = live.statusDoc;
    const last = statusDoc ? parseTs(statusDoc.last_cycle_at) : null;
    const age = last ? Date.now() - last.getTime() : null;
    const fresh = age != null && age < LIVE_STALE_MS;
    const dot = '<span class="hb ' + (fresh ? 'ok' : 'stale') + '" aria-hidden="true"></span>';
    let beat = last ? 'Bot checked in ' + ago(age) : 'No heartbeat yet';
    if (statusDoc && statusDoc.mode) beat += ' · ' + statusDoc.mode;
    if (statusDoc && statusDoc.ok === false && statusDoc.last_error) beat += ' · last error: ' + statusDoc.last_error;
    $('live-beat').innerHTML = dot + '<span>' + esc(beat) + '</span>';
    $('live-beat').title = fresh ? 'Heartbeat under 10 minutes old' : 'No heartbeat in the last 10 minutes';

    const orders = liveOrders();
    $('live-tiles').innerHTML = liveTiles(orders, statusDoc);
    const rows = orders.slice().sort(function (a, b) {
      return String(b.sent_at || b.order_created_at || b.updated_at || '').localeCompare(String(a.sent_at || a.order_created_at || a.updated_at || ''));
    }).slice(0, 25);
    $('live-count').textContent = orders.length ? orders.length + ' orders' + (orders.length > 25 ? ' · latest 25' : '') : '';
    $('live-empty').hidden = rows.length > 0;
    $('live-table').hidden = !rows.length;
    $('live-body').innerHTML = rows.map(function (o) {
      const bet = { sport: o.league, pick: o.pick_team };
      const line = o.line == null ? '' : (o.line > 0 ? '+' : '') + o.line;
      const lat = o.acked_at ? o.latency_signal_to_placed_ms : null;
      const why = o.reject_reason ? ' title="' + esc(o.reject_reason) + '"' : '';
      return '<tr>' +
        '<td class="col-text">' + esc(o.league || '') + '</td>' +
        '<td class="col-text"><span class="pick-with">' + exposureLogo(bet) +
          '<span class="stack"><span class="tk">' + esc((o.pick_team || '') + (line ? ' ' + line : '')) + '</span><span class="nm">' + esc((o.away || '?') + ' @ ' + (o.home || '?')) + '</span></span></span></td>' +
        '<td class="col-text ' + liveTone(o) + '"' + why + '>' + esc(liveStatusText(o)) + (o.reject_reason ? '<span class="nm">' + esc(o.reject_reason) + '</span>' : '') + '</td>' +
        '<td class="num">' + clock(parseTs(o.signal_at)) + '</td>' +
        '<td class="num">' + clock(parseTs(o.sent_at)) + '</td>' +
        '<td class="num">' + clock(parseTs(o.acked_at)) + '</td>' +
        '<td class="num">' + clock(parseTs(o.first_fill_at)) + '</td>' +
        '<td class="num">' + esc(formatSeconds(lat)) + '</td>' +
        '<td class="num">' + esc(formatMoney(o.stake_usd)) + '</td>' +
        '</tr>';
    }).join('');
  }


  // ---- Real account (live Novig trades only) -----------------------------
  // Only the bot's trader_orders with mode == "live", matched to a Model Book
  // pick or not. Money comes only from the bot's own fields: stake =
  // filled_cost_usd, fees = fees_usd, profit = net_pnl_usd (after fees).
  // Nothing here uses STAKE_POLICY, the book bankroll, posted lines or samples.
  // The bot sends no account balance, so this shows cumulative profit only.
  const REAL_RESULTS = { WIN: 'Win', LOSS: 'Loss', PUSH: 'Push' };

  function num(v) {
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  // Classify one live order. filled_qty == 0 (unfilled, canceled) never counts.
  function realKind(o) {
    if (!(num(o.filled_qty) > 0)) return 'unfilled';
    if (o.result == null) return 'open';
    if (REAL_RESULTS[o.result] && num(o.net_pnl_usd) != null) return 'settled';
    return 'unknown';
  }

  function realOrders() {
    const live = state.live;
    if (!live || live.status !== 'live') return [];
    return (live.orders || []).filter(function (o) {
      if (!o || o.mode !== 'live') return false;
      if (state.focus !== 'all' && o.league !== state.focus) return false;
      return true;
    });
  }

  function placedTs(o) {
    const d = parseTs(o.acked_at) || parseTs(o.sent_at) || parseTs(o.order_created_at) || parseTs(o.updated_at);
    return d ? d.getTime() : 0;
  }

  function realTtt(o) {
    // No acked_at: no Time to Trade. Never estimated.
    if (!parseTs(o.acked_at)) return null;
    const ms = num(o.latency_signal_to_placed_ms);
    return ms != null && ms >= 0 ? ms : null;
  }

  function realSummary(orders) {
    const s = { settled: [], open: [], unknown: [], unfilled: [], wins: 0, losses: 0, pushes: 0, net: 0, cost: 0, fees: 0, openCost: 0, ttt: [], noAck: 0, cum: {}, points: [] };
    orders.forEach(function (o) {
      const k = realKind(o);
      s[k].push(o);
      if (k === 'settled') {
        if (o.result === 'WIN') s.wins += 1;
        else if (o.result === 'LOSS') s.losses += 1;
        else s.pushes += 1;
        s.net += num(o.net_pnl_usd);
        s.cost += num(o.filled_cost_usd) || 0;
        s.fees += num(o.fees_usd) || 0;
      }
      if (k === 'open') s.openCost += num(o.filled_cost_usd) || 0;
      const t = realTtt(o);
      if (t != null) s.ttt.push(t); else s.noAck += 1;
    });
    s.ttt.sort(function (a, b) { return a - b; });
    // Cumulative profit in settlement order (settled_at, then time placed).
    const settleTs = function (o) { const d = parseTs(o.settled_at); return d ? d.getTime() : placedTs(o); };
    let run = 0;
    s.settled.slice().sort(function (a, b) { return settleTs(a) - settleTs(b) || String(a.client_id).localeCompare(String(b.client_id)); })
      .forEach(function (o, i) {
        run += num(o.net_pnl_usd);
        s.cum[o.client_id] = run;
        s.points.push({ i: i + 1, y: run });
      });
    s.roi = s.cost > 0 ? s.net / s.cost * 100 : null;
    return s;
  }

  function realChart(points) {
    if (!points.length) return '';
    const W = 640;
    const H = 120;
    const pad = 8;
    const ys = [0].concat(points.map(function (p) { return p.y; }));
    let lo = Math.min.apply(null, ys);
    let hi = Math.max.apply(null, ys);
    if (hi - lo < 0.01) { lo -= 1; hi += 1; }
    const n = points.length;
    const sx = function (i) { return pad + (i / n) * (W - pad * 2); };
    const sy = function (v) { return pad + ((hi - v) / (hi - lo)) * (H - pad * 2); };
    let d = 'M' + sx(0).toFixed(1) + ' ' + sy(0).toFixed(1);
    points.forEach(function (p) { d += ' L' + sx(p.i).toFixed(1) + ' ' + sy(p.y).toFixed(1); });
    const zero = sy(0).toFixed(1);
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Cumulative profit after each settled trade">' +
      '<line x1="' + pad + '" x2="' + (W - pad) + '" y1="' + zero + '" y2="' + zero + '" class="real-zero"/>' +
      '<path d="' + d + '" class="real-line" vector-effect="non-scaling-stroke"/></svg>';
  }

  function realResultCell(o) {
    const k = realKind(o);
    if (k === 'unfilled') return '<td class="col-text"><span class="dash">' + esc(liveStatusText(o)) + '</span><span class="nm">Not counted</span></td>';
    if (k === 'open') return '<td class="col-text">Open</td>';
    if (k === 'unknown') {
      const why = REAL_RESULTS[o.result] ? 'No net P&L yet' : 'Result: ' + String(o.result);
      return '<td class="col-text warn" title="' + esc(why) + '">Unknown<span class="nm">' + esc(why) + '</span></td>';
    }
    const label = REAL_RESULTS[o.result];
    return '<td class="col-text ' + (o.result === 'WIN' ? 'up' : o.result === 'LOSS' ? 'dn' : '') + '">' + esc(label) + '</td>';
  }

  function renderReal() {
    const card = $('real-card');
    if (!card) return;
    const orders = realOrders();
    const s = realSummary(orders);
    card.hidden = false;
    const counted = orders.length - s.unfilled.length;
    $('real-count').textContent = orders.length
      ? counted + ' filled · ' + s.unfilled.length + ' not filled' + (state.focus !== 'all' ? ' · ' + state.focus + ' only' : '')
      : '';
    const med = percentile(s.ttt, 0.5);
    const within = s.ttt.filter(function (t) { return t <= TTT_GOAL_MS; }).length;
    const record = s.wins + '-' + s.losses + (s.pushes ? '-' + s.pushes : '');
    $('real-tiles').innerHTML = [
      kpi('Net profit', esc(s.settled.length ? formatMoney(s.net, true) : '—'), esc(s.settled.length + ' settled · ' + formatMoney(s.fees) + ' fees, after fees'), false, tone(s.net)),
      kpi('ROI', esc(s.roi == null ? '—' : formatPct(s.roi, 1)), esc('On ' + formatMoney(s.cost) + ' staked, settled'), false, tone(s.roi)),
      kpi('Record', esc(record), esc('W-L' + (s.pushes ? '-P' : '') + (s.unknown.length ? ' · ' + s.unknown.length + ' unknown' : '')), false, ''),
      kpi('Time to Trade', esc(med == null ? '—' : formatSeconds(med)),
        esc(s.ttt.length ? 'Median of ' + s.ttt.length + ' · goal 120 s · ' + within + ' within' : 'No confirmed times yet · goal 120 s') + (s.noAck ? esc(' · ' + s.noAck + ' no time') : ''),
        false, med == null ? '' : (med <= TTT_GOAL_MS ? 'up' : 'warn'), TTT_TIP),
      kpi('Open', esc(String(s.open.length)), esc(formatMoney(s.openCost) + ' filled, not graded'), false, ''),
      kpi('Not counted', esc(String(s.unfilled.length)), 'Canceled or unfilled (0 filled)', false, '')
    ].join('');
    $('real-chart').innerHTML = s.points.length
      ? '<div class="real-chart-h"><span class="cap">Cumulative profit · ' + s.points.length + ' settled trades</span><span class="' + tone(s.net) + '">' + esc(formatMoney(s.net, true)) + '</span></div>' + realChart(s.points)
      : '';
    const rows = orders.slice().sort(function (a, b) { return placedTs(b) - placedTs(a) || String(b.client_id).localeCompare(String(a.client_id)); });
    $('real-empty').hidden = rows.length > 0;
    $('real-table').hidden = !rows.length;
    $('real-body').innerHTML = rows.map(function (o) {
      const k = realKind(o);
      const filled = k !== 'unfilled';
      const line = o.line == null ? '' : (o.line > 0 ? '+' : '') + o.line;
      const prob = num(o.avg_fill_price);
      const am = filled && prob != null && window.OrbBook ? OrbBook.probToAmerican(prob) : null;
      const ttt = realTtt(o);
      const net = k === 'settled' ? num(o.net_pnl_usd) : null;
      const cum = k === 'settled' ? s.cum[o.client_id] : null;
      const dash = '<span class="dash">—</span>';
      return '<tr class="' + (filled ? '' : 'real-muted') + '">' +
        '<td class="col-text">' + clock(parseTs(o.acked_at)) + '</td>' +
        '<td class="col-text">' + esc(o.league || '') + '</td>' +
        '<td class="col-text"><span class="pick-with">' + exposureLogo({ sport: o.league, pick: o.pick_team }) +
          '<span class="stack"><span class="tk">' + esc((o.pick_team || '?') + (line ? ' ' + line : '')) + '</span><span class="nm">' + esc((o.away || '?') + ' @ ' + (o.home || '?')) + '</span></span></span></td>' +
        '<td class="num"' + (am != null ? ' title="Fill probability ' + esc((prob * 100).toFixed(1)) + '%"' : '') + '>' + (am != null ? esc(formatAmerican(am)) : dash) + '</td>' +
        '<td class="num">' + (filled ? esc(formatMoney(num(o.filled_cost_usd))) : dash) + '</td>' +
        '<td class="num">' + (filled ? esc(formatMoney(num(o.fees_usd) || 0)) : dash) + '</td>' +
        '<td class="num' + (ttt != null && ttt > TTT_GOAL_MS ? ' warn' : '') + '">' + (ttt != null ? esc(formatSeconds(ttt)) : dash) + '</td>' +
        realResultCell(o) +
        '<td class="num ' + tone(net) + '">' + (net != null ? esc(formatMoney(net, true)) : dash) + '</td>' +
        '<td class="num ' + tone(cum) + '">' + (cum != null ? esc(formatMoney(cum, true)) : dash) + '</td>' +
        '</tr>';
    }).join('');
    const notes = ['Live Novig trades only. Profit is net_pnl_usd after fees; ROI is profit over filled cost of settled trades. Times are Eastern (ET).'];
    if (s.unknown.length) notes.push(s.unknown.length + ' filled order' + (s.unknown.length === 1 ? ' has' : 's have') + ' an unrecognized result and ' + (s.unknown.length === 1 ? 'is' : 'are') + ' left out of profit and record.');
    if (s.noAck) notes.push(s.noAck + ' order' + (s.noAck === 1 ? ' has' : 's have') + ' no confirmation time (placed before timing was recorded), so no Time to Trade.');
    $('real-note').textContent = notes.join(' ');
  }

  // Sign-out, lost access or a feed error: wipe every live value from the page.
  function clearLiveDom() {
    ['live-tiles', 'live-body', 'live-beat', 'real-tiles', 'real-body', 'real-chart'].forEach(function (id) { const el = $(id); if (el) el.innerHTML = ''; });
    ['live-count', 'real-count', 'real-note'].forEach(function (id) { const el = $(id); if (el) el.textContent = ''; });
    ['live-card', 'real-card'].forEach(function (id) { const el = $(id); if (el) el.hidden = true; });
  }

  function renderLiveControl() {
    const btn = $('live-btn');
    if (!btn) return;
    const live = state.live;
    const label = btn.querySelector('span:last-child');
    const dot = btn.querySelector('.hb');
    btn.disabled = false;
    let text = 'Sign in to see live trades';
    let dotClass = 'off';
    if (!window.OrbLive && !live) {
      text = 'Live trades unavailable';
      btn.disabled = true;
    } else if (!live || live.status === 'loading') {
      text = live && live.user ? 'Checking access…' : 'Sign in to see live trades';
    } else if (live.status === 'live') {
      text = 'Live · Sign out';
      dotClass = 'ok';
    } else if (live.status === 'not-staff') {
      text = 'No live access · Sign out';
    } else if (live.status === 'error') {
      text = 'Live feed error · Sign out';
      dotClass = 'stale';
    }
    label.textContent = text;
    dot.className = 'hb ' + dotClass;
    btn.dataset.action = live && live.user ? 'out' : 'in';
    btn.title = live && live.user ? 'Signed in as ' + (live.user.email || live.user.name || 'user') : 'Staff only. Google sign-in.';
  }

  function onLive(detail) {
    // Keep live data only while the feed is live; drop it from memory otherwise.
    state.live = detail && detail.status === 'live' ? detail : (detail ? { status: detail.status, user: detail.user, error: detail.error, orders: [], statusDoc: null, events: [] } : null);
    if (!state.live || state.live.status !== 'live') {
      clearLiveDom();
      if (state.openId && state.book) state.openId = null;
    }
    if (state.book && window.OrbBook && OrbBook.applyLive) {
      OrbBook.applyLive(state.book, detail && detail.status === 'live' ? detail.orders : []);
      if (!$('app').hidden) render();
    }
    renderLiveControl();
  }

  function applyTheme(dark) {
    document.body.classList.toggle('dark', dark);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    try { localStorage.setItem('orb-theme', dark ? 'dark' : 'light'); } catch (e) {}
    const btn = $('book-theme-toggle');
    if (btn) {
      btn.textContent = dark ? 'Light' : 'Dark';
      btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    }
    if (state.points) drawChart($('chart'), state.points, state.color);
  }

  function formatLongDate(d) {
    return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  }

  async function refreshBook() {
    const btn = $('refresh-btn');
    if (btn) btn.classList.add('spinning');
    try {
      state.book = await OrbBook.loadBook();
      const n = state.book.settled.length;
      const open = state.book.pending.length;
      const policy = state.book.policy;
      if ($('hero-picks')) $('hero-picks').textContent = n.toLocaleString('en-US') + ' graded · ' + open + ' open';
      if ($('hero-stake')) $('hero-stake').textContent = (policy.stakePct * 100).toFixed(1) + '% of bankroll';
      if ($('hero-start')) $('hero-start').textContent = '$' + Number(policy.startingBankroll).toLocaleString('en-US');
      const src = $('hero-source');
      if (src) {
        if (state.book.source === 'live' && state.book.latestPickDate) {
          const updated = state.book.latestPickDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
          src.textContent = 'orbanalytics.limited · synced ' + updated;
        } else if (state.book.source === 'live') {
          src.textContent = 'orbanalytics.limited';
        } else if (state.book.source === 'dev') {
          src.textContent = 'dev copy';
        } else {
          src.textContent = 'local copy';
        }
      }
      if (state.live && state.live.status === 'live' && OrbBook.applyLive) OrbBook.applyLive(state.book, state.live.orders);
      $('loading').hidden = true;
      $('app').hidden = false;
      render();
    } catch (err) {
      $('loading').hidden = true;
      if ($('hero-source')) $('hero-source').textContent = 'The book did not load.';
      const el = $('load-error');
      el.hidden = false;
      el.textContent = err && err.message ? err.message : String(err);
    } finally {
      if (btn) btn.classList.remove('spinning');
    }
  }

  function toggleRow(id) {
    state.openId = state.openId === id ? null : id;
    render();
  }

  function bind() {
    $('presets').addEventListener('click', function (event) {
      const btn = event.target.closest('[data-preset]');
      if (!btn) return;
      state.preset = btn.dataset.preset;
      state.openId = null;
      render();
    });
    $('focus').addEventListener('click', function (event) {
      const btn = event.target.closest('[data-focus]');
      if (!btn) return;
      state.focus = btn.dataset.focus;
      state.openId = null;
      render();
    });
    $('models').addEventListener('click', function (event) {
      const card = event.target.closest('[data-focus]');
      if (!card) return;
      state.focus = state.focus === card.dataset.focus ? 'all' : card.dataset.focus;
      state.openId = null;
      render();
    });
    $('ma-toggle').addEventListener('click', function () {
      state.ma = !state.ma;
      render();
    });
    $('clear-filters').addEventListener('click', function () {
      state.focus = 'all';
      state.type = 'all';
      state.result = 'all';
      state.menu = null;
      state.openId = null;
      render();
    });
    $('log-head').addEventListener('click', function (event) {
      const caret = event.target.closest('[data-filter-menu]');
      if (caret) {
        event.stopPropagation();
        const which = caret.dataset.filterMenu;
        state.menu = state.menu === which ? null : which;
        render();
        if (state.menu) {
          const current = document.querySelector('#menu-' + state.menu + ' [aria-selected="true"]');
          if (current) current.focus();
        }
        return;
      }
      const option = event.target.closest('[data-filter]');
      if (option) {
        event.stopPropagation();
        state[option.dataset.filter] = option.dataset.value;
        state.menu = null;
        state.openId = null;
        render();
        return;
      }
      const btn = event.target.closest('[data-sort]');
      if (!btn) return;
      state.menu = null;
      const key = btn.dataset.sort;
      if (state.sortKey === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      else {
        state.sortKey = key;
        state.sortDir = (key === 'sport' || key === 'pick' || key === 'result' || key === 'type') ? 'asc' : 'desc';
      }
      render();
    });
    $('log-head').addEventListener('keydown', function (event) {
      const menu = event.target.closest('.filter-menu');
      if (!menu) {
        if (event.key === 'Escape' && state.menu) closeMenu(state.menu);
        return;
      }
      const opts = Array.prototype.slice.call(menu.querySelectorAll('[role="option"]'));
      const i = opts.indexOf(document.activeElement);
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        opts[Math.min(opts.length - 1, i + 1)].focus();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        opts[Math.max(0, i < 0 ? 0 : i - 1)].focus();
      } else if (event.key === 'Home') {
        event.preventDefault();
        opts[0].focus();
      } else if (event.key === 'End') {
        event.preventDefault();
        opts[opts.length - 1].focus();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu(menu.id.replace('menu-', ''));
      }
    });
    document.addEventListener('click', function (event) {
      if (!state.menu) return;
      if (event.target.closest('.filter-menu') || event.target.closest('[data-filter-menu]')) return;
      state.menu = null;
      render();
    });
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape' || !state.menu) return;
      if (event.target.closest && event.target.closest('.filter-menu')) return;
      closeMenu(state.menu);
    });
    $('log-body').addEventListener('click', function (event) {
      const row = event.target.closest('tr.bet');
      if (!row) return;
      toggleRow(row.dataset.id);
    });
    $('log-body').addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const row = event.target.closest('tr.bet');
      if (!row) return;
      event.preventDefault();
      toggleRow(row.dataset.id);
    });
    $('refresh-btn').addEventListener('click', function () { refreshBook(); });
    const liveBtn = $('live-btn');
    if (liveBtn) {
      liveBtn.addEventListener('click', function () {
        if (!window.OrbLive) return;
        if (liveBtn.dataset.action === 'out') window.OrbLive.signOut();
        else window.OrbLive.signIn();
      });
    }
    window.addEventListener('orb-live', function (event) { onLive(event.detail); });
    // heartbeat age changes with time even when no new data arrives
    setInterval(function () { if (state.live && state.live.status === 'live' && !$('app').hidden) renderLive(); }, 30000);
    $('book-theme-toggle').addEventListener('click', function () {
      applyTheme(!document.body.classList.contains('dark'));
      if (window.syncThemeButtons) syncThemeButtons();
    });
    if (window.toggleTheme && !window.__bookThemeWrapped) {
      const navToggle = window.toggleTheme;
      window.toggleTheme = function () {
        navToggle();
        const dark = document.body.classList.contains('dark');
        document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
        const bookBtn = $('book-theme-toggle');
        if (bookBtn) {
          bookBtn.textContent = dark ? 'Light' : 'Dark';
          bookBtn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
        }
        if (state.points) drawChart($('chart'), state.points, state.color);
      };
      window.__bookThemeWrapped = true;
    }
    if (window.ResizeObserver) {
      new ResizeObserver(function () {
        const host = $('chart');
        if (!host || !state.points) return;
        if (Math.abs(host.clientWidth - state.chartW) < 2 && Math.abs((host.clientHeight || 0) - (state.chartH || 0)) < 2) return;
        drawChart(host, state.points, state.color);
      }).observe($('chart'));
    }
  }

  function start() {
    applyTheme(document.body.classList.contains('dark'));
    if (window.syncThemeButtons) syncThemeButtons();
    $('book-date').textContent = formatLongDate(new Date());
    bind();
    if (window.OrbLive) onLive(window.OrbLive.state);
    renderLiveControl();
    refreshBook();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
