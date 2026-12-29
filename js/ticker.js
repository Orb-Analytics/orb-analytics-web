// Odds ticker: upcoming NFL and NBA games on Novig, in a strip under the top bar.
// Each game shows the favorite's spread and moneyline, and an arrow when its
// moneyline has moved since the first trade. Styles: css/ticker.css.
// Computers: the games drift left. Phones: one game at a time, each dropping in
// from above for three seconds.
// Everything comes from Novig's public market data, read straight from the
// browser. If that can't be loaded, the strip hides itself.
(function () {
  const API = 'https://api.novig.com/v3/public/catalog/markets';
  const LEAGUES = [{ id: 'NFL', days: 6 }, { id: 'NBA', days: 2 }];
  const REFRESH_MS = 2 * 60 * 1000;
  const NOTABLE_MOVE = 0.02; // win probability
  const MIN_TRADES = 10;     // fewer than this is not a real opening price
  const SPEED = 45;          // pixels per second
  const SHOW_MS = 3000;      // phones: time per game
  const PHONE = matchMedia('(max-width: 768px), (max-height: 500px) and (orientation: landscape)');
  const CACHE_KEY = 'orb-ticker-games';
  const OPENS_KEY = 'orb-ticker-opens';
  const ESPN_ABBR = {
    NFL: { WAS: 'wsh', JAC: 'jax', LA: 'lar' },
    NBA: { GSW: 'gs', NOP: 'no', NYK: 'ny', SAS: 'sa', UTA: 'utah', WAS: 'wsh', PHO: 'phx' },
  };

  // ── Odds ──────────────────────────────────────────────────────────
  function american(p) {
    const n = Math.round(p >= 0.5 ? 100 * p / (1 - p) : 100 * (1 - p) / p);
    return (p >= 0.5 ? '−' : '+') + n;
  }
  function spreadText(s) { return s === 0 ? 'PK' : (s > 0 ? '+' : '−') + Math.abs(s); }

  // Price to back each side now: 1 minus the best bid on the other side.
  function prices(market) {
    const side = s => market.outcomes.find(o => o.side === s);
    const home = side('HOME'), away = side('AWAY');
    const homeBid = Number(home?.bid?.price), awayBid = Number(away?.bid?.price);
    if (!(homeBid > 0 && awayBid > 0)) return null;
    return { home, away, homeAsk: 1 - awayBid, awayAsk: 1 - homeBid, homeMid: (homeBid + 1 - awayBid) / 2 };
  }

  // One entry per game. Every spread number is its own market; the main line is
  // the one priced closest to even on both sides.
  function gamesFrom(markets, league) {
    const events = new Map();
    markets.forEach(m => {
      if (!events.has(m.eventId)) events.set(m.eventId, []);
      events.get(m.eventId).push(m);
    });
    const games = [];
    events.forEach(list => {
      const money = list.find(m => m.marketType === 'MONEY');
      const p = money && prices(money);
      if (!p || !(money.volume > 0)) return;
      let spread = null, best = Infinity;
      list.forEach(m => {
        const s = m.marketType === 'SPREAD' && prices(m);
        const off = s ? Math.abs(s.homeAsk - 0.5) + Math.abs(s.awayAsk - 0.5) : Infinity;
        if (off < best) { best = off; spread = Number(m.strike); }
      });
      games.push({
        league, spread,
        id: money.marketId,
        home: p.home.name, away: p.away.name, homeId: p.home.outcomeId,
        homeAsk: p.homeAsk, awayAsk: p.awayAsk, homeMid: p.homeMid,
        // Novig lists NBA games 5 minutes after the scheduled start.
        starts: money.startsTs - (league === 'NBA' ? 5 * 60 * 1000 : 0),
      });
    });
    return games;
  }

  async function getJSON(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Novig ' + res.status);
    return res.json();
  }

  async function loadLeague({ id, days }) {
    const query = new URLSearchParams({
      league: id, marketType: 'SPREAD,MONEY', eventStatus: 'OPEN_PREGAME', limit: 5000,
      // Rounded to the hour, so visitors share Novig's cached answer.
      startsBefore: Math.ceil(Date.now() / 36e5) * 36e5 + days * 864e5,
    });
    return gamesFrom((await getJSON(API + '?' + query)).items, id);
  }

  function read(store, key, fallback) {
    try { return JSON.parse(store.getItem(key)) ?? fallback; } catch (e) { return fallback; }
  }
  function write(store, key, value) {
    try { store.setItem(key, JSON.stringify(value)); } catch (e) { /* storage off or full */ }
  }

  let games = [];
  let opens = read(localStorage, OPENS_KEY, {}); // market id → { home, thin, at }

  // The first trade never changes, so each game is looked up once per browser,
  // a couple a second to stay under Novig's limit. Thin games are retried later.
  let loadingOpens = false;
  async function loadOpens() {
    if (loadingOpens) return;
    loadingOpens = true;
    try {
      for (const g of games.slice()) {
        const known = opens[g.id];
        if (known && (!known.thin || Date.now() - known.at < 30 * 60 * 1000)) continue;
        const { items, next } = await getJSON(`${API}/${g.id}/trades?limit=5000`);
        const first = items[items.length - 1]; // newest first
        opens[g.id] = first && !next && items.length >= MIN_TRADES
          ? { home: first.outcomeId === g.homeId ? Number(first.price) : 1 - Number(first.price) }
          : { thin: true, at: Date.now() };
        write(localStorage, OPENS_KEY, opens);
        render();
        await new Promise(done => setTimeout(done, 500));
      }
    } catch (e) { /* arrows are optional; the next refresh tries again */ }
    loadingOpens = false;
  }

  // ── Strip ─────────────────────────────────────────────────────────
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }
  function icon(path) { return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`; }

  function logos(league, team) {
    const abbr = ESPN_ABBR[league][team] || team.toLowerCase();
    return ['light', 'dark'].map(mode => {
      const img = el('img', 'logo-' + mode);
      img.alt = '';
      img.width = img.height = 20;
      img.loading = 'lazy';
      img.addEventListener('error', () => img.remove());
      img.src = `https://a.espncdn.com/combiner/i?img=/i/teamlogos/${league.toLowerCase()}/500${mode === 'dark' ? '-dark' : ''}/${encodeURIComponent(abbr)}.png&h=60&w=60`;
      return img;
    });
  }

  function startText(ts) {
    const d = new Date(ts);
    const today = d.toDateString() === new Date().toDateString();
    return (today ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' })) + ' ' +
      d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }

  // Each game keeps its element, and a refresh changes only the text after the
  // teams. Rebuilding the logos made them flicker.
  const cards = new Map();
  function gameEl(g, copy) {
    const homeFav = g.homeAsk >= g.awayAsk;
    const fav = homeFav ? g.home : g.away;
    const now = homeFav ? g.homeAsk : g.awayAsk;
    const key = g.id + (copy ? ' copy' : '');
    let e = cards.get(key);
    if (!e) {
      e = el('div', 'ticker-game');
      e.dataset.id = g.id;
      if (copy) e.ariaHidden = 'true';
      e.append(...logos(g.league, g.away), el('b', 'team', g.away), el('span', 'muted', '@'),
        ...logos(g.league, g.home), el('b', 'team', g.home));
      cards.set(key, e);
    }
    e.querySelectorAll('.when, .when ~ *').forEach(c => c.remove());
    e.classList.toggle('has-spread', g.spread != null);
    e.removeAttribute('title');
    e.append(el('span', 'muted when', startText(g.starts)));
    if (g.spread != null) {
      e.append(el('span', '', `${fav} ${spreadText(homeFav ? g.spread : -g.spread)}`), el('span', 'muted dot', '·'));
    }
    e.append(el('b', 'money', (g.spread == null ? fav + ' ' : '') + american(now)));

    const open = opens[g.id];
    if (open && !open.thin) {
      const was = homeFav ? open.home : 1 - open.home;
      const move = (homeFav ? g.homeMid : 1 - g.homeMid) - was;
      if (Math.abs(move) >= NOTABLE_MOVE && (now - was) * move > 0) {
        const arrow = el('span', 'ticker-move ' + (move > 0 ? 'up' : 'down'));
        arrow.innerHTML = icon(move > 0 ? 'M12 4 22 20H2Z' : 'M12 20 2 4h20Z');
        arrow.setAttribute('role', 'img');
        arrow.setAttribute('aria-label', move > 0 ? 'more favored than at open' : 'less favored than at open');
        e.append(arrow, el('span', 'muted from', 'from ' + american(was)));
        e.title = `${fav} moneyline: ${american(was)} at the first trade on Novig, ${american(now)} now`;
      }
    }
    return e;
  }

  let view, row, loopWidth = 0;
  let shownId = read(sessionStorage, CACHE_KEY, {}).shownId; // phones; carries on from the last page
  let shownFor = 0;
  function render() {
    const upcoming = games.filter(g => g.starts > Date.now());
    document.documentElement.classList.toggle('no-ticker', !upcoming.length);
    if (!upcoming.length) return;
    cards.forEach((e, key) => {
      if (upcoming.some(g => g.id === e.dataset.id)) return;
      e.remove();
      cards.delete(key);
    });
    row.querySelector('.ticker-status')?.remove();
    place(upcoming.map(g => gameEl(g)));
    measure();
  }
  // Moves only what is out of place, so nothing on screen is touched.
  function place(list, from = 0) {
    list.forEach((e, i) => {
      const there = row.children[from + i];
      if (there !== e) row.insertBefore(e, there || null);
    });
  }
  // The games are repeated once so the strip can loop. Too few to fill the
  // strip: show them once and stand still.
  function measure() {
    const all = [...row.children].filter(c => c.ariaHidden !== 'true');
    const dropCopies = () => row.querySelectorAll('[aria-hidden="true"].ticker-game').forEach(c => c.remove());
    if (PHONE.matches) {
      dropCopies();
      if (!row.querySelector('.is-shown')) {
        const shown = all.find(c => c.dataset.id === shownId) || all[0];
        shown.classList.add('is-shown');
        shownId = shown.dataset.id;
      }
      loadLogos(nextGame(row.querySelector('.is-shown')));
      loopWidth = view.scrollLeft = 0; // after the class, or the first game would slide in
      return;
    }
    const width = all[all.length - 1].getBoundingClientRect().right - all[0].getBoundingClientRect().left;
    loopWidth = width > view.clientWidth ? width : 0;
    if (!loopWidth) return dropCopies();
    place(all.map(c => gameEl(games.find(g => g.id === c.dataset.id), true)), all.length);
  }

  function nextGame(card) { return card.nextElementSibling || row.firstElementChild; }
  // Logos load when they come into view, which is too late for a game about to drop in.
  function loadLogos(card) { card.querySelectorAll('img').forEach(img => { img.loading = 'eager'; }); }

  // Phones: the shown game drops out of the strip as the next one drops in.
  function showNext() {
    shownFor = 0;
    const shown = row.querySelector('.is-shown');
    if (!shown || row.children.length < 2) return;
    row.querySelector('.is-leaving')?.classList.remove('is-leaving');
    const next = nextGame(shown);
    shown.classList.replace('is-shown', 'is-leaving');
    next.classList.add('is-shown');
    shownId = next.dataset.id;
    loadLogos(nextGame(next));
  }

  function build() {
    const nav = document.getElementById('main-nav');
    if (!nav) return false;
    const bar = el('section', 'odds-ticker');
    bar.setAttribute('aria-label', 'Upcoming games and Novig odds');
    const label = el('div', 'ticker-label', 'Novig odds');
    label.append(el('small', '', 'Paid partner'));
    view = el('div', 'ticker-view');
    view.tabIndex = 0;
    view.setAttribute('role', 'group');
    view.setAttribute('aria-label', 'Games');
    row = el('div', 'ticker-row');
    row.append(el('div', 'ticker-status', 'Loading odds…'));
    view.append(row);
    const button = el('button', 'ticker-pause');
    button.type = 'button';
    bar.append(label, view, button);
    // On the home page the landing intro shows it first; js/landing/app.js moves it here on the way in.
    const intro = document.getElementById('landingTicker');
    if (intro) intro.append(bar);
    else nav.after(bar);

    // Hover, touch, keyboard focus or the button stops it. Phones have no button.
    let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let held = false, resume = 0, last = 0;
    let x = read(sessionStorage, CACHE_KEY, {}).x || 0; // carry on from the last page
    const showButton = () => {
      button.innerHTML = icon(paused ? 'M6 3 21 12 6 21Z' : 'M5 3h5v18H5zM14 3h5v18h-5z');
      button.setAttribute('aria-label', paused ? 'Play odds ticker' : 'Pause odds ticker');
    };
    const hold = () => { held = true; clearTimeout(resume); };
    const release = ms => {
      clearTimeout(resume);
      resume = setTimeout(() => { held = false; x = view.scrollLeft; }, ms);
    };
    button.addEventListener('click', () => { paused = !paused; x = view.scrollLeft; showButton(); });
    showButton();
    view.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hold(); });
    view.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') release(150); });
    view.addEventListener('touchstart', hold, { passive: true });
    view.addEventListener('touchend', () => release(2500));
    view.addEventListener('touchcancel', () => release(2500));
    view.addEventListener('focus', () => { if (view.matches(':focus-visible')) hold(); });
    view.addEventListener('blur', () => release(150));
    window.addEventListener('resize', () => { if (games.length) measure(); });
    PHONE.addEventListener('change', render);
    window.addEventListener('pagehide', () => {
      write(sessionStorage, CACHE_KEY, { ...read(sessionStorage, CACHE_KEY, {}), x: view.scrollLeft, shownId });
    });
    requestAnimationFrame(function step(t) {
      const dt = Math.min(60, t - last);
      last = t;
      if (PHONE.matches) {
        if (!held && (shownFor += dt) >= SHOW_MS) showNext();
      } else if (loopWidth) {
        if (!paused && !held) {
          x = (x + dt * SPEED / 1000) % loopWidth;
          view.scrollLeft = x;
        } else if (view.scrollLeft >= loopWidth) {
          view.scrollLeft -= loopWidth;
        }
      }
      requestAnimationFrame(step);
    });
    return true;
  }

  let updatedAt = 0;
  async function refresh() {
    if (document.hidden || Date.now() - updatedAt < REFRESH_MS - 1000) return;
    updatedAt = Date.now();
    const results = await Promise.allSettled(LEAGUES.map(loadLeague));
    if (results.some(r => r.status === 'fulfilled')) {
      // A league that failed keeps its last odds.
      games = results.flatMap((r, i) =>
        r.status === 'fulfilled' ? r.value : games.filter(g => g.league === LEAGUES[i].id));
      games.sort((a, b) => a.starts - b.starts);
      write(sessionStorage, CACHE_KEY, { ...read(sessionStorage, CACHE_KEY, {}), games, at: updatedAt });
      if (results.every(r => r.status === 'fulfilled')) {
        opens = Object.fromEntries(Object.entries(opens).filter(([id]) => games.some(g => g.id === id)));
      }
    } else if (Date.now() - gamesAt() > 15 * 60 * 1000) {
      games = []; // don't leave old odds up
    }
    render();
    loadOpens();
  }
  function gamesAt() { return read(sessionStorage, CACHE_KEY, {}).at || 0; }

  function init() {
    if (!build()) return;
    // Moving between pages: show the last odds at once if they are still fresh.
    if (Date.now() - gamesAt() < REFRESH_MS) {
      games = read(sessionStorage, CACHE_KEY, {}).games || [];
      updatedAt = gamesAt();
      render();
      loadOpens();
    }
    refresh();
    setInterval(refresh, 15 * 1000);
    document.addEventListener('visibilitychange', refresh);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
