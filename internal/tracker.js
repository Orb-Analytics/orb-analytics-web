/* Bankroll Portfolio: the real Novig account.
   Signed-in Limited Partners / staff only; data comes live from the trading
   bot's records (firebase-internal.js -> tracker-data.js). The chart is
   cumulative profit after fees, starting at $0. Until the allowlist check
   passes, the dashboard stays hidden and the Limited Partner gate is shown.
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

  const COLS = [
    { key: 'placedAt', label: 'Date', align: 'left' },
    { key: 'sport', label: 'Sport', align: 'left', filter: 'focus' },
    { key: 'pick', label: 'Pick', align: 'left' },
    { key: 'line', label: 'Line' },
    { key: 'odds', label: 'Fill' },
    { key: 'stakeDollars', label: 'Stake' },
    { key: 'result', label: 'Result', align: 'left', filter: 'result' },
    { key: 'pnlDollars', label: 'P&L' },
    { key: 'latencyMs', label: 'Time to trade' }
  ];

  const MODELS = [
    { id: 'NFL', color: '#9A29E9' },
    { id: 'NBA', color: '#D97706' }
  ];

  const state = {
    book: null,
    preset: 'all',
    focus: 'all',
    ma: false,
    result: 'all',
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

  function formatMoney(n, signed) {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    const v = Number(n);
    const body = Math.abs(v).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
    if (v < 0) return '-' + body;
    if (signed && v > 0) return '+' + body;
    return body;
  }

  function formatAxisMoney(n) {
    const v = Math.abs(n) < 10 ? Math.round(n * 100) / 100 : Math.round(n);
    const sign = v < 0 ? '-' : '';
    const abs = Math.abs(v);
    if (abs >= 1000) return sign + '$' + Math.round(abs / 1000) + 'k';
    return sign + '$' + (abs % 1 ? abs.toFixed(2) : abs.toLocaleString('en-US'));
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

  function lineText(bet) {
    return bet.line == null ? null : formatSpread(bet.line);
  }

  function sum(rows, key) {
    return rows.reduce(function (s, b) { return s + (b[key] || 0); }, 0);
  }

  function modelSummary(picks) {
    const count = function (result) { return picks.filter(function (b) { return b.result === result; }).length; };
    const wins = count('Win');
    const losses = count('Loss');
    const staked = sum(picks, 'stakeDollars');
    const net = sum(picks, 'pnlDollars');
    return {
      wins: wins,
      losses: losses,
      pushes: count('Push'),
      winRate: wins + losses ? (wins / (wins + losses)) * 100 : null,
      staked: staked,
      fees: sum(picks, 'feeDollars'),
      net: net,
      units: sum(picks, 'units'),
      roi: staked ? (net / staked) * 100 : null
    };
  }

  function equityBefore(sorted, start) {
    let eq = 0;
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

  // Largest drop in profit from a high point. The book starts at $0.
  function maxDrawdown(values) {
    let peak = 0;
    let dollars = 0;
    values.forEach(function (y) {
      if (y > peak) peak = y;
      if (peak - y > dollars) dollars = peak - y;
    });
    return dollars;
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
    return prior;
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
    note += ' Profit after fees on settled Novig bets, by game date, starting at $0.';

    return {
      range: range,
      windowSettled: built.inWindow,
      windowBets: windowBets,
      daily: daily,
      points: plotted,
      note: note,
      periodChange: periodChange,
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
    const yPad = Math.max((hi - lo) * 0.08, 1);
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

    host.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Cumulative profit over the selected range">' + g + '</svg>';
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

  function kpi(label, value, sub, valueClass) {
    return '<article class="kpi"><div class="n"><span>' + esc(label) + '</span></div><div class="v ' + (valueClass || '') + '">' + value + '</div><div class="s">' + sub + '</div></article>';
  }

  function renderKpis(view) {
    const s = view.summary;
    const label = PRESETS[state.preset];
    const open = view.windowBets.filter(function (b) { return b.result === 'Pending'; });
    const timed = view.windowBets.filter(function (b) { return b.latencyMs != null; })
      .map(function (b) { return b.latencyMs; }).sort(function (a, b) { return a - b; });
    const wr = s.winRate == null ? 'No graded bets' : s.winRate.toFixed(1) + '% win rate';
    $('kpis').innerHTML = [
      kpi('Profit · ' + label, esc(formatMoney(s.net, true)), 'After ' + esc(formatMoney(s.fees)) + ' in fees', tone(s.net)),
      kpi('ROI', s.roi == null ? '—' : esc(formatPct(s.roi, 2)), 'Profit ÷ amount staked', tone(s.roi)),
      kpi('Record', esc(s.wins + '-' + s.losses + '-' + s.pushes), esc(wr), ''),
      kpi('Staked', esc(formatMoney(s.staked)), 'On settled bets', ''),
      kpi('Open', String(open.length), esc(formatMoney(sum(open, 'stakeDollars') + sum(open, 'feeDollars'))) + ' at risk', ''),
      kpi('Time to trade', timed.length ? esc(formatLatency(percentile(timed, 0.5))) : '—',
        timed.length ? esc('Median of ' + timed.length + '. 90th is ' + formatLatency(percentile(timed, 0.9)) + '.') : 'No timed orders in this window.', ''),
      kpi('Max drawdown', esc(formatMoney(view.drawdown)), 'From a profit high', view.drawdown > 0 ? 'dn' : '')
    ].join('');
  }

  function renderRange(view) {
    document.querySelectorAll('#presets .main-tab').forEach(function (btn) {
      const on = btn.dataset.preset === state.preset;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $('range-chg').innerHTML = '<span class="' + tone(view.periodChange) + '">' + esc(formatMoney(view.periodChange, true)) + '</span>';
    $('chart-name').textContent = 'Cumulative profit';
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
      const perf = formatMoney(summary.net, true);
      const units = (summary.units > 0 ? '+' : '') + Number(summary.units).toFixed(2) + 'u';
      const wr = summary.winRate == null ? '—' : summary.winRate.toFixed(1) + '%';
      return '<button type="button" class="model' + (state.focus === model.id ? ' on' : '') + '" data-focus="' + model.id + '">' +
        '<div class="mh"><span class="mh-name">' + leagueHTML(model.id) + '<b>' + model.id + '</b></span><span class="' + tone(summary.net) + '">' + esc(perf) + '</span></div>' +
        '<div class="spark">' + sparkline(plotted, model.color) + '</div>' +
        '<div class="mstats">' +
        '<div><div class="k">Units</div><div class="v ' + tone(summary.units) + '">' + esc(units) + '</div></div>' +
        '<div><div class="k">Record</div><div class="v">' + summary.wins + '-' + summary.losses + '-' + summary.pushes + '</div></div>' +
        '<div><div class="k">Win rate</div><div class="v">' + esc(wr) + '</div></div>' +
        '<div><div class="k">Drawdown</div><div class="v dn">' + esc(formatMoney(dd)) + '</div></div>' +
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
      { id: 'NBA', label: 'NBA' }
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
    return state.focus !== 'all' || state.result !== 'all';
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
    if (state.result !== 'all' && bet.result !== state.result) return false;
    return true;
  }

  function sortValue(bet, key) {
    if (key === 'placedAt') return bet.gameDate.getTime();
    if (key === 'odds') return bet.fillAmerican;
    const v = bet[key];
    return v == null ? null : v;
  }

  function headerCell(col) {
    const on = state.sortKey === col.key;
    const arrow = on ? (state.sortDir === 'asc' ? '▲' : '▼') : '';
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
    return '<th scope="col" class="' + (text ? 'col-text' : '') + (on ? ' on' : '') + (filtered ? ' filtered' : '') + '">' +
      '<div class="th-in' + (text ? '' : ' right') + '">' +
      '<button type="button" class="sort-btn" data-sort="' + col.key + '">' + esc(col.label) + '<span>' + arrow + '</span></button>' +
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

    const dash = '<span class="dash">—</span>';
    const html = [];
    sorted.forEach(function (bet) {
      const open = state.openId === bet.id;
      const line = lineText(bet);
      html.push(
        '<tr class="bet' + (open ? ' open' : '') + '" data-id="' + esc(bet.id) + '" tabindex="0" aria-expanded="' + (open ? 'true' : 'false') + '">' +
        '<td class="col-text">' + esc(formatDate(bet.gameDate)) + '</td>' +
        '<td class="col-text">' + esc(bet.sport) + '</td>' +
        '<td class="col-text"><span class="pick-with">' + exposureLogo(bet) +
          '<span class="stack"><span class="tk">' + esc(bet.pick) + '</span><span class="nm">' + esc(bet.matchup) + '</span></span></span></td>' +
        '<td class="num">' + (line ? esc(line) : dash) + '</td>' +
        '<td class="num">' + esc(formatAmerican(bet.fillAmerican)) + '</td>' +
        '<td class="num">' + esc(formatMoney(bet.stakeDollars)) + '</td>' +
        '<td class="col-text ' + (bet.result === 'Win' ? 'up' : bet.result === 'Loss' ? 'dn' : '') + '">' + esc(bet.result) + '</td>' +
        '<td class="num ' + tone(bet.pnlDollars) + '">' + (bet.pnlDollars == null ? dash : esc(formatMoney(bet.pnlDollars, true))) + '</td>' +
        '<td class="num">' + esc(formatLatency(bet.latencyMs)) + '</td>' +
        '</tr>'
      );
      if (open) html.push(detailRow(bet));
    });
    $('log-body').innerHTML = html.join('');
  }

  function detailRow(bet) {
    const o = bet.order;
    const fields = [
      ['Fill price', bet.fillProb == null ? '—' : (bet.fillProb * 100).toFixed(1) + '¢ · ' + formatAmerican(bet.fillAmerican)],
      ['Model saw', formatAmerican(o.ref_odds)],
      ['Status', liveStatusText(o) + ' · ' + (o.filled_qty || 0) + '/' + (o.qty || 0) + ' filled'],
      ['Stake', formatMoney(bet.stakeDollars)],
      ['Fee', formatMoney(bet.feeDollars)],
      ['Payout', formatMoney(bet.payoutDollars)],
      ['Profit after fees', formatMoney(bet.pnlDollars, true)],
      ['Total profit after', formatMoney(bet.runningEquity, true)],
      ['Model finished', formatDateTime(bet.signalAt)],
      ['Placed', formatDateTime(bet.placedAt)],
      ['Filled', formatDateTime(parseTs(o.first_fill_at))]
    ];
    const cells = fields.map(function (f) {
      return '<div><div class="k">' + esc(f[0]) + '</div><div class="v">' + esc(f[1]) + '</div></div>';
    }).join('');
    return '<tr class="detail-row"><td colspan="' + COLS.length + '"><div class="detail"><div class="detail-grid">' + cells +
      '<div class="id">Order ' + esc(bet.id) + '</div></div></div></td></tr>';
  }

  function liveActive() {
    return !!(state.live && state.live.status === 'live');
  }

  function renderOpen() {
    const rows = state.book.pending.filter(function (b) {
      return state.focus === 'all' || b.sport === state.focus;
    }).sort(function (a, b) { return a.gameDate - b.gameDate || (a.id < b.id ? -1 : 1); });
    const card = $('open-card');
    const live = liveActive();
    if (!rows.length && !live) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    $('open-count').textContent = rows.length
      ? rows.length + ' open · ' + formatMoney(sum(rows, 'stakeDollars') + sum(rows, 'feeDollars')) + ' at risk'
      : '0 open';
    const empty = $('open-empty');
    if (!rows.length) {
      $('open-list').innerHTML = '';
      $('open-list').hidden = true;
      if (empty) empty.hidden = false;
      return;
    }
    $('open-list').hidden = false;
    if (empty) empty.hidden = true;
    $('open-list').innerHTML = rows.map(function (bet) {
      return '<article class="open-bet">' +
        '<div class="ob-logos">' + exposureLogo(bet) + '</div>' +
        '<div class="ob-main"><div class="ob-pick">' + esc(bet.pick) + '</div>' +
        '<div class="cap">' + (lineText(bet) ? esc(lineText(bet)) + ' · ' : '') + esc(bet.matchup) + ' · ' + esc(formatDate(bet.gameDate)) + ' · ' + esc(formatLatency(bet.latencyMs)) + '</div></div>' +
        '<div class="ob-px"><div class="ob-price">' + esc(formatAmerican(bet.fillAmerican)) + '</div>' +
        '<div class="cap">' + esc(formatMoney(bet.stakeDollars)) + '</div></div>' +
        '</article>';
    }).join('');
  }

  function render() {
    if (!state.book) return;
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
    const today = new Date();
    const sameDay = d.toDateString() === today.toDateString();
    return esc(sameDay ? formatTime(d) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ' + formatTime(d));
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
    const placed = lat('latency_signal_to_placed_ms');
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
    const pct = function (arr, p) { return arr.length ? formatLatency(percentile(arr, p)) : '—'; };
    return [
      kpi('Time to trade', esc(pct(placed, 0.5)), esc(placed.length ? 'Median of ' + placed.length + ' · p90 ' + pct(placed, 0.9) : 'No confirmed orders yet'), ''),
      kpi('Signal to filled', esc(pct(filled, 0.5)), esc(filled.length ? 'Median of ' + filled.length + ' · p90 ' + pct(filled, 0.9) : 'No fills yet'), ''),
      kpi('Fill rate', confirmed.length ? esc((withFill.length / confirmed.length * 100).toFixed(0) + '%') : '—',
        esc(withFill.length + ' of ' + confirmed.length + ' placed' + (rejected ? ' · ' + rejected + ' rejected' : '')), ''),
      kpi('Open exposure', esc(formatMoney(resting)), 'Resting on the Novig book', ''),
      kpi('Staked today', esc(formatMoney(stakedToday)), 'Orders sent today', ''),
      kpi('Worst case', esc(formatMoney(worst)), 'Filled cost plus resting, games not final', worst > 0 ? 'dn' : '')
    ].join('');
  }

  function renderLive() {
    const card = $('live-card');
    if (!card) return;
    const live = state.live;
    if (!live || live.status !== 'live') {
      card.hidden = true;
      if ($('live-tiles')) $('live-tiles').hidden = true;
      if ($('live-beat')) $('live-beat').hidden = true;
      if (state.book) renderOpen();
      return;
    }
    card.hidden = false;
    if ($('open-card')) $('open-card').hidden = false;
    if ($('live-tiles')) $('live-tiles').hidden = false;
    if ($('live-beat')) $('live-beat').hidden = false;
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
      const lat = o.latency_signal_to_placed_ms != null ? o.latency_signal_to_placed_ms : o.latency_signal_to_sent_ms;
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
        '<td class="num">' + esc(formatLatency(lat)) + '</td>' +
        '<td class="num">' + esc(formatMoney(o.stake_usd)) + '</td>' +
        '</tr>';
    }).join('');
  }

  function renderLiveControl() {
    const btn = $('live-btn');
    if (!btn) return;
    const live = state.live;
    const label = btn.querySelector('span:last-child');
    const dot = btn.querySelector('.hb');
    btn.disabled = false;
    let text = 'Sign in';
    let dotClass = 'off';
    if (!window.OrbLive && !live) {
      text = 'Live trades unavailable';
      btn.disabled = true;
    } else if (!live || live.status === 'loading') {
      text = live && live.user ? 'Checking access…' : 'Sign in';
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

  const GATE_COPY = {
    loading: {
      eyebrow: 'Limited Partner Access',
      title: 'Bankroll Portfolio',
      copy: 'This portal is restricted to authorized Orb Analytics partners and team members. Sign in with an approved Google account to continue.',
      status: 'Checking Limited Partner access…'
    },
    'signed-out': {
      eyebrow: 'Limited Partner Access',
      title: 'Bankroll Portfolio',
      copy: 'This portal is restricted to authorized Orb Analytics partners and team members. Sign in with an approved Google account to continue.'
    },
    'not-staff': {
      eyebrow: 'Access denied',
      title: 'Limited Partner Access',
      copy: 'This Google account does not have Limited Partner access.'
    },
    error: {
      eyebrow: 'Limited Partner Access',
      title: 'Bankroll Portfolio',
      copy: 'Access could not be verified. Try again, or sign out and use another Google account.'
    }
  };

  function setPortfolioVisible(ok) {
    const portfolio = $('portfolio');
    const gate = $('lp-gate');
    document.body.classList.toggle('lp-unlocked', !!ok);
    if (portfolio) portfolio.hidden = !ok;
    if (gate) gate.hidden = !!ok;
  }

  function renderGate(detail) {
    const status = (detail && detail.status) || 'loading';
    const signedIn = !!(detail && detail.user);
    const copy = GATE_COPY[status] || GATE_COPY.loading;
    const card = document.querySelector('.lp-card');
    const emailEl = $('lp-email');
    const statusEl = $('lp-status');
    const statusText = $('lp-status-text');
    const signInBtn = $('lp-signin');
    const signOutBtn = $('lp-signout');

    if (card) card.classList.toggle('is-denied', status === 'not-staff');
    $('lp-eyebrow').textContent = copy.eyebrow;
    $('lp-title').textContent = copy.title;
    $('lp-copy').textContent = copy.copy;

    if (emailEl) {
      if (status === 'not-staff' && signedIn) {
        emailEl.hidden = false;
        emailEl.textContent = 'Signed in as ' + (detail.user.email || detail.user.name || 'this Google account');
      } else {
        emailEl.hidden = true;
        emailEl.textContent = '';
      }
    }

    const checking = status === 'loading' || (!window.OrbLive && status !== 'signed-out' && status !== 'not-staff' && status !== 'error');
    if (statusEl) statusEl.hidden = !checking;
    if (statusText) statusText.textContent = copy.status || 'Checking Limited Partner access…';
    if (signInBtn) {
      signInBtn.hidden = checking || signedIn;
      signInBtn.disabled = !window.OrbLive;
    }
    if (signOutBtn) signOutBtn.hidden = checking || !signedIn;
  }

  function clearPortfolio() {
    state.book = null;
    state.points = null;
    state.openId = null;
    state.live = state.live ? Object.assign({}, state.live, { orders: [], statusDoc: null, events: [] }) : state.live;
    ['models', 'chart', 'kpis', 'range-chg', 'live-tiles', 'live-body', 'open-list', 'open-count', 'log-body', 'log-count', 'live-count', 'live-beat']
      .forEach(function (id) { if ($(id)) $(id).innerHTML = ''; });
    ['hero-picks', 'hero-since', 'hero-updated'].forEach(function (id) { if ($(id)) $(id).textContent = '—'; });
    if ($('app')) $('app').hidden = true;
    if ($('loading')) $('loading').hidden = true;
    if ($('live-card')) $('live-card').hidden = true;
    if ($('open-card')) $('open-card').hidden = true;
    if ($('open-empty')) $('open-empty').hidden = true;
  }

  // Draw the account for approved partners; otherwise hide the dashboard and show the gate.
  function onLive(detail) {
    state.live = detail;
    renderLiveControl();
    if (window.updateAuthUI) {
      const user = window.currentUser || (detail && detail.user) || null;
      window.updateAuthUI(user);
    }
    const ok = !!detail && detail.status === 'live';
    if (!ok) {
      clearPortfolio();
      setPortfolioVisible(false);
      renderGate(detail || { status: 'loading' });
      return;
    }
    setPortfolioVisible(true);
    if ($('loading')) $('loading').hidden = true;
    if ($('app')) $('app').hidden = false;
    state.book = OrbBook.fromOrders(detail.orders);
    const first = state.book.bets[0];
    $('hero-picks').textContent = state.book.settled.length + ' graded · ' + state.book.pending.length + ' open';
    $('hero-since').textContent = first ? formatDate(first.gameDate) : '—';
    const beat = detail.statusDoc && parseTs(detail.statusDoc.last_cycle_at);
    $('hero-updated').textContent = beat ? formatDateTime(beat) : '—';
    render();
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
        state.sortDir = (key === 'sport' || key === 'pick' || key === 'result') ? 'asc' : 'desc';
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
    const liveBtn = $('live-btn');
    if (liveBtn) {
      liveBtn.addEventListener('click', function () {
        if (!window.OrbLive) return;
        if (liveBtn.dataset.action === 'out') window.OrbLive.signOut();
        else window.OrbLive.signIn();
      });
    }
    const lpSignIn = $('lp-signin');
    if (lpSignIn) {
      lpSignIn.addEventListener('click', function () {
        if (!window.OrbLive) return;
        lpSignIn.disabled = true;
        Promise.resolve(window.OrbLive.signIn()).finally(function () {
          if ($('lp-signin')) $('lp-signin').disabled = false;
        });
      });
    }
    const lpSignOut = $('lp-signout');
    if (lpSignOut) {
      lpSignOut.addEventListener('click', function () {
        if (!window.OrbLive) return;
        window.OrbLive.signOut();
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
    if ($('book-date')) $('book-date').textContent = formatLongDate(new Date());
    bind();
    setPortfolioVisible(false);
    onLive(window.OrbLive ? window.OrbLive.state : { status: 'loading' });
    // If the Firebase module never arrives, leave the checking state and offer sign-in.
    setTimeout(function () {
      if (window.OrbLive) return;
      onLive({ status: 'error', user: null, orders: [], error: 'unavailable' });
    }, 8000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
