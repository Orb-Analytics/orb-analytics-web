// ─── Orb Analytics Shared Nav ─────────────────────────────────────

// Sends mobile visitors straight to the platform app store (which opens the
// already-installed app's page or offers the install); desktop still goes
// to novig.com. No custom URL scheme is registered for Novig, so this can't
// deep-link directly into an already-installed app.
window.openNovigLink = function(event) {
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua);
  const isAndroid = /Android/.test(ua);
  if (!isIOS && !isAndroid) return true;
  event.preventDefault();
  const url = isIOS
    ? 'https://apps.apple.com/us/app/novig-prediction-market/id6443958997'
    : 'https://play.google.com/store/apps/details?id=us.novig.app&hl=en-US&pli=1';
  window.open(url, '_blank', 'noopener,noreferrer');
  return false;
};

// No saved choice follows the OS. "light" or "dark" in orb-theme is an override.
function preferredDark() {
  try {
    var stored = localStorage.getItem('orb-theme');
    if (stored === 'dark') return true;
    if (stored === 'light') return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  } catch (e) {
    return false;
  }
}

function applyPreferredTheme() {
  if (document.body) document.body.classList.toggle('dark', preferredDark());
}

function syncThemeButtons() {
  var isDark = document.body.classList.contains('dark');
  var icon = isDark ? '☀️' : '🌙';
  var side = document.getElementById('theme-toggle');
  if (side) side.textContent = isDark ? '☀️ Light Mode' : '🌙 Dark Mode';
  var mobile = document.getElementById('theme-toggle-mobile');
  if (mobile) {
    mobile.textContent = icon;
    mobile.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
  }
}

applyPreferredTheme();
if (window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
    try { if (localStorage.getItem('orb-theme')) return; } catch (e) { return; }
    applyPreferredTheme();
    syncThemeButtons();
  });
}

