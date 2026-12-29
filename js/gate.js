// Sign-in gate. Every page except the landing page loads this in <head>: signed-out visitors go to the landing
// page, which brings them back here (?next=) once they sign in. index.html loads it with data-landing, for the
// helpers only. internal/tracker.html has its own, stricter gate.
//
// This is a door, not a lock: the pick files under /data are public, like the rest of a static site.
(function (global) {
  'use strict';

  // Remembers on this device whether someone is signed in ("in") or has been ("out"), so signed-in people don't
  // wait for Firebase on every page. Firebase still has the last word.
  const KEY = 'orb-account';
  const remembered = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  function remember(user) {
    try {
      if (user) localStorage.setItem(KEY, 'in');
      else if (remembered()) localStorage.setItem(KEY, 'out');
    } catch (e) {}
  }
  // Only pages at the top of this site, so a crafted link can't send people elsewhere after signing in.
  function safeNext(search) {
    const next = new URLSearchParams(search).get('next') || '';
    return /^[a-z][a-z-]*\.html(?:[?#].*)?$/.test(next) && !next.startsWith('index.html') ? next : null;
  }
  const landingFor = (path, search, hash) =>
    'index.html?next=' + encodeURIComponent((path.split('/').pop() || '') + search + hash);

  if (typeof module !== 'undefined') { module.exports = { safeNext, landingFor }; return; }

  global.OrbGate = { remembered, remember, next: () => safeNext(location.search) };
  if (document.currentScript.hasAttribute('data-landing')) return;

  const root = document.documentElement;
  const style = document.createElement('style');
  style.textContent = 'html.orb-gated body > * { visibility: hidden !important; }';
  document.head.append(style);
  if (remembered() !== 'in') root.classList.add('orb-gated');

  let answered = false;
  let wasIn = false;
  function onAuth(user) {
    answered = true;
    remember(user);
    if (user) {
      wasIn = true;
      root.classList.remove('orb-gated');
      return;
    }
    root.classList.add('orb-gated');
    location.replace(wasIn ? 'index.html' : landingFor(location.pathname, location.search, location.hash));
  }
  // Firebase blocked or offline: someone who was signed in stays, anyone else goes to the landing page.
  function noAnswer() {
    if (!answered && remembered() !== 'in') location.replace(landingFor(location.pathname, location.search, location.hash));
  }
  import('./firebase.js?v=20261229b').then(fb => fb.onAuthChange(onAuth)).catch(noAnswer);
  setTimeout(noAnswer, 8000);
})(typeof window !== 'undefined' ? window : globalThis);
