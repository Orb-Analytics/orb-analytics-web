// Team colors for the landing intro, keyed by ESPN abbreviation: the exact main color of each team's logo, sampled from
// ESPN's 500px logo files. Don't adjust them to fit a design; inkOn() picks the text color that reads on them.
(function (global) {
  'use strict';

  const LOGOS = {
    NFL: {
      ari: 'B01E3E', atl: 'C3122D', bal: '240B61', buf: '003091', car: '0086D3', chi: '000F26', cin: 'FF4E02', cle: '331700',
      dal: '001D43', den: '001E42', det: '0077BA', gb: '03342D', hou: '000711', ind: '00306B', jax: '006779', kc: 'FF1135',
      lv: '000000', lac: '0081CA', lar: '003594', mia: '008F99', min: '4F2683', ne: '001D43', no: '000000', nyg: '001D67',
      nyj: '00563C', phi: '004650', pit: '000000', sf: 'C70000', sea: '001D43', tb: 'C3122D', ten: '4495D2', wsh: '690C0C',
    },
    NBA: {
      atl: 'E9072B', bos: '008442', bkn: '000000', cha: '1B0962', chi: 'F00940', cle: '9E0036', dal: '0064B5', den: '001D3F',
      det: '00408D', gs: '00408D', hou: 'CE0E2D', ind: '0C243F', lac: '07103E', lal: '360072', mem: '4F77AC', mia: 'B3002B',
      mil: '004C26', min: '1A428A', no: '001E3F', ny: '00408D', okc: '007BC5', orl: '1F55A6', phi: '00408D', phx: 'FF6012',
      por: 'FF373C', sac: '662984', sa: '000000', tor: 'F00940', utah: '502C86', wsh: 'FF1135',
    },
    MLB: {
      ari: 'C71128', ath: '006241', atl: '001E3F', bal: 'FF4400', bos: '002757', chc: '00308A', chw: '221E1F', cin: 'E70019',
      cle: '00295C', col: '000000', det: '052342', hou: '012D62', kc: '0A2972', laa: 'DA001C', lad: '005AA0', mia: '00A5E3',
      mil: '00244B', min: '00193F', nym: '002D72', nyy: '001F48', phi: 'FF1124', pit: 'FFB900', sd: '2F1F16', sf: 'FF5A10',
      sea: '005C5C', stl: 'DE020D', tb: '092C5C', tex: '002E7B', tor: '004991', wsh: 'C80000',
    },
  };
  const FALLBACK = '3C0183'; // a team that isn't listed

  const logoColor = (sport, team) => '#' + (LOGOS[sport]?.[team] || FALLBACK);

  // White unless it's too faint on the color (3:1, the floor for large bold text), then near-black.
  function inkOn(color) {
    const lum = [0.2126, 0.7152, 0.0722].reduce((sum, w, i) => {
      const v = parseInt(color.slice(i * 2 + 1, i * 2 + 3), 16) / 255;
      return sum + w * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    }, 0);
    return 1.05 / (lum + 0.05) >= 3 ? '#fff' : '#15101F';
  }

  const api = { LOGOS, logoColor, inkOn };
  if (typeof module !== 'undefined') module.exports = api;
  else global.OrbTeamColors = api;
})(typeof window !== 'undefined' ? window : globalThis);