const SIDEBAR_LINKS = [
  { href: 'predictions.html', label: 'Predictions', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 17 9 11 13 15 21 7"/><polyline points="14 7 21 7 21 14"/></svg>` },
  { href: 'snapshot.html',    label: 'Snapshot Analysis', icon: `<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><rect x="3" y="11" width="4" height="10" rx="1"/><rect x="10" y="3" width="4" height="18" rx="1"/><rect x="17" y="8" width="4" height="13" rx="1"/></svg>` },
  { href: 'stats.html',       label: 'Stats',       icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4h8v5a4 4 0 0 1-8 0V4z"/><path d="M8 5H4v2a3 3 0 0 0 4 3M16 5h4v2a3 3 0 0 1-4 3M12 13v4M8 21h8M9 21c0-2 1-4 3-4s3 2 3 4"/></svg>` },
  { href: 'scoreboard.html',  label: 'Scoreboard',  icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>` },
  { href: 'internal/tracker.html', label: 'Bankroll Portfolio', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16v12H4z"/><path d="M4 11h16"/><path d="M8 15h4"/></svg>` },
  { href: 'packs.html',       label: 'Orb Packs',   icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="4" width="11" height="16" rx="2"/><path d="M5.5 7.5 4.6 7.8a2 2 0 0 0-1.3 2.5l2.4 7.6"/><path d="M14.5 9.5 16.5 12l-2 2.5-2-2.5z"/></svg>` },
  { href: 'about.html',       label: 'About Us',    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none"/></svg>` },
  { href: 'tracker.html',     label: 'Bet Tracker', hidden: true, icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="14" rx="2"/><path d="M2 10h20"/><path d="M6 15h4"/></svg>` },
  { href: 'feed.html',        label: 'Feed',        hidden: true, icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11a9 9 0 0 1 9 9"/><path d="M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1"/></svg>`, soon: true },
  { href: 'settings.html',    label: 'Settings',    hidden: true, icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`, soon: true },
];

function socialLinksHTML() {
  return SOCIAL_LINKS.map(s => `
    <a href="${s.href}" target="_blank" rel="noopener noreferrer" aria-label="${s.label}" title="${s.label}" class="${s.class || ''}">${s.svg}</a>
  `).join('');
}

const SOCIAL_LINKS = [
  { href: 'https://orbanalytics.substack.com/', label: 'Substack', class: 'nav-substack', svg: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22.539 8.242H1.46V5.406h21.08v2.836zM1.46 10.812V24L12 18.11 22.54 24V10.812H1.46zM22.54 0H1.46v2.836h21.08V0z"/></svg>` },
  { href: 'https://www.tiktok.com/@orb.analytics', label: 'TikTok', class: 'nav-tiktok', svg: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.27 6.27 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V8.69a8.18 8.18 0 004.79 1.54V6.79a4.85 4.85 0 01-1.02-.1z"/></svg>` },
  { href: 'https://www.instagram.com/orb.analytics/', label: 'Instagram', class: 'nav-instagram', svg: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2Zm0 1.75A4 4 0 0 0 3.75 7.75v8.5a4 4 0 0 0 4 4h8.5a4 4 0 0 0 4-4v-8.5a4 4 0 0 0-4-4h-8.5Zm9.62 1.31a1.07 1.07 0 1 1 0 2.14 1.07 1.07 0 0 1 0-2.14ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 1.75a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 0 0 0-6.5Z"/></svg>` },
  { href: 'https://www.youtube.com/@OrbAnalyticsLimited', label: 'YouTube', class: 'nav-youtube', svg: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M23.5 7.2a3.05 3.05 0 0 0-2.15-2.16C19.46 4.5 12 4.5 12 4.5s-7.46 0-9.35.54A3.05 3.05 0 0 0 .5 7.2C0 9.12 0 12 0 12s0 2.88.5 4.8a3.05 3.05 0 0 0 2.15 2.16C4.54 19.5 12 19.5 12 19.5s7.46 0 9.35-.54a3.05 3.05 0 0 0 2.15-2.16C24 14.88 24 12 24 12s0-2.88-.5-4.8ZM9.75 15.5v-7L16 12l-6.25 3.5Z"/></svg>` },
  { href: 'https://x.com/OrbPicks', label: 'X', class: 'nav-x', svg: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.748l7.73-8.835L1.254 2.25H8.08l4.253 5.622zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>` },
];

// ── Auth modal ────────────────────────────────────────────────────
function googleButtonHTML(tab) {
  return `
    <button type="button" onclick="handleGoogleSignIn('${tab}')"
      style="width:100%;padding:0.65rem;background:var(--surface);color:var(--text);border:1px solid var(--border);
             border-radius:8px;font-family:var(--font-body);font-size:0.9rem;font-weight:600;cursor:pointer;
             transition:background 0.2s;display:flex;align-items:center;justify-content:center;gap:0.6rem;margin-bottom:1rem"
      onmouseover="this.style.background='var(--hover-tint)'"
      onmouseout="this.style.background='var(--surface)'">
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"/>
        <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"/>
        <path fill="#FBBC05" d="M3.964 10.706A5.41 5.41 0 0 1 3.682 9c0-.592.102-1.17.282-1.706V4.962H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.038l3.007-2.332z"/>
        <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.962L3.964 7.294C4.672 5.167 6.656 3.58 9 3.58z"/>
      </svg>
      Sign in with Google
    </button>
    <div style="display:flex;align-items:center;gap:0.75rem;margin-bottom:1.25rem">
      <div style="flex:1;height:1px;background:var(--border)"></div>
      <span style="font-size:0.75rem;color:var(--gray-500);text-transform:uppercase;letter-spacing:0.05em">or</span>
      <div style="flex:1;height:1px;background:var(--border)"></div>
    </div>
  `;
}

function injectAuthModal() {
  if (document.getElementById('auth-modal')) return;
  const modal = document.createElement('div');
  modal.id = 'auth-modal';
  modal.style.cssText = `
    display:none;position:fixed;inset:0;z-index:1000;
    background:rgba(0,0,0,0.45);backdrop-filter:blur(4px);
    align-items:center;justify-content:center;padding:1rem;
  `;
  modal.innerHTML = `
    <div style="background:var(--surface);border:1px solid var(--border);border-radius:16px;
                padding:2rem;width:100%;max-width:400px;box-shadow:0 20px 60px rgba(0,0,0,0.15);
                position:relative;">
      <button onclick="closeAuthModal()" style="position:absolute;top:1rem;right:1rem;
              background:none;border:none;font-size:1.2rem;cursor:pointer;color:var(--gray-500)">✕</button>

      <!-- Tabs -->
      <div style="display:flex;gap:0;margin-bottom:1.5rem;border-bottom:2px solid var(--border)">
        <button id="auth-tab-signin" onclick="switchAuthTab('signin')"
          style="flex:1;padding:0.6rem;border:none;background:none;font-family:var(--font-body);
                 font-size:0.9rem;font-weight:600;cursor:pointer;color:var(--purple-600);
                 border-bottom:2px solid var(--purple-600);margin-bottom:-2px;transition:all 0.2s">
          Sign In
        </button>
        <button id="auth-tab-signup" onclick="switchAuthTab('signup')"
          style="flex:1;padding:0.6rem;border:none;background:none;font-family:var(--font-body);
                 font-size:0.9rem;font-weight:600;cursor:pointer;color:var(--gray-500);
                 border-bottom:2px solid transparent;margin-bottom:-2px;transition:all 0.2s">
          Create Account
        </button>
      </div>

      <!-- Sign In Form -->
      <div id="auth-form-signin">
        ${googleButtonHTML('signin')}
        <div style="margin-bottom:1rem">
          <label style="font-size:0.78rem;font-weight:600;color:var(--gray-600);
                        text-transform:uppercase;letter-spacing:0.04em;display:block;margin-bottom:0.35rem">Email</label>
          <input id="signin-email" type="email" placeholder="you@example.com"
            style="width:100%;padding:0.65rem 0.9rem;border:1px solid var(--border);border-radius:8px;
                   font-family:var(--font-body);font-size:0.9rem;background:var(--gray-50);
                   color:var(--text);outline:none;transition:border-color 0.2s"
            onfocus="this.style.borderColor='var(--purple-500)'"
            onblur="this.style.borderColor='var(--border)'" />
        </div>
        <div style="margin-bottom:1.25rem">
          <label style="font-size:0.78rem;font-weight:600;color:var(--gray-600);
                        text-transform:uppercase;letter-spacing:0.04em;display:block;margin-bottom:0.35rem">Password</label>
          <input id="signin-password" type="password" placeholder="••••••••"
            style="width:100%;padding:0.65rem 0.9rem;border:1px solid var(--border);border-radius:8px;
                   font-family:var(--font-body);font-size:0.9rem;background:var(--gray-50);
                   color:var(--text);outline:none;transition:border-color 0.2s"
            onfocus="this.style.borderColor='var(--purple-500)'"
            onblur="this.style.borderColor='var(--border)'"
            onkeydown="if(event.key==='Enter')handleSignIn()" />
          <button type="button" onclick="switchAuthTab('reset')" style="background:none;border:none;padding:0.4rem 0;font-family:var(--font-body);font-size:0.85rem;font-weight:600;color:var(--purple-600);cursor:pointer;display:block;margin-left:auto">Forgot password?</button>
        </div>
        <div id="signin-error" style="color:var(--red);font-size:0.82rem;margin-bottom:0.75rem;display:none"></div>
        <button onclick="handleSignIn()"
          style="width:100%;padding:0.7rem;background:var(--purple-600);color:white;border:none;
                 border-radius:8px;font-family:var(--font-body);font-size:0.9rem;font-weight:600;
                 cursor:pointer;transition:background 0.2s"
          onmouseover="this.style.background='var(--purple-500)'"
          onmouseout="this.style.background='var(--purple-600)'">
          Sign In
        </button>
      </div>

      <!-- Forgot password -->
      <div id="auth-form-reset" style="display:none">
        <h2 style="font-family:var(--font-body);font-size:1.05rem;font-weight:700;color:var(--text);margin:0 0 0.4rem">Reset your password</h2>
        <p style="font-size:0.875rem;line-height:1.5;color:var(--gray-600);margin:0 0 1.25rem">Enter your email and we'll send you a link to choose a new one.</p>
        <div style="margin-bottom:1.25rem">
          <label for="reset-email" style="font-size:0.78rem;font-weight:600;color:var(--gray-600);
                        text-transform:uppercase;letter-spacing:0.04em;display:block;margin-bottom:0.35rem">Email</label>
          <input id="reset-email" type="email" autocomplete="email" placeholder="you@example.com"
            style="width:100%;padding:0.65rem 0.9rem;border:1px solid var(--border);border-radius:8px;
                   font-family:var(--font-body);font-size:0.9rem;background:var(--gray-50);
                   color:var(--text);outline:none;transition:border-color 0.2s"
            onfocus="this.style.borderColor='var(--purple-500)'"
            onblur="this.style.borderColor='var(--border)'"
            onkeydown="if(event.key==='Enter')handleResetPassword()" />
        </div>
        <div id="reset-message" role="status" style="font-size:0.85rem;line-height:1.5;margin-bottom:0.75rem;overflow-wrap:anywhere;display:none"></div>
        <button id="reset-send" onclick="handleResetPassword()"
          style="width:100%;padding:0.7rem;background:var(--purple-600);color:white;border:none;
                 border-radius:8px;font-family:var(--font-body);font-size:0.9rem;font-weight:600;
                 cursor:pointer;transition:background 0.2s"
          onmouseover="this.style.background='var(--purple-500)'"
          onmouseout="this.style.background='var(--purple-600)'">
          Send reset link
        </button>
        <button type="button" onclick="switchAuthTab('signin')" style="background:none;border:none;padding:0.4rem 0;font-family:var(--font-body);font-size:0.85rem;font-weight:600;color:var(--purple-600);cursor:pointer;display:block;margin:0.5rem auto 0">Back to sign in</button>
      </div>

      <!-- Sign Up Form -->
      <div id="auth-form-signup" style="display:none">
        ${googleButtonHTML('signup')}
        <div style="margin-bottom:1rem">
          <label style="font-size:0.78rem;font-weight:600;color:var(--gray-600);
                        text-transform:uppercase;letter-spacing:0.04em;display:block;margin-bottom:0.35rem">Email</label>
          <input id="signup-email" type="email" placeholder="you@example.com"
            style="width:100%;padding:0.65rem 0.9rem;border:1px solid var(--border);border-radius:8px;
                   font-family:var(--font-body);font-size:0.9rem;background:var(--gray-50);
                   color:var(--text);outline:none;transition:border-color 0.2s"
            onfocus="this.style.borderColor='var(--purple-500)'"
            onblur="this.style.borderColor='var(--border)'" />
        </div>
        <div style="margin-bottom:1rem">
          <label style="font-size:0.78rem;font-weight:600;color:var(--gray-600);
                        text-transform:uppercase;letter-spacing:0.04em;display:block;margin-bottom:0.35rem">Password</label>
          <input id="signup-password" type="password" placeholder="Min. 6 characters"
            style="width:100%;padding:0.65rem 0.9rem;border:1px solid var(--border);border-radius:8px;
                   font-family:var(--font-body);font-size:0.9rem;background:var(--gray-50);
                   color:var(--text);outline:none;transition:border-color 0.2s"
            onfocus="this.style.borderColor='var(--purple-500)'"
            onblur="this.style.borderColor='var(--border)'" />
        </div>
        <div style="margin-bottom:1.25rem">
          <label style="font-size:0.78rem;font-weight:600;color:var(--gray-600);
                        text-transform:uppercase;letter-spacing:0.04em;display:block;margin-bottom:0.35rem">Confirm Password</label>
          <input id="signup-confirm" type="password" placeholder="••••••••"
            style="width:100%;padding:0.65rem 0.9rem;border:1px solid var(--border);border-radius:8px;
                   font-family:var(--font-body);font-size:0.9rem;background:var(--gray-50);
                   color:var(--text);outline:none;transition:border-color 0.2s"
            onfocus="this.style.borderColor='var(--purple-500)'"
            onblur="this.style.borderColor='var(--border)'"
            onkeydown="if(event.key==='Enter')handleSignUp()" />
        </div>
        <div id="signup-error" style="color:var(--red);font-size:0.82rem;margin-bottom:0.75rem;display:none"></div>
        <button onclick="handleSignUp()"
          style="width:100%;padding:0.7rem;background:var(--purple-600);color:white;border:none;
                 border-radius:8px;font-family:var(--font-body);font-size:0.9rem;font-weight:600;
                 cursor:pointer;transition:background 0.2s"
          onmouseover="this.style.background='var(--purple-500)'"
          onmouseout="this.style.background='var(--purple-600)'">
          Create Account
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  modal.addEventListener('click', e => { if (e.target === modal) closeAuthModal(); });
}

// tab: 'signin', 'signup', or 'reset' (forgot password, under the Sign In tab)
function switchAuthTab(tab) {
  ['signin', 'signup', 'reset'].forEach(name => {
    document.getElementById(`auth-form-${name}`).style.display = name === tab ? 'block' : 'none';
  });
  const isSignin = tab !== 'signup';
  document.getElementById('auth-tab-signin').style.color = isSignin ? 'var(--purple-600)' : 'var(--gray-500)';
  document.getElementById('auth-tab-signup').style.color = isSignin ? 'var(--gray-500)' : 'var(--purple-600)';
  document.getElementById('auth-tab-signin').style.borderBottomColor = isSignin ? 'var(--purple-600)' : 'transparent';
  document.getElementById('auth-tab-signup').style.borderBottomColor = isSignin ? 'transparent' : 'var(--purple-600)';
  if (tab === 'reset') {
    document.getElementById('reset-message').style.display = 'none';
    const email = document.getElementById('reset-email');
    email.value = document.getElementById('signin-email').value || email.value;
    email.focus();
  }
}

window.openAuthModal  = function(tab = 'signin') { injectAuthModal(); switchAuthTab(tab); document.getElementById('auth-modal').style.display = 'flex'; };
window.closeAuthModal = function() { document.getElementById('auth-modal').style.display = 'none'; };
window.switchAuthTab  = switchAuthTab;

window.handleSignIn = async function() {
  const email    = document.getElementById('signin-email').value.trim();
  const password = document.getElementById('signin-password').value;
  const errEl    = document.getElementById('signin-error');
  errEl.style.display = 'none';
  if (!email || !password) { errEl.textContent = 'Please fill in all fields.'; errEl.style.display = 'block'; return; }
  try {
    await window.orbSignIn(email, password);
    closeAuthModal();
  } catch(e) {
    errEl.textContent = friendlyError(e.code);
    errEl.style.display = 'block';
  }
};

window.handleSignUp = async function() {
  const email    = document.getElementById('signup-email').value.trim();
  const password = document.getElementById('signup-password').value;
  const confirm  = document.getElementById('signup-confirm').value;
  const errEl    = document.getElementById('signup-error');
  errEl.style.display = 'none';
  if (!email || !password) { errEl.textContent = 'Please fill in all fields.'; errEl.style.display = 'block'; return; }
  if (password !== confirm) { errEl.textContent = 'Passwords do not match.'; errEl.style.display = 'block'; return; }
  if (password.length < 6)  { errEl.textContent = 'Password must be at least 6 characters.'; errEl.style.display = 'block'; return; }
  try {
    await window.orbSignUp(email, password);
    closeAuthModal();
  } catch(e) {
    errEl.textContent = friendlyError(e.code);
    errEl.style.display = 'block';
  }
};

window.handleResetPassword = async function() {
  const email = document.getElementById('reset-email').value.trim();
  const msgEl = document.getElementById('reset-message');
  const btn   = document.getElementById('reset-send');
  const show = (text, ok) => {
    msgEl.textContent = text;
    msgEl.style.color = ok ? 'var(--text)' : 'var(--red)';
    msgEl.style.display = 'block';
  };
  if (!email) { show('Please enter your email.'); return; }
  if (!document.getElementById('reset-email').checkValidity()) { show(friendlyError('auth/invalid-email')); return; }
  btn.disabled = true;
  try {
    await window.orbResetPassword(email).catch(e => {
      if (e.code !== 'auth/user-not-found') throw e; // same answer either way, so this can't reveal who has an account
    });
    show(`If ${email} has an account, a reset link is on its way. It can take a few minutes, so check your spam folder too.`, true);
  } catch(e) {
    show(friendlyError(e.code));
  }
  btn.disabled = false;
};

window.handleGoogleSignIn = async function(tab) {
  const errEl = document.getElementById(tab === 'signup' ? 'signup-error' : 'signin-error');
  errEl.style.display = 'none';
  try {
    await window.orbSignInWithGoogle();
    closeAuthModal();
  } catch(e) {
    if (e.code === 'auth/popup-closed-by-user') return; // user cancelled -- not an error
    errEl.textContent = friendlyError(e.code);
    errEl.style.display = 'block';
  }
};

function friendlyError(code) {
  const map = {
    'auth/email-already-in-use': 'An account with this email already exists.',
    'auth/invalid-email': 'Please enter a valid email address.',
    'auth/weak-password': 'Password must be at least 6 characters.',
    'auth/user-not-found': 'No account found with this email.',
    'auth/wrong-password': 'Incorrect password. Please try again.',
    'auth/invalid-credential': 'Incorrect email or password.',
    'auth/too-many-requests': 'Too many attempts. Please try again later.',
    'auth/account-exists-with-different-credential': 'An account already exists with this email. Please sign in with your original method instead.',
  };
  return map[code] || 'Something went wrong. Please try again.';
}

// Mobile menu is position:fixed, so a sticky nav pushed down by the dev
// banner (or sitting at the top on the live site) has to be measured.
function syncHeaderOffset() {
  var nav = document.getElementById('main-nav');
  if (!nav) return;
  var bottom = nav.getBoundingClientRect().bottom; // the menu opens over the odds ticker
  if (!isFinite(bottom)) return;
  document.documentElement.style.setProperty('--header-bottom', Math.max(0, Math.round(bottom)) + 'px');
}

function initHeaderOffset() {
  if (window.__orbHeaderOffset) {
    syncHeaderOffset();
    return;
  }
  window.__orbHeaderOffset = true;
  var raf = 0;
  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      syncHeaderOffset();
    });
  }
  syncHeaderOffset();
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', schedule);
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(schedule);
    var nav = document.getElementById('main-nav');
    if (nav) ro.observe(nav);
    var banner = document.querySelector('.orb-dev-banner');
    if (banner) ro.observe(banner);
  }
  if (window.MutationObserver && document.body) {
    new MutationObserver(schedule).observe(document.body, { childList: true });
  }
}

// Right-edge fade on rows that can still scroll. Class lives in the markup;
// the fade itself is mobile-only CSS.
function initScrollHints() {
  if (window.__orbScrollHints) return;
  window.__orbScrollHints = true;
  var raf = 0;
  function update(el) {
    if (!el || !el.isConnected) return;
    var overflow = el.scrollWidth > el.clientWidth + 1;
    var atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
    el.classList.toggle('can-scroll', overflow && !atEnd);
  }
  function scan() {
    document.querySelectorAll('.scroll-hint').forEach(update);
  }
  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      scan();
    });
  }
  document.addEventListener('scroll', function (e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains('scroll-hint')) update(t);
  }, true);
  document.addEventListener('click', schedule);
  window.addEventListener('resize', schedule);
  if (window.MutationObserver && document.body) {
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  }
  schedule();
}

