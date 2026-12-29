// Team colors for the landing intro's split backgrounds: "main alternate", keyed by ESPN abbreviation.
// From ESPN's team list, with light colors darkened until white text reads on them (4.5:1).
(function (global) {
  'use strict';

  const TEAMS = {
    NFL: {
      ari: 'A40227 17171A', atl: 'A71930 17171A', bal: '29126F 8A6C0A', buf: '00338D D50A0A', car: '0079B9 17171A',
      chi: '0B1C3A D33B00', cin: 'D34210 17171A', cle: '472A08 D73000', dal: '002A5C 717678', den: '0A2343 D43F00',
      det: '0076B6 737373', gb: '204E32 986B06', hou: '0B2233 EB0028', ind: '003B75 5B6770', jax: '007487 916D18',
      kc: 'E31837 986B06', lv: '17171A 6E7376', lac: '007ABE 916E01', lar: '003594 8B7100', mia: '00828A D43F00',
      min: '4F2683 917017', ne: '002A5C C60C30', no: '17171A 827356', nyg: '003C7F C9243F', nyj: '115740 17171A',
      phi: '06424D 5F6A70', pit: '17171A 986B06', sf: 'AA0000 847043', sea: '002A5C 458017', tb: 'BD1C36 3E3A35',
      ten: '3578A8 001532', wsh: '5A1414 986B06',
    },
    NBA: {
      atl: 'C8102E 966D14', bos: '00713A 17171A', bkn: '17171A 5B5B63', cha: '1D1060 00809A', chi: 'CE1141 17171A',
      cle: '860038 7A5C2E', dal: '0064B1 6E7377', den: '0E2240 906F11', det: '1D428A C8102E', gs: '1D428A 966D14',
      hou: 'CE0E2D 17171A', ind: '0C2340 8B730E', lac: '12173F C8102E', lal: '552583 966D14', mem: '5971A2 12173F',
      mia: '98002E 17171A', mil: '00471B 767061', min: '266092 507E2B', no: '0A2240 846E41', ny: '1D428A AE5C17',
      okc: '007AC1 DB3520', orl: '0150B5 737578', phi: '1D428A E01234', phx: '29127A C05018', por: 'D7373B 17171A',
      sac: '5A2D81 65757C', sa: '17171A 6E7478', tor: 'D91244 17171A', utah: '4E008E 54739B', wsh: 'E31837 002B5C',
    },
    MLB: {
      ari: 'AA182C 17171A', ath: '003831 936E10', atl: '0C2340 BA0C2F', bal: 'CD4000 17171A', bos: '0D2B56 BD3039',
      chc: '0E3386 CC3433', chw: '17171A 6E7478', cin: 'C6011F 17171A', cle: '002B5C E31937', col: '33006F 17171A',
      det: '0A2240 D73B0F', hou: '002D62 B65416', kc: '004687 517895', laa: 'BA0021 6E7478', lad: '005A9C A5122B',
      mia: '007DAD 17171A', mil: '13294B 8B6C14', min: '031F40 E20E32', nym: '002D72 CE460B', nyy: '132448 6E7478',
      phi: 'DE1726 003278', pit: '17171A 966C14', sd: '2F241D 916E12', sf: '17171A CC4716', sea: '005C5C 0C2C56',
      stl: 'BE0A14 001541', tb: '092C5C 58738E', tex: '003278 C0111F', tor: '134A8E 4A78A1', wsh: 'AB0003 11225B',
    },
  };
  const FALLBACK = '3C0183 17171A'; // a team that isn't listed
  const MIN_GAP = 70; // closer than this, the two halves look like one color

  function gap(a, b) {
    const [x, y] = [a, b].map(hex => [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16)));
    return Math.hypot(...x.map((v, i) => v - y[i]));
  }

  // [away, home] colors. When the main colors are too alike, one team wears its alternate.
  function matchColors(sport, away, home) {
    const [a, h] = [away, home].map(t => (TEAMS[sport]?.[t] || FALLBACK).split(' '));
    const pairs = [[a[0], h[0]], [a[1], h[0]], [a[0], h[1]], [a[1], h[1]]];
    const best = pairs.find(p => gap(...p) >= MIN_GAP) || pairs.sort((p, q) => gap(...q) - gap(...p))[0];
    return best.map(hex => '#' + hex);
  }

  const api = { TEAMS, MIN_GAP, gap, matchColors };
  if (typeof module !== 'undefined') module.exports = api;
  else global.OrbTeamColors = api;
})(typeof window !== 'undefined' ? window : globalThis);
