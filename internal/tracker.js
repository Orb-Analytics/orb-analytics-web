/* v1 model book.
   Chart treatment is the Benites Capital performance chart: an SVG line,
   range pills in the card header, labels on the right, a hairline grid,
   and a hover readout. Gains are Orb purple. Losses are graphite.
   Stakes are 1.5% of the book and P&L uses the posted American line.
   Novig fills, closing numbers, and clocks stay sample. Later work is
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

  const COLS = [
    { key: 'placedAt', label: 'Date', align: 'left' },
    { key: 'sport', label: 'Sport', align: 'left' },
    { key: 'pick', label: 'Pick', align: 'left' },
    { key: 'odds', label: 'Odds' },
    { key: 'stakePct', label: 'Stake' },
    { key: 'result', label: 'Result' },
    { key: 'pnlDollars', label: 'P&L' },
    { key: 'latencyMs', label: 'Signal to bet', sample: true }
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
    sortKey: 'placedAt',
    sortDir: 'desc',
    openId: null,
    points: null,
    color: '#9A29E9',
    chartW: 0,
    windowBets: []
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
    const cls = size >= 32 ? 'logo-lg' : 'logo-sm';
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
  function exposureLogo(bet, size) {
    const known = window.OrbTeams && OrbTeams.espn(bet.sport, bet.pick);
    if (known) return logoHTML(bet.sport, bet.pick, size);
    return leagueHTML(bet.sport, size >= 32 ? 'logo-lg' : 'logo-sm');
  }

  function pickLabel(bet) {
    if (bet.modelSpread != null) return bet.pick + ' ' + formatSpread(bet.modelSpread);
    return bet.pick + ' ML';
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

  function kpi(label, value, sub, sample, valueClass) {
    return '<article class="kpi"><div class="n"><span>' + esc(label) + '</span>' +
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
      kpi('Stake', (state.book.policy.stakePct * 100).toFixed(1) + '%', 'Of the bankroll when the pick is placed', false, '')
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

  function renderDetail(view) {
    const timed = view.windowBets.map(function (b) { return b.latencyMs; }).filter(function (n) { return n != null; }).sort(function (a, b) { return a - b; });
    const med = percentile(timed, 0.5);
    const p90 = percentile(timed, 0.9);
    $('latency').innerHTML = timed.length
      ? '<div class="big">' + esc(formatLatency(med)) + '<span class="sample-mark">*</span></div><p class="cap">Median of ' + timed.length + ' placements. 90th is ' + esc(formatLatency(p90)) + '.</p>'
      : '<p class="cap">No placements in this window.</p>';
    const spread = view.windowSettled.filter(function (b) { return b.market === 'Spread' && b.clvPts != null; });
    const prices = view.windowSettled.filter(function (b) { return b.market !== 'Spread' && b.clvPricePct != null; });
    let primary = '—';
    let sub = 'No closing number in this window.';
    let good = null;
    if (spread.length) {
      const avg = spread.reduce(function (s, b) { return s + b.clvPts; }, 0) / spread.length;
      primary = (avg > 0 ? '+' : '') + avg.toFixed(2) + ' pts';
      sub = spread.length + ' spread picks';
      if (prices.length) {
        const pavg = prices.reduce(function (s, b) { return s + b.clvPricePct; }, 0) / prices.length;
        sub += ' · ML ' + formatPct(pavg, 2);
      }
      good = avg;
    } else if (prices.length) {
      const avg = prices.reduce(function (s, b) { return s + b.clvPricePct; }, 0) / prices.length;
      primary = formatPct(avg, 2);
      sub = prices.length + ' moneylines, implied price';
      good = avg;
    }
    $('clv').innerHTML = '<div class="big ' + tone(good) + '">' + esc(primary) + '<span class="sample-mark">*</span></div><p class="cap">' + esc(sub) + '</p>';
  }

  function chipRow(label, key, options) {
    return '<div class="chips"><span class="lbl">' + esc(label) + '</span>' + options.map(function (opt) {
      return '<button type="button" class="chip' + (state[key] === opt.id ? ' on' : '') + '" data-filter="' + key + '" data-value="' + esc(opt.id) + '">' + esc(opt.label) + '</button>';
    }).join('') + '</div>';
  }

  function renderFilters() {
    $('filters').innerHTML = [
      chipRow('Result', 'result', [
        { id: 'all', label: 'All' },
        { id: 'Win', label: 'Win' },
        { id: 'Loss', label: 'Loss' },
        { id: 'Push', label: 'Push' },
        { id: 'Pending', label: 'Pending' }
      ])
    ].join('');
  }

  function passesLog(bet) {
    if (state.focus !== 'all' && bet.sport !== state.focus) return false;
    if (state.sport !== 'all' && bet.sport !== state.sport) return false;
    if (state.model !== 'all' && bet.model !== state.model) return false;
    if (state.result !== 'all' && bet.result !== state.result) return false;
    return true;
  }

  function sortValue(bet, key) {
    if (key === 'placedAt') return bet.gameDate ? bet.gameDate.getTime() : 0;
    if (key === 'pick') return pickLabel(bet);
    if (key === 'odds') return bet.modelAmerican;
    if (key === 'result') return bet.result || '';
    const v = bet[key];
    return v == null ? null : v;
  }

  function renderLog(rows) {
    $('log-head').innerHTML = COLS.map(function (col) {
      const on = state.sortKey === col.key;
      const arrow = on ? (state.sortDir === 'asc' ? '▲' : '▼') : '';
      const sample = col.sample ? '<span class="sample-mark" title="Sample">*</span>' : '';
      return '<th scope="col" class="' + (on ? 'on' : '') + '"><button type="button" data-sort="' + col.key + '">' +
        esc(col.label) + sample + '<span>' + arrow + '</span></button></th>';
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

    $('log-count').textContent = sorted.length ? sorted.length.toLocaleString('en-US') + ' bets' : '';
    const empty = $('log-empty');
    const table = $('log');
    if (!sorted.length) {
      empty.hidden = false;
      table.hidden = true;
      $('log-body').innerHTML = '';
      return;
    }
    empty.hidden = true;
    table.hidden = false;

    const html = [];
    sorted.forEach(function (bet) {
      const label = pickLabel(bet);
      const open = state.openId === bet.id;
      const pnl = bet.pnlDollars == null
        ? '<span class="cap">—</span>'
        : mark(bet.sample.pnl, esc(formatMoney(bet.pnlDollars, true)));
      html.push(
        '<tr class="bet' + (open ? ' open' : '') + '" data-id="' + esc(bet.id) + '" tabindex="0" aria-expanded="' + (open ? 'true' : 'false') + '">' +
        '<td class="num">' + esc(formatDate(bet.gameDate)) + '</td>' +
        '<td>' + esc(bet.sport) + '</td>' +
        '<td><span class="pick-with">' + exposureLogo(bet, 22) +
          '<span class="stack"><span class="tk">' + esc(label) + '</span><span class="nm">' + esc(bet.matchup) + '</span></span></span></td>' +
        '<td class="num">' + esc(postedText(bet)) + '</td>' +
        '<td class="num">' + esc((bet.stakePct * 100).toFixed(2) + '%') + '</td>' +
        '<td class="' + (bet.result === 'Win' ? 'up' : bet.result === 'Loss' ? 'dn' : '') + '">' + esc(bet.result) + '</td>' +
        '<td class="num ' + tone(bet.pnlDollars) + '">' + pnl + '</td>' +
        '<td class="num">' + mark(bet.sample.latency, esc(formatLatency(bet.latencyMs))) + '</td>' +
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
      ['CLV', clvText(bet), bet.market === 'Spread' ? bet.sample.clv : bet.sample.clvPrice],
      ['Stake %', (bet.stakePct * 100).toFixed(2) + '%', false],
      ['Full Kelly', bet.kellyFull == null ? '—' : formatPct(bet.kellyFull * 100, 2), bet.sample.kelly],
      ['Stake', formatMoney(bet.stakeDollars), bet.sample.stake],
      ['Units', bet.units == null ? '—' : (bet.units > 0 ? '+' : '') + Number(bet.units).toFixed(2) + 'u', false],
      ['Book after', formatMoney(bet.runningEquity), state.book.equityIsSample],
      ['Signal', formatDateTime(bet.signalAt), bet.sample.signal],
      ['Placed', formatDateTime(bet.placedAt), bet.sample.placed]
    ];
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
    const mid = $('mid');
    if (!rows.length) {
      card.hidden = true;
      mid.classList.add('solo');
      return;
    }
    card.hidden = false;
    mid.classList.remove('solo');
    const risk = rows.reduce(function (sum, b) { return sum + (b.stakeDollars || 0); }, 0);
    $('open-count').innerHTML = rows.length + ' open · ' + esc(formatMoney(risk)) + ' at risk';
    $('open-list').innerHTML = rows.map(function (bet) {
      return '<article class="open-bet">' +
        '<div class="ob-logos">' + exposureLogo(bet, 40) + '</div>' +
        '<div class="ob-main"><div class="ob-pick">' + esc(pickLabel(bet)) + '</div>' +
        '<div class="cap">' + esc(bet.matchup) + ' · ' + esc(formatDate(bet.gameDate)) + ' · ' + mark(bet.sample.latency, esc(formatLatency(bet.latencyMs))) + '</div></div>' +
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
    renderDetail(view);
    renderFilters();
    renderOpen();
    renderLog(view.windowBets.filter(passesLog));
  }

  function applyTheme(dark) {
    document.body.classList.toggle('dark', dark);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    try { localStorage.setItem('orb-theme', dark ? 'dark' : 'light'); } catch (e) {}
    const btn = $('theme-toggle');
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
      $('asof').textContent = n.toLocaleString('en-US') + ' graded picks, ' + open + ' open. Stakes are 1.5% of bankroll and P&L uses the posted line. Gold * is sample (Novig fill, closing line, signal-to-bet). This page is unlisted, not private.';
      const src = $('source-note');
      if (src) {
        if (state.book.source === 'live' && state.book.latestPickDate) {
          const updated = state.book.latestPickDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
          src.textContent = 'Source: orbanalytics.limited · updated ' + updated;
        } else if (state.book.source === 'live') {
          src.textContent = 'Source: orbanalytics.limited';
        } else {
          src.textContent = 'Source: local copy';
        }
      }
      $('loading').hidden = true;
      $('app').hidden = false;
      render();
    } catch (err) {
      $('loading').hidden = true;
      $('asof').textContent = 'The book did not load.';
      if ($('source-note')) $('source-note').textContent = '';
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
    $('filters').addEventListener('click', function (event) {
      const btn = event.target.closest('[data-filter]');
      if (!btn) return;
      state[btn.dataset.filter] = btn.dataset.value;
      state.openId = null;
      render();
    });
    $('log-head').addEventListener('click', function (event) {
      const btn = event.target.closest('[data-sort]');
      if (!btn) return;
      const key = btn.dataset.sort;
      if (state.sortKey === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      else {
        state.sortKey = key;
        state.sortDir = (key === 'sport' || key === 'pick' || key === 'result') ? 'asc' : 'desc';
      }
      render();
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
    $('theme-toggle').addEventListener('click', function () {
      applyTheme(!document.body.classList.contains('dark'));
    });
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
    applyTheme(document.documentElement.getAttribute('data-theme') !== 'light');
    $('book-date').textContent = formatLongDate(new Date());
    bind();
    refreshBook();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