// ── Build nav ─────────────────────────────────────────────────────
function buildNav(activePage = '', root = '') {
  applyPreferredTheme();
  const asset = function (path) { return root + path; };

  const topNav = document.getElementById('main-nav');
  if (topNav) {
    topNav.innerHTML = `
      <button type="button" class="sidebar-toggle nav-menu-toggle" id="sidebar-toggle" aria-label="Open menu" title="Menu">
        <svg viewBox="0 0 24 24"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
      </button>
      <a class="nav-wordmark" href="${asset('index.html')}" aria-label="Orb Analytics Home">
        <span class="nav-logo-text">Orbanalytics<span class="nav-logo-accent">.limited</span></span>
      </a>
      <a href="${asset('index.html')}" aria-label="Orb Analytics Home" class="nav-orb-center">
        <img class="nav-logo-mark" src="${asset('assets/logo.png')}" srcset="${asset('assets/logo.png')} 1x, ${asset('assets/landing/logo-original.png')} 2x" width="400" height="400" alt="" decoding="async" />
      </a>
      <div class="nav-end">
        <div class="nav-social scroll-hint">
          ${socialLinksHTML()}
        </div>
        <button type="button" class="theme-toggle nav-theme-toggle" id="theme-toggle-mobile" onclick="toggleTheme()" title="Toggle theme" aria-label="Toggle theme">${document.body.classList.contains('dark') ? '☀️' : '🌙'}</button>
      </div>
    `;
  }

  const landingSocial = document.getElementById('landing-social');
  if (landingSocial) landingSocial.innerHTML = socialLinksHTML();

  const sidebar = document.getElementById('sidebar');
  if (sidebar) {
    sidebar.innerHTML = `
      <div class="sidebar-inner">
        <nav class="sidebar-nav">
          ${SIDEBAR_LINKS.filter(item => !item.hidden).map(item => `
            <a href="${item.soon ? '#' : asset(item.href)}"
               class="sidebar-link${activePage === item.href ? ' active' : ''}${item.soon ? ' soon' : ''}"
               title="${item.label}">
              <span class="sidebar-icon">${item.icon}</span>
              <span class="sidebar-label">${item.label}${item.soon ? '<span class="sidebar-soon">Soon</span>' : ''}</span>
            </a>
          `).join('')}
        </nav>
        <div class="sidebar-footer">
          <!-- Auth section -->
          <div id="sidebar-auth">
            <div id="sidebar-signed-out" class="sidebar-auth-group" style="display:none">
              <button class="sidebar-btn sidebar-btn--primary" onclick="openAuthModal('signin')">Sign In</button>
              <button class="sidebar-btn sidebar-btn--ghost" onclick="openAuthModal('signup')">Create Account</button>
            </div>
            <div id="sidebar-signed-in" class="sidebar-auth-group" style="display:none">
              <div class="sidebar-account">
                <div class="sidebar-avatar" id="sidebar-avatar"></div>
                <div class="sidebar-account-text">
                  <div class="sidebar-account-name" id="sidebar-account-name"></div>
                  <div class="sidebar-account-email" id="sidebar-user-email"></div>
                </div>
              </div>
              <button class="sidebar-btn sidebar-btn--danger" onclick="handleSignOut()">Sign Out</button>
            </div>
          </div>
          <button class="sidebar-btn" id="theme-toggle" onclick="toggleTheme()" title="Toggle theme">
            ${document.body.classList.contains('dark') ? '☀️ Light Mode' : '🌙 Dark Mode'}
          </button>
        </div>
      </div>
    `;

    // Show the signed-out CTA by default. Pages that wire up Firebase auth
    // call updateAuthUI again once the auth state resolves; pages that don't
    // (e.g. About Us) still get the Sign In / Create Account buttons.
    if (window.updateAuthUI) window.updateAuthUI(window.currentUser || null);
  }

  buildDisclaimer();
  buildSocialGradient();
  buildFooterSocial();
  buildPartnerLabels();
  syncThemeButtons();
  initHeaderOffset();
  initScrollHints();

  const toggle = document.getElementById('sidebar-toggle');
  if (toggle) {
    toggle.addEventListener('click', () => {
      syncHeaderOffset();
      document.getElementById('sidebar').classList.toggle('open');
      document.getElementById('sidebar-overlay').classList.toggle('open');
    });
  }
  const overlay = document.getElementById('sidebar-overlay');
  if (overlay) {
    overlay.addEventListener('click', () => {
      document.getElementById('sidebar').classList.remove('open');
      overlay.classList.remove('open');
    });
  }
}

