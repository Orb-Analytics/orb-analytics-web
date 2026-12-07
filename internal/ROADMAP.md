# Model book — later

The page now has daily or weekly closes, eight tiles beside the chart, a card per model, filter chips, a sample latency median, and NBA closing-line value from the live `clv` field.

Still waiting:

- A custom date range beside the presets
- Win rate and units drawdown as their own tiles (win rate is a line under Record)
- The full blotter on by default. Model line, edge, close, CLV, full Kelly, and running book stay on the row expand
- Latency broken out by sport
- CLV for NFL and MLB. NBA uses the live `clv` field, in spread points
- Firebase Auth gate, so the page is staff-only. A static file with `noindex` is not private
- Live Novig fill import, replacing the sample fills in `tracker-data.js`
- Real signal and placement timestamps

Stakes and P&L already follow `STAKE_POLICY` (1.5% of bankroll, posted American line). Until the Novig import exists, paste real fills in `EXECUTION_OVERRIDES` in `tracker-data.js`. Do not write into `data/`.
