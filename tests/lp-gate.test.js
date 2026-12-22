// Structural checks for the Bankroll Portfolio Limited Partner gate.
// Plain Node script -- run directly, exits non-zero on any failure.
//
// Run:
//     node tests/lp-gate.test.js
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'internal/tracker.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'internal/tracker.css'), 'utf8');
const js = fs.readFileSync(path.join(root, 'internal/tracker.js'), 'utf8');
const firebase = fs.readFileSync(path.join(root, 'internal/firebase-internal.js'), 'utf8');
const nav = fs.readFileSync(path.join(root, 'js/nav.js'), 'utf8');

let failures = 0;
function check(label, ok) {
  if (!ok) failures++;
  console.log(`${ok ? 'OK' : 'FAIL'}: ${label}`);
}

check('nav still links Bankroll Portfolio', nav.includes("href: 'internal/tracker.html'") && nav.includes("label: 'Bankroll Portfolio'"));
const visibleNav = [...nav.matchAll(/\{ href: '([^']+)',\s+label: '([^']+)'/g)]
  .map((m) => m[2])
  .filter((label) => !['Bet Tracker', 'Feed', 'Settings'].includes(label));
check('main nav order', JSON.stringify(visibleNav.slice(0, 5)) === JSON.stringify(['Predictions', 'Snapshot Analysis', 'Stats', 'Scoreboard', 'Bankroll Portfolio']));
check('About Us sits above the sidebar divider', nav.includes('sidebar-about') && nav.includes("href: 'about.html'") && nav.indexOf('sidebar-about') < nav.indexOf('sidebar-footer') && !nav.includes("{ href: 'about.html',       label: 'About Us'"));
check('Bankroll Portfolio uses default Firebase app', firebase.includes("a.name === '[DEFAULT]'") && !firebase.includes("orb-internal"));
check('Bankroll Portfolio syncs sidebar auth helpers', firebase.includes('window.orbSignOut') && firebase.includes('window.updateAuthUI') && firebase.includes('syncSiteAuth'));
check('portfolio shell is hidden in HTML', /id="portfolio"[^>]*hidden/.test(html));
check('Limited Partner gate is present', html.includes('id="lp-gate"') && html.includes('Limited Partner Access'));
check('Google sign-in button is present', html.includes('id="lp-signin"') && html.includes('Sign in with Google'));
check('access-denied sign-out button is present', html.includes('id="lp-signout"') && html.includes('Sign out / Try another account'));
check('old cramped gate is gone', !html.includes('id="gate"'));
check('CSS hides portfolio until unlocked', css.includes('#portfolio, #portfolio[hidden] { display: none !important; }') && css.includes('body.lp-unlocked #portfolio'));
check('inline CSS hides portfolio before stylesheet load', html.includes('#portfolio, #portfolio[hidden] { display: none !important; }'));
check('tracker.js unlocks only on live staff status', js.includes("detail.status === 'live'") && js.includes('setPortfolioVisible(true)'));
check('sign-out clears portfolio state', js.includes('function clearPortfolio') && firebase.includes("state.status = 'signed-out'"));
check('allowlist stays in Firestore, not hardcoded emails', firebase.includes("staff_emails") && !/@[a-z0-9.-]+\.[a-z]{2,}/i.test(html + js + firebase.replace(/firebasejs\/[0-9.]+/g, '')));
check('cache-busting query strings bumped', html.includes('tracker.css?v=20261222lp') && html.includes('tracker.js?v=20261222b') && html.includes('firebase-internal.js?v=20261222b') && html.includes('nav.js?v=20261222c') && html.includes('style.css?v=20261222c'));

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nAll Limited Partner gate checks passed');