// ── Build site-wide disclaimer ──────────────────────────────────────
// Wording lives here only. Pages with a side-by-side footer put it in
// #footer-disclaimer; every other page keeps the full-width blocks.
const DISCLAIMER_PARAGRAPHS = [
  'The information provided on this website is for informational purposes only. It is not intended to be gambling or financial advice, and should not be relied upon as such. We are not responsible for any actions or decisions taken by readers based on the information provided on this website.',
  'The picks and predictions provided on this website are based on our own research and analysis, and are intended to be used for entertainment and informational purposes only. We do not guarantee the accuracy or completeness of the information provided, and we are not responsible for any losses or damages incurred as a result of using this information for gambling or other purposes.',
  'By accessing and using this website, you acknowledge and agree to the terms of this disclaimer, and you assume all risks and liabilities associated with your use of the information provided on this website.'
];

function disclaimerBodyHTML() {
  const paragraphs = DISCLAIMER_PARAGRAPHS.map(text => `<p>${text}</p>`).join('');
  return `
    <div class="disclaimer-label">Disclaimer</div>
    <div class="disclaimer-text">${paragraphs}</div>
    <p class="partner-disclosure-text">${PARTNER_DISCLOSURE_HTML}</p>
  `;
}

function buildDisclaimer() {
  const slot = document.getElementById('footer-disclaimer');
  if (slot) {
    slot.innerHTML = disclaimerBodyHTML();
    return;
  }
  const el = document.getElementById('site-disclaimer');
  if (!el) return;
  el.innerHTML = `
    <div class="disclaimer-block">
      <div class="disclaimer-label">Disclaimer</div>
      <div class="disclaimer-text">
        ${DISCLAIMER_PARAGRAPHS.map(text => `<p>${text}</p>`).join('')}
      </div>
    </div>
    <div class="disclaimer-block partner-disclosure">
      <p class="partner-disclosure-text">${PARTNER_DISCLOSURE_HTML}</p>
    </div>
  `;
}

