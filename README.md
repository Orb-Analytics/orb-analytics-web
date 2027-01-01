# Orb Analytics Web

The official Orb Analytics platform — live scores, bet tracking, ML predictions, and content.

**Live site:** https://orb-analytics.github.io/orb-analytics-web/

## Pages

| Page | File | Status |
|------|------|--------|
| Home | `index.html` | ✅ Live (landing intro over the predictions home) |
| Scoreboard | `scoreboard.html` | ✅ Live (ESPN API) |
| Stats | `stats.html` | ✅ Live (ESPN API): NFL, NBA and MLB team and player leaders. Opens `team.html` and `player.html`; all three run on `js/stats.js` |
| Bet Tracker | `tracker.html` | ✅ Live (Firebase, sign-in required) |
| Predictions | `predictions.html` | ✅ Live (reads model repos) |
| Settings | `settings.html` | 🚧 Stub |

## Landing page

`index.html` is the predictions home with a full-viewport landing layer fixed on top of it. The predictions layout is sized to the viewport (`100vh` minus the nav), so the intro is an overlay on the same URL rather than a document section above that layout. Entering slides the layer up and the existing nav, sidebar, and predictions UI are already underneath. `predictions.html` is the same predictions UI without the intro.

Entering needs an account. The main button says "Sign up or in" and opens the sign-in modal for signed-out visitors, and "Enter site" for signed-in ones. The modal's "Forgot password?" has Firebase email a reset link. Every other page loads `js/gate.js` in its `<head>`, which sends signed-out visitors here and brings them back to that page after they sign in (`tests/gate.test.js` fails if a new page doesn't). `internal/tracker.html` keeps its own Limited Partner gate. The gate is a door, not a lock: the pick files under `/data` can still be opened directly.

The layer uses the site's brand (DM Sans italic headlines, Inter, purple `#9A29E9`) in light and dark. The top half is one of two views. Under it are the odds ticker, then three panels: Model record (ROI, picks given out, leagues), Upcoming picks (hidden when there are none) and Get access (Enter site, Continue with Google), with the FAQ below. They share one panel style, one tile style and one diamond layer behind all three. Where they don't fit in a row (under 1120px), Get access comes first.

- **Next game up** (there are live picks): the next game with a pick. Each team's side is drawn like an Orb Pack card: from back to front, its logo's exact color (`js/landing/team-colors.js`), the logo faded and cropped, one diamond overlay, a dark wash, its featured player with one holo sheen, and a name plate. The sides meet at a straight line down the middle, with the Orb logo on it, the start time or live score above and the hidden pick below (on phones, both below). Featured players are listed by hand in `js/landing/featured-players.js`, with cutouts in `assets/landing/players/`; a team without one shows its logo. Other games with a pick are small tiles, three at most, then "+N more picks". The pick itself is hidden, but only visually.
- **Dots** (no live picks): one dot for every past pick, win, loss or push, oldest first. The main button opens Model History.

The logo and "Data Driven Predictions" show until all three leagues' picks have loaded, or for 4 seconds. The pick loaders pass their picks and ESPN game info to `window.orbLandingPicks`, and `js/orb-roi-ticker.js` passes the past picks to `window.orbLandingHistory` (both in `js/landing/live-picks.js`). There is one odds ticker: it starts in the intro and moves under the site's top bar on the way in.

Continue with Google signs in through Firebase Auth (`signInWithGoogle` in `js/firebase.js`), the same account the sidebar's sign-in modal uses. `index.html` passes auth changes to the intro through `window.orbLandingAuth`.

Landing files:

- `css/landing.css` (scoped to `.landing-layer`)
- `js/landing/` (`app.js`, `live-picks.js`, `team-colors.js`, `featured-players.js`; `hero.js`, `solid.js` and `mini-orb.js` drew the earlier particle orb and are no longer loaded)
- `assets/landing/players/` (player cutouts) and `assets/landing/diamonds.svg` (the cards' diamond overlay)
- the rest of `assets/landing/` (for the earlier orb, no longer loaded: logo particle data, solid textures, vendored three.js)
- `scripts/landing/` regenerates the logo and solid textures

There is no build step. From the repo root:

```
python3 -m http.server 5173
```

Then open http://localhost:5173.

## Predictions Integration

The predictions page reads `predictions.json` from each model repo:

- **MLB** → `Orb-Analytics/MLB-Model/main/predictions.json`
- **NFL** → `Orb-Analytics/NFL-Model/main/predictions.json`
- **NBA** → `Orb-Analytics/NBA-Model/main/predictions.json`

### predictions.json Schema

```json
{
  "model": "MLB",
  "generated_at": "2026-07-15T08:00:00Z",
  "version": "v2.1",
  "picks": [
    {
      "game_id": "401672345",
      "home_team": "Los Angeles Dodgers",
      "away_team": "San Francisco Giants",
      "pick": "Dodgers ML",
      "confidence": 0.67,
      "line": -155,
      "notes": "Optional analyst note"
    }
  ]
}
```

Commit a file matching this schema to the model repo's `main` branch and it will auto-appear on the predictions page.

## Dev Environment

Changes ship through a `dev` environment before reaching prod:

1. Branch off `dev` for your feature work and open a PR **into `dev`**.
2. Once merged, `.github/workflows/firebase-hosting-dev.yml` deploys `dev`'s code to
   the `orb-analytics-dev` Firebase Hosting site (`orb-analytics-dev.web.app`), with
   `main`'s current `data/` directory always overlaid on top at deploy time — dev
   never carries its own committed data, so there's nothing to merge-conflict with
   `main` later.
3. Test on the dev URL. Every page there carries a visible "DEV SITE" banner and a
   `noindex` header, injected at deploy time only (not present in the repo source),
   and talks to a stubbed-out Firebase SDK so dev never writes to the production
   Firestore/Auth project: sign-in is pretend (any email and password work, no real
   account is made), a password reset sends no email, and bet-saving is disabled.
4. When it's ready, open a PR **from `dev` into `main`**. Merging that is what
   actually ships to production (`firebase-hosting-merge.yml`, unchanged by any of
   this) and to GitHub Pages.

## Tech Stack

- Vanilla HTML/CSS/JS — no build step, deploys instantly to GitHub Pages
- ESPN public API for live scores (no key required)
- Chart.js for bet tracker visualizations
- localStorage for bet data (no backend needed for prototype)
- Google Fonts: Syne (display) + Inter (body) + JetBrains Mono (data)
