# Picks on a Glance LED V2

`worker.js` is a small image server for a Glance LED V2 (64x32). Each address is one screen.

**League tables**, up to five picks at once: `/nfl-1.png`, `/nfl-2.png`, `/nba-1.png`, `/nba-2.png` (and `mlb`).

- **Screen 1:** the pick in its team color, the spread, and the score with the picked team first: green if covering, red if not. Upcoming games show the start time (US Pacific; change `ZONE` in `worker.js`).
- **Screen 2:** the pick, its odds, and the game clock, or the opponent for upcoming games.
- **More than five picks:** live games stay and the others take turns every 4 minutes. **None:** "NO PICKS".

**One pick per screen**, all leagues together: `/1.png` to `/10.png`, with both team logos, the odds, and the start time or live score and clock. NFL games mark who has the ball.

Finished games stay until 18 hours after they started.

Picks come from this site's public `/data/*/predictions.json`, games from ESPN. Live games come first, then upcoming, then finished.

It isn't part of the website. It runs as a Cloudflare Worker because Glance's Private Apps load images over plain `http://`, and our site redirects that to `https://`.

## Setup

1. In the Cloudflare dashboard, create a Worker, replace its code with all of `worker.js`, and deploy.
2. Check it with `curl -sI http://<worker address>/nfl-1.png`: it should say 200 and `image/png`. (Chrome always uses `https://` for `.dev`, so it isn't a fair test.)
3. In the Glance Setup app: Apps > Private Apps > +. Add each address you want with width 64.

For the one-pick screens, add `/1.png` to `/5.png`. With fewer picks, they repeat. For a different number of addresses, set a `SLOTS` variable on the Worker (up to 10).

Any address answers with a picture, so a 404 comes from Cloudflare, not from this code. A brand-new `workers.dev` name can take a few hours to start working; until then browsers show an SSL error.

After changing `worker.js`, paste it into Cloudflare again; nothing deploys it automatically.

`make_logos.py` redraws the team logos inside `worker.js`. Tests: `node tests/glance.test.js`.