// Instagram's gradient, used as its icon's fill in css/style.css. It sits on
// the body because a hidden social row could take the gradient down with it.
function buildSocialGradient() {
  if (document.getElementById('social-defs')) return;
  document.body.insertAdjacentHTML('beforeend', `
    <svg id="social-defs" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
      <linearGradient id="instagram-gradient" x1="0" y1="1" x2="1" y2="0">
        <stop offset="0" stop-color="#FEC053"/><stop offset="0.35" stop-color="#F2203E"/>
        <stop offset="0.65" stop-color="#B729A8"/><stop offset="1" stop-color="#5342D6"/>
      </linearGradient>
    </defs></svg>`);
}

// ── Social links at the bottom of every page (phones) ───────────────
// The phone top bar has no room for them, and the desktop bar already shows
// them, so css/style.css displays this row on phones only.
function buildFooterSocial() {
  if (document.getElementById('footer-social')) return;
  const el = document.createElement('nav');
  el.id = 'footer-social';
  el.className = 'nav-social footer-social';
  el.setAttribute('aria-label', 'Social');
  el.innerHTML = socialLinksHTML();

  const footer = document.querySelector('footer.footer');
  if (footer) { footer.prepend(el); return; }
  const last = document.querySelector('.email-signup') || document.getElementById('site-disclaimer');
  if (last) { last.after(el); return; }
  const main = document.querySelector('.sidebar-content main') || document.querySelector('.sidebar-content');
  if (main) main.append(el);
}

