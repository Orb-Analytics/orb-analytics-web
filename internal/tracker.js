/* v1 model book.
   Chart treatment is the Benites Capital performance chart: an SVG line,
   range pills in the card header, labels on the right, a hairline grid,
   and a hover readout. Gains are Orb purple. Losses are graphite.
   Dollar fills, Kelly, and clocks stay sample until tracker-data.js has
   real executions. Later work is listed in ROADMAP.md.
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
    { key: 'novig', label: 'Novig', sample: true },
    { key: 'stakePct', label: 'Kelly staked', sample: true },
    { key: 'result', label: 'Result' },
    { key: 'pnlDollars', label: 'P&L', sample: true },
    { key: 'latencyMs', label: 'Signal to bet', sample: true }
  ];

  const state = {
    book: null,
    preset: 'all',
    sortKey: 'placedAt',
    sortDir: 'desc',
    openId: null,
    points: null,
    chartW: 0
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

  function pickLabel(bet) {
    if (bet.modelSpread != null) return bet.pick + ' ' + formatSpread(bet.modelSpread);
    return bet.pick + ' ML';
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

  function buildView() {
    const book = state.book;
    const now = new Date();
    const range = requestedRange(now);
    const settled = book.settled;
    const first = settled[0] ? settled[0].gameDate : null;
    const last = settled.length ? settled[settled.length - 1].gameDate : null;
    const windowSettled = settled.filter(function (b) { return inRange(b.gameDate, range.start, range.end); });
    const windowBets = book.bets.filter(function (b) { return inRange(b.gameDate, range.start, range.end); });

    let axisStart = range.start || (first ? startOfDay(first) : startOfDay(now));
    let note = '';
    const historyInside = range.start && first && startOfDay(first).getTime() > startOfDay(range.start).getTime() && windowSettled.length;
    if (!windowSettled.length) {
      note = 'No settled bets in this window. The line is the book carried forward' +
        (last ? ', last graded ' + formatDate(last) + '.' : '.');
    } else if (historyInside) {
      axisStart = startOfDay(first);
      const coversAll = !last || range.end.getTime() >= startOfDay(last).getTime();
      note = coversAll
        ? 'The record starts ' + formatDate(first) + ', so this ' + PRESETS[state.preset] + ' view is the whole book.'
        : 'The record starts ' + formatDate(first) + ', so the line starts at the first bet.';
    } else if (state.preset === 'all' && first) {
      note = formatDate(first) + (last ? ' – ' + formatDate(last) : '') + '. Dollar path uses sample stakes on the real results.';
    } else {
      note = 'Dollar path uses sample stakes on the real results.';
    }

    const carried = equityBefore(settled, axisStart);
    let points;
    if (!windowSettled.length) {
      const y = equityBefore(settled, range.start || axisStart);
      const startX = (range.start || axisStart).getTime();
      const endX = Math.max(range.end.getTime(), startX + 1);
      points = [{ x: startX, y: y, bet: null }, { x: endX, y: y, bet: null }];
    } else {
      points = [{ x: axisStart.getTime(), y: carried, bet: null }];
      windowSettled.forEach(function (b) {
        b.pickLabel = pickLabel(b);
        points.push({ x: (b.placedAt || b.gameDate).getTime(), y: b.runningEquity, bet: b });
      });
      const endX = range.end.getTime();
      if (endX > points[points.length - 1].x) {
        points.push({ x: endX, y: points[points.length - 1].y, bet: null });
      }
    }

    const bookNow = settled.length ? settled[settled.length - 1].runningEquity : book.policy.startingBankroll;
    const atStart = equityBefore(settled, range.start);
    const endLevel = windowSettled.length ? windowSettled[windowSettled.length - 1].runningEquity : atStart;
    const periodChange = endLevel - atStart;
    const periodPct = atStart ? (periodChange / atStart) * 100 : null;

    return {
      range: range,
      windowSettled: windowSettled,
      windowBets: windowBets,
      points: points,
      note: note,
      bookNow: bookNow,
      periodChange: periodChange,
      periodPct: periodPct,
      drawdown: maxDrawdown(points.map(function (p) { return p.y; })),
      summary: modelSummary(windowSettled)
    };
  }

  function drawChart(host, points) {
    const dark = document.body.classList.contains('dark');
    const W = Math.max(320, host.clientWidth || 640);
    state.chartW = W;
    const H = window.innerWidth < 700 ? 220 : 300;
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
    const accent = '#9A29E9';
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
    let d = '';
    points.forEach(function (p, i) {
      d += (i ? 'L' : 'M') + sx(p.x).toFixed(1) + ' ' + sy(p.y).toFixed(1) + ' ';
    });
    g += '<path d="' + d.trim() + '" fill="none" stroke="' + accent + '" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round"/>';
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
      let extra = '';
      if (p.bet && p.bet.pnlDollars != null) {
        extra = '<div class="tr"><span>' + esc(p.bet.pickLabel) + '</span><span class="' + tone(p.bet.pnlDollars) + '">' + esc(formatMoney(p.bet.pnlDollars, true)) + '</span></div>';
      }
      tip.innerHTML = '<div class="td">' + esc(formatDate(new Date(p.x))) + '</div><div class="tv">' + esc(formatMoney(p.y)) + '</div>' + extra;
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
      kpi('P&L · ' + label, esc(formatMoney(view.periodChange, true)), 'Sample stakes on real results', true, tone(view.periodChange)),
      kpi('ROI', esc(roiText), esc((s.units > 0 ? '+' : '') + Number(s.units).toFixed(2) + ' units, real'), false, tone(s.roi)),
      kpi('Record', esc(s.wins + '-' + s.losses + '-' + s.pushes), esc(wr), false, ''),
      kpi('Max drawdown', esc((view.drawdown.pct * 100).toFixed(1) + '%'), esc(formatMoney(view.drawdown.dollars)) + ' from peak', state.book.equityIsSample, view.drawdown.pct > 0 ? 'dn' : ''),
      kpi('Kelly fraction', esc(state.book.policy.kellyFraction.toFixed(2) + '×'), 'Of full Kelly, sample policy', true, '')
    ].join('');
  }

  function renderRange(view) {
    document.querySelectorAll('#presets button').forEach(function (btn) {
      const on = btn.dataset.preset === state.preset;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const pct = view.periodPct == null ? '' : ' <span class="' + tone(view.periodPct) + '">' + esc(formatPct(view.periodPct, 1)) + '</span>';
    $('range-chg').innerHTML = pct;
    $('chart-note').textContent = view.note;
    state.points = view.points;
    drawChart($('chart'), view.points);
  }

  function sortValue(bet, key) {
    if (key === 'placedAt') return bet.placedAt ? bet.placedAt.getTime() : 0;
    if (key === 'pick') return pickLabel(bet);
    if (key === 'novig') return bet.novigAmerican;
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
        '<td><span class="tk">' + esc(label) + '</span><span class="nm">' + esc(bet.matchup) + '</span></td>' +
        '<td class="num">' + mark(bet.sample.novigPrice, esc(novigText(bet))) + '</td>' +
        '<td class="num">' + mark(bet.sample.stake, esc(formatPct(bet.stakePct * 100, 2))) + '</td>' +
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
      ['Model line', bet.modelSpread == null ? 'ML ' + formatAmerican(bet.modelAmerican) : formatSpread(bet.modelSpread) + ' · ' + formatAmerican(bet.modelAmerican), false],
      ['Model %', formatProb(bet.modelProb), false],
      ['Edge', bet.edgePct == null ? '—' : '+' + bet.edgePct.toFixed(2) + '%', false],
      ['Close', (bet.closeSpread == null ? 'ML' : formatSpread(bet.closeSpread)) + ' · ' + formatAmerican(bet.closeAmerican), bet.sample.closePrice],
      ['CLV', clvText(bet), bet.market === 'Spread' ? bet.sample.clv : bet.sample.clvPrice],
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
    const rows = state.book.pending.slice().sort(function (a, b) { return b.placedAt - a.placedAt; });
    const card = $('open-card');
    if (!rows.length) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    const risk = rows.reduce(function (sum, b) { return sum + (b.stakeDollars || 0); }, 0);
    $('open-count').innerHTML = rows.length + ' open · ' + mark(true, esc(formatMoney(risk))) + ' at risk';
    const body = rows.map(function (bet) {
      return '<tr><td class="num">' + esc(formatDate(bet.gameDate)) + '</td><td>' + esc(bet.sport) + '</td>' +
        '<td><span class="tk">' + esc(pickLabel(bet)) + '</span><span class="nm">' + esc(bet.matchup) + '</span></td>' +
        '<td class="num">' + mark(bet.sample.novigPrice, esc(novigText(bet))) + '</td>' +
        '<td class="num">' + mark(bet.sample.stake, esc(formatMoney(bet.stakeDollars))) + '</td>' +
        '<td class="num">' + mark(bet.sample.latency, esc(formatLatency(bet.latencyMs))) + '</td>' +
        '<td class="dn">Pending</td></tr>';
    }).join('');
    $('open-table').innerHTML = '<thead><tr><th>Date</th><th>Sport</th><th>Pick</th><th>Novig <span class="sample-mark">*</span></th><th>Stake <span class="sample-mark">*</span></th><th>Signal to bet <span class="sample-mark">*</span></th><th>Result</th></tr></thead><tbody>' + body + '</tbody>';
  }

  function render() {
    const view = buildView();
    renderRange(view);
    renderKpis(view);
    renderOpen();
    renderLog(view.windowBets);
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
    if (state.points) drawChart($('chart'), state.points);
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
    $('theme-toggle').addEventListener('click', function () {
      const dark = !document.body.classList.contains('dark');
      try { localStorage.setItem('orb-theme', dark ? 'dark' : 'light'); } catch (e) {}
      applyTheme(dark);
    });
    if (window.ResizeObserver) {
      new ResizeObserver(function () {
        const host = $('chart');
        if (!host || !state.points) return;
        if (Math.abs(host.clientWidth - state.chartW) < 2) return;
        drawChart(host, state.points);
      }).observe($('chart'));
    }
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
      const n = state.book.settled.length;
      const open = state.book.pending.length;
      $('asof').textContent = n.toLocaleString('en-US') + ' graded picks, ' + open + ' open. Gold * is sample (Novig, Kelly, clocks). Results and units are from the model files. This page is unlisted, not private.';
      const err = $('load-error');
      if (state.book.errors.length) {
        err.hidden = false;
        err.textContent = state.book.errors.map(function (e) { return e.message; }).join('; ');
      }
      $('loading').hidden = true;
      $('app').hidden = false;
      render();
    } catch (err) {
      $('loading').hidden = true;
      $('asof').textContent = 'The book did not load.';
      const el = $('load-error');
      el.hidden = false;
      el.textContent = err && err.message ? err.message : String(err);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
