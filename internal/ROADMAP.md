# Model book — later

v1 is the book-value chart, six tiles, a short bet log, and the open bets.
The rest can wait until the book is in daily use.

- Per-model and per-sport breakdown (ROI, units, bet count)
- Average CLV tile, once closing lines are actually in the files
- Latency summary (median and 90th percentile from signal to placement)
- Sport, model, and result filters, plus a custom date range
- Win rate as its own tile (v1 keeps it as a line under Record)
- Units drawdown next to the dollar drawdown
- A full blotter on by default (model probability, edge, closing line, CLV, full Kelly, running book). v1 keeps those on the row expand.
- Firebase Auth gate, so the page is staff-only. A static file with `noindex` is not private.
- Live Novig fill import, replacing the sample stakes in `tracker-data.js`
- Real signal and placement timestamps

Until that import exists, edit `SAMPLE_POLICY` and `EXECUTION_OVERRIDES` in `tracker-data.js`. Do not write into `data/`.