// ── Novig paid-partnership disclosure ───────────────────────────────
// All partnership wording lives here. The site-wide disclosure renders
// below the disclaimer (above); the short inline label fills every
// [data-partner-label] element, placed next to picks, odds, and the
// Novig promo on each page.
const PARTNER_LABEL_TEXT = 'Paid partner: Novig';
const PARTNER_DISCLOSURE_HTML = '<strong>Paid partnership:</strong> Orb Analytics has a paid partnership with Novig. We may receive compensation when you sign up for or use Novig through our links. Our model\'s picks are generated independently by our own model.';

function buildPartnerLabels() {
  document.querySelectorAll('[data-partner-label]').forEach(el => {
    el.classList.add('partner-label');
    el.textContent = PARTNER_LABEL_TEXT;
  });
}

window.buildNav = buildNav;

// ── Update sidebar auth state ─────────────────────────────────────
window.updateAuthUI = function(user) {
  const signedOut = document.getElementById('sidebar-signed-out');
  const signedIn  = document.getElementById('sidebar-signed-in');
  if (!signedOut || !signedIn) return;

  if (!user) {
    signedOut.style.display = 'flex';
    signedIn.style.display  = 'none';
    return;
  }

  signedOut.style.display = 'none';
  signedIn.style.display  = 'flex';

  const name  = (user.displayName || '').trim();
  const email = user.email || '';
  const photo = user.photoURL || '';
  const initial = ((name || email || '?').match(/[a-z0-9]/i) || ['?'])[0];

  const avatarEl = document.getElementById('sidebar-avatar');
  const nameEl   = document.getElementById('sidebar-account-name');
  const emailEl  = document.getElementById('sidebar-user-email');

  if (avatarEl) {
    avatarEl.innerHTML = photo
      ? `<img src="${photo}" alt="" referrerpolicy="no-referrer" onerror="this.parentNode.textContent='${initial}'">`
      : initial;
  }
  if (nameEl)  { nameEl.textContent = name; nameEl.hidden = !name; }
  if (emailEl) emailEl.textContent = email;
};

