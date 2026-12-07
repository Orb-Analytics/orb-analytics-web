# Model book — later

The page now has daily or weekly closes, six tiles in two rows, a card per model, filter chips, a latency median, and a sample CLV figure.

Still waiting:

- A custom date range beside the presets
- Win rate and units drawdown as their own tiles (win rate is a line under Record)
- The full blotter on by default. Model line, edge, close, CLV, full Kelly, and running book stay on the row expand
- Latency broken out by sport
- CLV from real closing lines. The figure on the page is sample until `clv` is in the files
- Firebase Auth gate, so the page is staff-only. A static file with `noindex` is not private
- Live Novig fill import, replacing the sample stakes in `tracker-data.js`
- Real signal and placement timestamps

Until that import exists, edit `SAMPLE_POLICY` and `EXECUTION_OVERRIDES` in `tracker-data.js`. Do not write into `data/`.
