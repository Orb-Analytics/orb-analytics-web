/* Landing intro: FAQ, sign-in, and the control that slides the layer away. Entering needs an account. */
(function () {
  "use strict";
  // Google sign-in goes through Firebase Auth (js/firebase.js), the same account
  // system as the sign-in modal. index.html exposes it as window.orbSignInWithGoogle
  // and calls window.orbLandingAuth(user) whenever the auth state changes.
  try { localStorage.removeItem("orb.user"); } catch (e) {} // old GIS-only session
  var GOOGLE_G = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.5-4.1 7-10.2 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var items = $$("#faqList .faq-item");
  function setOpen(item, open) {
    var b = $("button", item);
    if (!b) return;
    b.setAttribute("aria-expanded", open ? "true" : "false");
    item.classList.toggle("open", open);
  }
  items.forEach(function (item) {
    $("button", item).addEventListener("click", function () {
      var willOpen = this.getAttribute("aria-expanded") !== "true";
      items.forEach(function (o) { setOpen(o, o === item && willOpen); });
    });
  });

  // One FAQ button sits in the top bar (computers), one by the sign-in link (phones).
  var faq = document.getElementById("faq");
  var faqButtons = $$("[data-faq-toggle]");
  faqButtons.forEach(function (b) {
    b.addEventListener("click", function () {
      faq.hidden = !faq.hidden;
      faqButtons.forEach(function (o) { o.setAttribute("aria-expanded", faq.hidden ? "false" : "true"); });
      if (!faq.hidden) faq.scrollIntoView({ block: "nearest" });
    });
  });

  function showNotice(el, html) {
    if (!el) return;
    el.innerHTML = html;
    el.hidden = false;
  }
  var authUser;          // undefined until Firebase answers, then the user or null
  var wantsIn = false;   // pressed a button that leads in, so go in as soon as they're signed in
  function signedIn() { return authUser === undefined ? OrbGate.remembered() === "in" : !!authUser; }
  window.orbEnterLabel = function () {
    var b = document.getElementById("enterSite");
    var shows = b.dataset.shows;
    b.textContent = (signedIn() ? "Enter site" : "Sign up or in") + (shows ? " to see " + shows : "");
  };
  function renderAuth() {
    window.orbEnterLabel();
    var block = $(".cta-block");
    if (!block) return;
    var u = authUser;
    var signed = $("#googleSigned");
    if (u) {
      block.hidden = true;
      if (!signed) {
        signed = document.createElement("p");
        signed.id = "googleSigned";
        signed.className = "google-signed";
        block.parentNode.insertBefore(signed, block);
      }
      signed.hidden = false;
      signed.textContent = "Signed in as " + (u.displayName || u.email);
      return;
    }
    if (signed) signed.hidden = true;
    block.hidden = false;
  }
  window.orbLandingAuth = function (user) {
    var first = authUser === undefined;
    authUser = user || null;
    OrbGate.remember(authUser);
    renderAuth();
    if (!authUser) {
      if (layer.classList.contains("is-gone")) { // signed out inside the site: back to the intro
        history.replaceState(null, "", location.pathname);
        location.reload();
      } else if (wantsIn && first) window.openAuthModal(accountTab());
      return;
    }
    if (first && !wantsIn && !OrbGate.next()) return; // already signed in: the intro waits for the button
    var modal = document.getElementById("auth-modal");
    if (modal) window.closeAuthModal();
    if (!OrbGate.next()) { enter(); return; }
    // Back to the page they came for. After a fresh sign-in, leave a moment for js/firebase.js to log it.
    window.setTimeout(function () { location.replace(OrbGate.next()); }, first && !wantsIn ? 0 : 1000);
  };
  function buildGoogle() {
    var slot = $("[data-google-slot]");
    if (!slot) return;
    slot.innerHTML = "";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "g-btn";
    btn.innerHTML = GOOGLE_G + "<span>Continue with Google</span>";
    btn.addEventListener("click", function () {
      var notice = $(".g-notice");
      if (notice) notice.hidden = true;
      if (typeof window.orbSignInWithGoogle !== "function") {
        showNotice(notice, "Sign-in is still loading. Please try again in a moment.");
        return;
      }
      btn.disabled = true;
      wantsIn = true;
      window.orbLandingView();
      window.orbSignInWithGoogle().then(function (res) {
        window.orbLandingAuth(res && res.user);
      }, function (e) {
        var code = e && e.code;
        if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return;
        var msg = code === "auth/popup-blocked"
          ? "Your browser blocked the sign-in popup. Allow popups for this site and try again."
          : code === "auth/account-exists-with-different-credential"
            ? "An account already exists with this email. Please sign in with your original method instead."
            : "Sign-in failed. Please try again.";
        showNotice(notice, msg);
      }).then(function () { btn.disabled = false; });
    });
    slot.appendChild(btn);
  }

  var layer = document.getElementById("landing");
  var btn = document.getElementById("enterSite");
  if (!layer || !btn) return;
  var blocked = [
    document.getElementById("main-nav"),
    document.getElementById("sidebar-overlay"),
    document.querySelector(".app-layout")
  ];
  blocked.forEach(function (el) { if (el) el.setAttribute("inert", ""); });

  function finish() {
    if (layer.classList.contains("is-gone")) return;
    layer.classList.add("is-gone");
    layer.setAttribute("aria-hidden", "true");
    blocked.forEach(function (el) { if (el) el.removeAttribute("inert"); });
    var focus = document.getElementById("sidebar-toggle") || document.getElementById("main-nav");
    if (focus && focus.focus) {
      try { focus.focus({ preventScroll: true }); } catch (e) { focus.focus(); }
    }
  }
  function enter() {
    if (layer.classList.contains("is-leaving") || layer.classList.contains("is-gone")) return;
    // The odds ticker goes to its place on the site; a still copy slides away with the intro.
    var ticker = $("#landingTicker .odds-ticker");
    if (ticker) {
      var copy = ticker.cloneNode(true);
      ticker.replaceWith(copy);
      $(".ticker-view", copy).scrollLeft = $(".ticker-view", ticker).scrollLeft;
      document.getElementById("main-nav").after(ticker);
    }
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { finish(); return; }
    layer.classList.add("is-leaving");
    var done = false;
    function onEnd(e) {
      if (done || e.target !== layer) return;
      done = true;
      finish();
    }
    layer.addEventListener("transitionend", onEnd);
    window.setTimeout(function () { if (!done) { done = true; finish(); } }, 900);
  }
  function accountTab() { return OrbGate.remembered() ? "signin" : "signup"; }
  btn.addEventListener("click", function () {
    if (authUser && !OrbGate.next()) { enter(); return; }
    wantsIn = true;
    if (authUser === null) { window.openAuthModal(accountTab()); return; }
    // Firebase hasn't answered yet: orbLandingAuth takes over when it does. If it never does, show the form.
    window.setTimeout(function () { if (authUser === undefined) window.openAuthModal(accountTab()); }, 3000);
  });
  buildGoogle();
  renderAuth();
})();