window.handleSignOut = async function() {
  // Inject confirmation modal if not already there
  if (!document.getElementById('signout-modal')) {
    const m = document.createElement('div');
    m.id = 'signout-modal';
    m.style.cssText = `
      display:none;position:fixed;inset:0;z-index:1001;
      background:rgba(0,0,0,0.45);backdrop-filter:blur(4px);
      align-items:center;justify-content:center;padding:1rem;
    `;
    m.innerHTML = `
      <div style="background:var(--surface);border:1px solid var(--border);border-radius:16px;
                  padding:2rem;width:100%;max-width:340px;box-shadow:0 20px 60px rgba(0,0,0,0.15);text-align:center">
        <div style="font-size:2rem;margin-bottom:0.75rem">👋</div>
        <div style="font-family:var(--font-display);font-size:1.1rem;font-weight:700;color:var(--text);margin-bottom:0.5rem">Sign out?</div>
        <div style="font-size:0.875rem;color:var(--gray-600);margin-bottom:1.5rem">Your bets are saved and will be here when you come back.</div>
        <div style="display:flex;gap:0.75rem">
          <button onclick="document.getElementById('signout-modal').style.display='none'"
            style="flex:1;padding:0.65rem;background:transparent;color:var(--text);
                   border:1px solid var(--border);border-radius:8px;font-family:var(--font-body);
                   font-size:0.875rem;font-weight:600;cursor:pointer;transition:all 0.2s"
            onmouseover="this.style.background='var(--gray-100)'"
            onmouseout="this.style.background='transparent'">Cancel</button>
          <button onclick="confirmSignOut()"
            style="flex:1;padding:0.65rem;background:var(--red);color:white;
                   border:none;border-radius:8px;font-family:var(--font-body);
                   font-size:0.875rem;font-weight:600;cursor:pointer;transition:opacity 0.2s"
            onmouseover="this.style.opacity='0.85'"
            onmouseout="this.style.opacity='1'">Sign Out</button>
        </div>
      </div>
    `;
    document.body.appendChild(m);
    m.addEventListener('click', e => { if (e.target === m) m.style.display = 'none'; });
  }
  document.getElementById('signout-modal').style.display = 'flex';
};

