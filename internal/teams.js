/* Team and league marks for the internal book and the public Model History.
   Same ESPN CDN the public pick cards already use
   (https://a.espncdn.com/i/teamlogos/...). Those files are ESPN's.
   Using the URLs here is not a license to reuse the marks on marketing
   or outside Orb.
*/
(function (global) {
  // nflverse abbreviations. LA and WAS are the two that differ from ESPN.
  const NFL = {
    ARI: 'ari', ATL: 'atl', BAL: 'bal', BUF: 'buf', CAR: 'car', CHI: 'chi', CIN: 'cin', CLE: 'cle',
    DAL: 'dal', DEN: 'den', DET: 'det', GB: 'gb', HOU: 'hou', IND: 'ind', JAX: 'jax', KC: 'kc',
    LA: 'lar', LAR: 'lar', LAC: 'lac', LV: 'lv', MIA: 'mia', MIN: 'min', NE: 'ne', NO: 'no',
    NYG: 'nyg', NYJ: 'nyj', PHI: 'phi', PIT: 'pit', SEA: 'sea', SF: 'sf', TB: 'tb', TEN: 'ten',
    WAS: 'wsh', WSH: 'wsh'
  };

  // Live MLB files use abbreviations. ESPN's file for San Diego is sd, not sdp.
  // Athletics is oak. White Sox is cws. Nationals is wsh.
  const MLB = {
    ARI: 'ari', ATL: 'atl', BAL: 'bal', BOS: 'bos', CHC: 'chc', CIN: 'cin', CLE: 'cle',
    GUARDIANS: 'cle', COL: 'col', CWS: 'cws', CHW: 'cws', DET: 'det', HOU: 'hou', KC: 'kc',
    LAA: 'laa', LAD: 'lad', MIA: 'mia', MIL: 'mil', MIN: 'min', NYM: 'nym', NYY: 'nyy',
    OAK: 'oak', ATH: 'oak', ATHLETICS: 'oak', PHI: 'phi', PIT: 'pit', SD: 'sd', SDP: 'sd',
    SEA: 'sea', SF: 'sf', STL: 'stl', TB: 'tb', TEX: 'tex', TOR: 'tor', WSH: 'wsh', WAS: 'wsh'
  };

  // Live NBA files mix city names and abbreviations. Values are ESPN's file names:
  // gs, no, ny, sa, utah, and wsh. nop, uta, and a bare "LA" are not ESPN files.
  const NBA = {
    atl: 'atl', atlanta: 'atl',
    bos: 'bos', boston: 'bos',
    bkn: 'bkn', brooklyn: 'bkn',
    cha: 'cha', charlotte: 'cha',
    chi: 'chi', chicago: 'chi',
    cle: 'cle', cleveland: 'cle',
    dal: 'dal', dallas: 'dal',
    den: 'den', denver: 'den',
    det: 'det', detroit: 'det',
    gs: 'gs', gsw: 'gs', 'golden state': 'gs',
    hou: 'hou', houston: 'hou',
    ind: 'ind', indiana: 'ind',
    lac: 'lac', 'la clippers': 'lac', 'los angeles clippers': 'lac',
    lal: 'lal', 'la lakers': 'lal', 'los angeles lakers': 'lal',
    mem: 'mem', memphis: 'mem',
    mia: 'mia', miami: 'mia',
    mil: 'mil', milwaukee: 'mil',
    min: 'min', minnesota: 'min',
    no: 'no', nop: 'no', 'new orleans': 'no',
    ny: 'ny', nyk: 'ny', 'new york': 'ny',
    okc: 'okc', 'okla city': 'okc', 'oklahoma city': 'okc',
    orl: 'orl', orlando: 'orl',
    phi: 'phi', philadelphia: 'phi',
    phx: 'phx', phoenix: 'phx',
    por: 'por', portland: 'por',
    sac: 'sac', sacramento: 'sac',
    sa: 'sa', sas: 'sa', 'san antonio': 'sa',
    tor: 'tor', toronto: 'tor',
    uta: 'utah', utah: 'utah',
    was: 'wsh', wsh: 'wsh', washington: 'wsh'
  };

  function espn(sport, name) {
    const raw = String(name || '').trim();
    if (!raw) return null;
    const s = String(sport || '').toUpperCase();
    if (s === 'NBA') return NBA[raw.toLowerCase()] || null;
    const map = s === 'MLB' ? MLB : NFL;
    return map[raw.toUpperCase()] || null;
  }

  function url(sport, name) {
    const abbr = espn(sport, name);
    if (!abbr) return null;
    return 'https://a.espncdn.com/i/teamlogos/' + String(sport).toLowerCase() + '/500/' + abbr + '.png';
  }

  function leagueUrl(sport) {
    const s = String(sport || '').toLowerCase();
    if (s !== 'nfl' && s !== 'nba' && s !== 'mlb') return null;
    return 'https://a.espncdn.com/i/teamlogos/leagues/500/' + s + '.png';
  }

  function short(name) {
    const raw = String(name || '').trim();
    if (!raw) return '';
    if (raw.length <= 4 && raw === raw.toUpperCase()) return raw;
    return raw.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  // Team mark, then the league mark if that file fails, then letters. Some marks
  // (Padres, Yankees, Jets...) are near-black, so dark mode uses ESPN's 500-dark
  // files. Both are lazy and CSS shows one, so the hidden one is never fetched.
  // Styles: .team-mark in css/ledger.css.
  function logoHTML(sport, name) {
    const mark = url(sport, name);
    const league = leagueUrl(sport);
    const img = function (cls, src, failed) {
      return '<img class="' + cls + '" src="' + esc(src) + '" alt="" width="32" height="32" loading="lazy" decoding="async" onerror="this.parentNode.classList.add(\'' + failed + '\')">';
    };
    return '<span class="team-mark' + (mark ? '' : ' no-team') + (league ? '' : ' no-league') + '" aria-hidden="true">' +
      (mark ? img('team on-light', mark, 'no-team') + img('team on-dark', mark.replace('/500/', '/500-dark/'), 'no-team') : '') +
      (league ? img('league', league, 'no-league') : '') +
      '<span>' + esc(short(name) || sport || '?') + '</span></span>';
  }

  global.OrbTeams = { espn: espn, url: url, leagueUrl: leagueUrl, short: short, logoHTML: logoHTML };
})(window);
