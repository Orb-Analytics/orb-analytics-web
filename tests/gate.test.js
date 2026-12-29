// Checks for the sign-in gate. Run: node tests/gate.test.js
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { safeNext, landingFor } = require('../js/gate.js');

const root = path.join(__dirname, '..');
// Every page is gated, before anything on it can show. A new page has to load the gate too.
for (const file of fs.readdirSync(root).filter(f => f.endsWith('.html'))) {
  const head = fs.readFileSync(path.join(root, file), 'utf8').split('</head>')[0];
  const tag = head.match(/<script src="js\/gate\.js\?v=\w+"( data-landing)?><\/script>/);
  assert(tag, `${file} doesn't load js/gate.js in <head>`);
  assert.equal(!!tag[1], file === 'index.html', `${file}: only index.html is the landing page`);
}

// Where to go after signing in survives the round trip.
const url = landingFor('/game.html', '?sport=nba&id=1', '#top');
assert.equal(safeNext(url.slice(url.indexOf('?'))), 'game.html?sport=nba&id=1#top');
assert.equal(safeNext(landingFor('/stats.html', '', '').slice(10)), 'stats.html');
// Nothing off the site, and no loop back to the landing page.
for (const bad of ['https://evil.com/a.html', '//evil.com/a.html', 'javascript:alert(1)', '/\\evil.com', 'evil.com/a.html', 'index.html', 'index.html?next=stats.html', '']) {
  assert.equal(safeNext('?next=' + encodeURIComponent(bad)), null, bad);
}
assert.equal(safeNext(''), null);
console.log('gate: all checks passed');