window.confirmSignOut = async function() {
  document.getElementById('signout-modal').style.display = 'none';
  let attempts = 0;
  while (!window.orbSignOut && attempts < 20) {
    await new Promise(r => setTimeout(r, 100));
    attempts++;
  }
  if (window.orbSignOut) {
    await window.orbSignOut();
  } else {
    console.error('orbSignOut not available');
  }
};

// ── Gate game clickthroughs behind sign-up ─────────────────────────
// Firebase reports the sign-in state shortly after load (window.currentUser
// is undefined until then). A click before that waits for it, up to 3s,
// rather than showing a signed-in user the sign-up popup.
window.goToGame = function(url) {
  const decide = () => {
    if (window.currentUser) location.href = url;
    else window.openAuthModal('signup');
  };
  if (window.currentUser !== undefined) return decide();
  const started = Date.now();
  const timer = setInterval(() => {
    if (window.currentUser !== undefined || Date.now() - started > 3000) {
      clearInterval(timer);
      decide();
    }
  }, 100);
};

// ── Theme ─────────────────────────────────────────────────────────
function toggleTheme() {
  const isDark = document.body.classList.toggle('dark');
  localStorage.setItem('orb-theme', isDark ? 'dark' : 'light');
  syncThemeButtons();
}

window.toggleTheme = toggleTheme;