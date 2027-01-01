// The player on each team's side of the landing intro's big game, keyed by ESPN abbreviation. Optional: a team that
// isn't listed, or whose image doesn't load, shows its logo instead. Nothing here checks injuries, so change a name
// when a star is out for a while. To add one, put a transparent cutout (about 1040px wide, cropped at the chest or
// waist, touching the bottom edge) in assets/landing/players/ and list it here.
(function (global) {
  'use strict';

  const PLAYERS = {
    NFL: {
      chi: { name: 'Caleb Williams', image: 'nfl-chi-williams.webp' },
      den: { name: 'Bo Nix', image: 'nfl-den-nix.webp' },
      det: { name: 'Jared Goff', image: 'nfl-det-goff.webp' },
      jax: { name: 'Trevor Lawrence', image: 'nfl-jax-lawrence.webp' },
      wsh: { name: 'Jayden Daniels', image: 'nfl-wsh-daniels.webp' },
    },
    NBA: {
      bos: { name: 'Paul George', image: 'nba-bos-george.webp' },
      dal: { name: 'Cooper Flagg', image: 'nba-dal-flagg.webp' },
      hou: { name: 'Kevin Durant', image: 'nba-hou-durant.webp' },
      utah: { name: 'Keyonte George', image: 'nba-utah-george.webp' },
    },
    MLB: {},
  };
  function featuredPlayer(sport, team) {
    const p = PLAYERS[sport]?.[team];
    return p ? { name: p.name, src: `assets/landing/players/${p.image}` } : null;
  }

  const api = { PLAYERS, featuredPlayer };
  if (typeof module !== 'undefined') module.exports = api;
  else global.OrbFeaturedPlayers = api;
})(typeof window !== 'undefined' ? window : globalThis);
