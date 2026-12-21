// Pick card header row: [market/week pill] [status or start-time pill] [Log Pick].
// Shared by the MLB cards (inline in index.html and predictions.html), the NFL
// cards (js/nfl-picks.js) and the NBA cards (js/nba-picks.js). The styles are
// next to .pick-card in both pages. Uses the page's fmtGameTime().

// Shortens ESPN's status text so it fits the header next to the other pills:
//   "4:35 - 4th Quarter" -> "Q4 · 4:35"     "Halftime"       -> "HALF"
//   "2:10 - 2nd OT"      -> "2OT · 2:10"    "End of 3rd Quarter" -> "End Q3"
//   "12:34 - 1st Half"   -> "H1 · 12:34"    (men's college basketball)
//   "Bottom 7th"         -> "B7"            "Middle 5th"     -> "Mid 5"
//   "Rain Delay, Top 3rd" -> "Delay · T3"
// "End of 3rd" is an inning in baseball and a quarter elsewhere, so sport decides.
// Anything else ("Final", "Final/OT", "Postponed", ...) is returned unchanged.
function shortGameStatus(detail, sport) {
  const text = String(detail ?? '').trim();

  const delay = /^(?:rain |weather )?delay(?:ed)?\b[\s,:-]*(.*)$/i.exec(text);
  if (delay) return delay[1] ? `Delay · ${shortGameStatus(delay[1], sport)}` : 'Delay';

  if (/^half(?:[ -]?time)?$/i.test(text)) return 'HALF';

  const inning = sport === 'MLB' && /^(top|bottom|bot|middle|mid|end)(?: of)?(?: the)? (\d+)(?:st|nd|rd|th)(?: inning)?$/i.exec(text);
  if (inning) {
    const half = { top: 'T', bot: 'B', mid: 'Mid ', end: 'End ' }[inning[1].slice(0, 3).toLowerCase()];
    return half + inning[2];
  }

  const timed = /^(?:([\d:.]+)\s*-\s*|(end)(?: of)?(?: the)? )?(.+)$/i.exec(text);
  const period = timed && shortPeriod(timed[3]);
  if (!period) return text;
  if (timed[1]) return `${period} · ${timed[1]}`;
  return timed[2] ? `End ${period}` : period;
}

// "4th Quarter" / "4th" -> "Q4", "1st Half" -> "H1", "OT" -> "OT", "2nd OT" / "2OT" -> "2OT"; null if not a period.
function shortPeriod(text) {
  const ot = /^(?:(\d+)(?:st|nd|rd|th)?\s*)?(?:ot|overtime)$/i.exec(text);
  if (ot) return Number(ot[1]) > 1 ? `${ot[1]}OT` : 'OT';
  const reg = /^(\d)(?:st|nd|rd|th)(?: (quarter|half))?$/i.exec(text);
  if (!reg) return null;
  return (/half/i.test(reg[2] || '') ? 'H' : 'Q') + reg[1];
}

// Text with a shorter form for narrow cards; the @container rules next to
// .pick-card in both pages pick which one shows.
function cardText(full, short) {
  return `<span class="card-full">${full}</span>${short ? `<span class="card-short">${short}</span>` : ''}`;
}

// sport, team, odds: what Log Pick records.
// tag: left pill text ("SPREAD", "WEEK 15"), usually from cardText(). A card without one (MLB) shows "Upcoming" until the game starts.
// li:  live info for the pick (isLive, isFinal, statusText, startTime), or null when no ESPN game matched.
function pickCardHeaderHTML({ sport, team, odds, tag = '', li }) {
  const started = !!(li && (li.isLive || li.isFinal));
  const time    = !started && li?.startTime ? fmtGameTime(li.startTime) : '';
  const pill    = (cls, text, dot = '') => `<span class="badge ${cls}">${dot}<span class="badge-text">${text}</span></span>`;
  return `<div class="pick-card-header${time ? ' has-time' : ''}">
        <div class="pick-card-status">
          ${tag ? pill('badge-final', tag) : ''}
          ${started ? pill(li.isLive ? 'badge-live' : 'badge-final', shortGameStatus(li.statusText, sport), li.isLive ? '<span class="live-dot"></span>' : '') : ''}
          ${!started && sport === 'MLB' ? pill('badge-final', cardText('Upcoming', 'Pre')) : ''}
        </div>
        ${time ? `<div class="pick-card-start-time">${pill('badge-final', time)}</div>` : ''}
        <button class="log-pick-btn" aria-label="Log Pick" title="Log Pick" onclick="event.stopPropagation(); logPick('${team}','${sport}',${odds})">＋<span class="log-pick-label"> Log Pick</span></button>
      </div>`;
}

if (typeof module !== 'undefined') module.exports = { shortGameStatus, cardText, pickCardHeaderHTML };
