// ORB ROI ticker chip. Reads the same combined pick history as the
// Model History "ROI %" tile (via OrbModelRoi) and paints every
// [data-orb-roi-mount] on the page. Polls every 5 minutes with a cache
// bust. A change since the last value stored in localStorage flashes
// the chip for about a second.
(function (global) {
  'use strict';

  var HISTORY_URLS = [
    '/data/mlb/predictions_history.json',
    '/data/nfl/predictions_history.json',
    '/data/nba/predictions_history.json'
  ];
  var STORE_KEY = 'orb-roi-last';
  var POLL_MS = 5 * 60 * 1000;
  var FLASH_MS = 1000;
  var HISTORY_HREF = 'index.html#history';

  function reducedMotion() {
    return global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function readStored() {
    try { return localStorage.getItem(STORE_KEY); } catch (e) { return null; }
  }

  function writeStored(value) {
    try { localStorage.setItem(STORE_KEY, value); } catch (e) {}
  }

  function loadPicks() {
    var bust = Date.now();
    return Promise.all(HISTORY_URLS.map(function (url) {
      return fetch(url + '?t=' + bust, { cache: 'no-store' })
        .then(function (res) {
          if (!res.ok) throw new Error(String(res.status));
          return res.json();
        })
        .then(function (data) { return (data && data.picks) || []; })
        .catch(function () { return null; });
    })).then(function (groups) {
      if (!groups.length || groups.every(function (group) { return group == null; })) return null;
      var picks = [];
      groups.forEach(function (group) {
        if (group) picks = picks.concat(group);
      });
      // The pick count is only right when every league loaded.
      picks.complete = groups.every(function (group) { return group != null; });
      return picks;
    });
  }

  function combinedRoi(picks) {
    if (!picks || !global.OrbModelRoi) return null;
    var summary = global.OrbModelRoi.computeSummary(picks);
    return global.OrbModelRoi.formatRoi(global.OrbModelRoi.roiFromSummary(summary));
  }

  function onHomePage() {
    var path = global.location.pathname || '';
    return /(?:^|\/)index\.html$/.test(path) || path === '/' || path === '';
  }

  function openHistory(event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    if (!onHomePage() || typeof global.switchView !== 'function') return;
    event.preventDefault();
    if (global.location.hash !== '#history') {
      history.pushState(null, '', HISTORY_HREF);
    }
    var layer = document.getElementById('landing');
    var enter = document.getElementById('enterSite');
    if (layer && enter && !layer.classList.contains('is-gone') && !layer.classList.contains('is-leaving')) {
      enter.click();
    }
    global.switchView('history');
  }

  function flash(chip, direction) {
    if (reducedMotion()) return;
    chip.classList.remove('is-flash-up', 'is-flash-down');
    // Restart the animation if a second tick arrives mid-flash.
    void chip.offsetWidth;
    chip.classList.add(direction === 'down' ? 'is-flash-down' : 'is-flash-up');
    global.setTimeout(function () {
      chip.classList.remove('is-flash-up', 'is-flash-down');
    }, FLASH_MS + 50);
  }

  function paintChip(chip, formatted, direction) {
    var value = chip.querySelector('.orb-roi-value');
    var previous = chip.getAttribute('data-roi');
    value.textContent = formatted;
    chip.setAttribute('data-roi', formatted);
    chip.classList.toggle('is-up', direction === 'up');
    chip.classList.toggle('is-down', direction === 'down');
    chip.classList.toggle('is-flat', direction === 'flat');
    chip.setAttribute('aria-label', 'ORB combined model ROI ' + formatted + '. Open Model History.');
    if (previous && previous !== formatted) {
      var rose = parseFloat(formatted) > parseFloat(previous);
      flash(chip, rose ? 'up' : 'down');
    }
  }

  function ensureChip(mount) {
    var chip = mount.querySelector('.orb-roi-chip');
    if (chip) return chip;
    var variant = mount.getAttribute('data-orb-roi-mount') || 'hero';
    chip = document.createElement('a');
    chip.className = 'orb-roi-chip';
    chip.href = HISTORY_HREF;
    // The FAQ chip is only the percent. The hero chip keeps the ORB symbol.
    chip.innerHTML = variant === 'faq'
      ? '<span class="orb-roi-value"></span>'
      : '<span class="orb-roi-symbol">ORB</span><span class="orb-roi-value"></span>';
    chip.addEventListener('click', openHistory);
    if (variant === 'faq') {
      mount.textContent = '';
      mount.appendChild(chip);
      mount.appendChild(document.createTextNode(' ROI'));
    } else {
      mount.appendChild(chip);
    }
    return chip;
  }

  function apply(formatted, stored) {
    var direction = parseFloat(formatted) > 0 ? 'up' : (parseFloat(formatted) < 0 ? 'down' : 'flat');
    var mounts = document.querySelectorAll('[data-orb-roi-mount]');
    Array.prototype.forEach.call(mounts, function (mount) {
      var chip = ensureChip(mount);
      if (stored && stored !== formatted && !chip.getAttribute('data-roi')) {
        chip.setAttribute('data-roi', stored);
      }
      paintChip(chip, formatted, direction);
    });
    writeStored(formatted);
  }

  // Phone landing stats: ROI, every pick given out (pushes included) and
  // the leagues covered. Left as is when a league's history fails to load.
  function paintStats(picks, formatted) {
    if (!picks || !picks.complete || !formatted) return;
    var count = picks.length.toLocaleString('en-US');
    var tone = parseFloat(formatted) > 0 ? ' is-up' : (parseFloat(formatted) < 0 ? ' is-down' : '');
    var mounts = document.querySelectorAll('[data-orb-stats-mount]');
    Array.prototype.forEach.call(mounts, function (mount) {
      var link = mount.querySelector('.orb-stats');
      if (!link) {
        link = document.createElement('a');
        link.className = 'orb-stats';
        link.href = HISTORY_HREF;
        link.addEventListener('click', openHistory);
        mount.appendChild(link);
      }
      link.setAttribute('aria-label', formatted + ' all-time ROI, ' + count +
        ' picks given out, across the NFL, NBA and MLB. Open Model History.');
      link.innerHTML = [
        [formatted, 'All-time ROI', tone],
        [count, 'Picks given out', ''],
        [HISTORY_URLS.length + ' leagues', 'NFL \u00b7 NBA \u00b7 MLB', '']
      ].map(function (stat) {
        return '<span class="orb-stat"><span class="orb-stat-value' + stat[2] + '">' + stat[0] +
          '</span><span class="orb-stat-label">' + stat[1] + '</span></span>';
      }).join('');
    });
  }

  var refreshing = false;
  function refresh() {
    if (refreshing || !global.OrbModelRoi) return Promise.resolve(null);
    refreshing = true;
    var stored = readStored();
    return loadPicks().then(function (picks) {
      var formatted = combinedRoi(picks);
      if (formatted) apply(formatted, stored);
      paintStats(picks, formatted);
      return formatted;
    }).catch(function () {
      return null;
    }).then(function (formatted) {
      refreshing = false;
      return formatted;
    });
  }

  function start() {
    if (!document.querySelector('[data-orb-roi-mount]')) return;
    refresh();
    global.setInterval(refresh, POLL_MS);
    if (global.location.hash === '#history' && typeof global.switchView === 'function') {
      global.switchView('history');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

  global.OrbRoiTicker = { refresh: refresh, POLL_MS: POLL_MS };
})(window);
