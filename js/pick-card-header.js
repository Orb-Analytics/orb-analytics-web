// Pick card header row: market pill (left), status or start-time pill (middle), league pill (right).
// Shared by the MLB cards (inline in index.html and predictions.html), the NFL
// cards (js/nfl-picks.js) and the NBA cards (js/nba-picks.js). The styles are
// next to .pick-card in both pages. Uses the page's fmtGameTime().

// Shortens ESPN's status text so it fits the header next to the other pills:
//   "4:35 - 4th Quarter" -> "Q4 · 4:35"     "Halftime"       -> "HALF"
//   "2:10 - 2nd OT"      -> "2OT · 2:10"    "End of 3rd Quarter" -> "End Q3"
//   "12:34 - 1st Half"   -> "H1 · 12:34"    (men's college basketball)
//   "Bottom 7th"         -> "Bot 7"           "Middle 5th"     -> "Mid 5"
//   "Rain Delay, Top 3rd" -> "Delay"
// "End of 3rd" is an inning in baseball and a quarter elsewhere, so sport decides.
// Anything else ("Final", "Final/OT", "Postponed", ...) is returned unchanged.
function shortGameStatus(detail, sport) {
  const text = String(detail ?? '').trim();

  if (/^(?:rain |weather )?delay(?:ed)?\b/i.test(text)) return 'Delay';

  if (/^half(?:[ -]?time)?$/i.test(text)) return 'HALF';

  const inning = sport === 'MLB' && /^(top|bottom|bot|middle|mid|end)(?: of)?(?: the)? (\d+)(?:st|nd|rd|th)(?: inning)?$/i.exec(text);
  if (inning) {
    const half = { top: 'Top', bot: 'Bot', mid: 'Mid', end: 'End' }[inning[1].slice(0, 3).toLowerCase()];
    return `${half} ${inning[2]}`;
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

// Game day for the start-time pill, in the viewer's time zone: "TODAY", or
// day/month ("28/12") for any other day.
function gameDayText(iso, now = new Date()) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  if (d.toDateString() === now.toDateString()) return 'TODAY';
  return [d.getDate(), d.getMonth() + 1].map(n => String(n).padStart(2, '0')).join('/');
}

// sport: 'NFL', 'NBA' or 'MLB', also the right pill's text.
// tag: left pill text ("SPREAD"), usually from cardText(). MLB has none: it shows "Upcoming", then "ML" (moneyline) once the game starts.
// li:  live info for the pick (isLive, isFinal, statusText, startTime), or null when no ESPN game matched.
function pickCardHeaderHTML({ sport, tag = '', li }) {
  const started = !!(li && (li.isLive || li.isFinal));
  const time    = !started && li?.startTime ? fmtGameTime(li.startTime) : '';
  const day     = time ? gameDayText(li.startTime) : '';
  const pill    = (cls, text, dot = '') => `<span class="badge ${cls}">${dot}<span class="badge-text">${text}</span></span>`;
  const left    = tag || (sport !== 'MLB' ? '' : started ? 'ML' : cardText('Upcoming', 'Pre'));
  const middle  = started
    ? pill(li.isLive ? 'badge-live' : 'badge-final', shortGameStatus(li.statusText, sport), li.isLive ? '<span class="live-dot"></span>' : '')
    : (time ? pill('badge-final', day ? cardText(`${day} · ${time}`, `${day} ${time.replace(' ', '')}`) : time) : '');
  return `<div class="pick-card-header">
        <div class="pick-card-left">${left ? pill('badge-final', left) : ''}</div>
        <div class="pick-card-middle">${middle}</div>
        <div class="pick-card-league">${pill('badge-final', sport)}</div>
      </div>`;
}

if (typeof module !== 'undefined') module.exports = { shortGameStatus, cardText, gameDayText, pickCardHeaderHTML };
