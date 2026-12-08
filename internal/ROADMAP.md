# Model book — later

The page now has daily or weekly closes, eight tiles beside the chart, a card per model, filter chips, a sample latency median, and NBA closing-line value from the live `clv` field.

Still waiting:

- A custom date range beside the presets
- Win rate and units drawdown as their own tiles (win rate is a line under Record)
- The full blotter on by default. Model line, edge, close, CLV, full Kelly, and running book stay on the row expand
- Latency broken out by sport
- CLV for NFL and MLB. NBA uses the live `clv` field, in spread points
- Live trades: built in `firebase-internal.js` (Google sign-in, staff only via `staff/{uid}`, reads `trader_orders`, `trader_status`, `trader_events` written by the trading bot). Goes live once the Firestore rules are deployed and the bot runs the monitor branch. The book data itself is still public; only the trade records are gated
- Hide the whole page behind the login (today only the live trade section is gated)

Stakes and P&L already follow `STAKE_POLICY` (1.5% of bankroll, posted American line). Until the Novig import exists, paste real fills in `EXECUTION_OVERRIDES` in `tracker-data.js`. Do not write into `data/`.
