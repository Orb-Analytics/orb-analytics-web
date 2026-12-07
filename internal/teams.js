/* Team and league marks for the internal book.
   Same ESPN CDN the public pick cards already use
   (https://a.espncdn.com/i/teamlogos/...). Those files are ESPN's.
   This page is internal. Using the URLs here is not a license to
   reuse the marks on marketing or outside Orb.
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

  // Same map as the public MLB cards, including the White Sox and Nationals aliases.
  const MLB = {
    ARI: 'ari', ATL: 'atl', BAL: 'bal', BOS: 'bos', CHC: 'chc', CIN: 'cin', CLE: 'cle', COL: 'col',
    CWS: 'cws', CHW: 'cws', DET: 'det', HOU: 'hou', KC: 'kc', LAA: 'laa', LAD: 'lad', MIA: 'mia',
    MIL: 'mil', MIN: 'min', NYM: 'nym', NYY: 'nyy', OAK: 'oak', ATH: 'oak', PHI: 'phi', PIT: 'pit',
    SD: 'sd', SEA: 'sea', SF: 'sf', STL: 'stl', TB: 'tb', TEX: 'tex', TOR: 'tor', WSH: 'wsh', WAS: 'wsh'
  };

  // NBA history stores city names, not abbreviations.
  const NBA = {
    'atlanta': 'atl',
    'boston': 'bos',
    'brooklyn': 'bkn',
    'charlotte': 'cha',
    'chicago': 'chi',
    'cleveland': 'cle',
    'dallas': 'dal',
    'denver': 'den',
    'detroit': 'det',
    'golden state': 'gs',
    'houston': 'hou',
    'indiana': 'ind',
    'la clippers': 'lac',
    'los angeles clippers': 'lac',
    'la lakers': 'lal',
    'los angeles lakers': 'lal',
    'memphis': 'mem',
    'miami': 'mia',
    'milwaukee': 'mil',
    'minnesota': 'min',
    'new orleans': 'no',
    'new york': 'ny',
    'okla city': 'okc',
    'oklahoma city': 'okc',
    'orlando': 'orl',
    'philadelphia': 'phi',
    'phoenix': 'phx',
    'portland': 'por',
    'sacramento': 'sac',
    'san antonio': 'sa',
    'toronto': 'tor',
    'utah': 'utah',
    'washington': 'wsh'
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

  global.OrbTeams = { espn: espn, url: url, leagueUrl: leagueUrl, short: short };
})(window);
