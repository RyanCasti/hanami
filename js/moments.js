// Pure helpers for the small moments: the daily greeting, the look-forward card before the trip, and what's next
// on the day. No DOM here, so they are unit-tested.
import { countdown, addDays } from './dates.js';
import { cityOf } from './model.js';

const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;
export const minutesOf = (time) => {
  const m = typeof time === 'string' && time.trim().match(TIME_RE);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
export const nowMinutes = (now = new Date()) => now.getHours() * 60 + now.getMinutes();

export const inText = (mins) => {
  if (mins < 1) return 'now';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `in ${[h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ')}`;
};

// "Reef Diner — BOOKED (XY12)" reads better without the booked note where a pill or the card says it.
export const plainName = (text) => String(text ?? '').replace(/\s*[—–-]\s*BOOKED\b.*$/, '').trim() || String(text ?? '');

/* ---------- the day itself ---------- */

const ideaOf = (trip, plan) => (plan.ideaId && trip.ideas.find((i) => i.id === plan.ideaId)) || null;

// Everything on a day with a time, in order. At the same time, something booked comes before an option,
// and a plan before the travel line that often says the same thing.
const timedStops = (trip, day) => {
  const plans = day.plan.map((plan) => {
    const idea = ideaOf(trip, plan);
    const booked = idea?.booking === 'booked' || /\bBOOKED\b/.test(plan.text);
    return { key: plan.id, at: minutesOf(plan.time), time: plan.time, name: plainName((plan.meal && idea?.title) || plan.text), plan, idea, rank: booked ? 0 : 1 };
  });
  const travel = day.travel.map((t, i) => ({ key: `travel-${i}`, at: minutesOf(t.time), time: t.time, name: t.text, plan: null, idea: null, rank: 2 }));
  return [...plans, ...travel].filter((s) => s.at !== null).sort((a, b) => a.at - b.at || a.rank - b.rank);
};

// Plans have a start and no end, so a stop counts as "now" for this long, or until the next one starts.
const NOW_FOR = 90;

// now: the stop you're probably at. next: the first one still to start. past: keys of the ones behind you.
// tomorrow: the next day's first timed stop, given only once nothing is left today.
export const nowNext = (trip, date, mins) => {
  const at = trip.days.findIndex((d) => d.date === date);
  if (at === -1) return null;
  const stops = timedStops(trip, trip.days[at]);
  const next = stops.find((s) => s.at > mins) || null;
  const started = stops.filter((s) => s.at <= mins);
  const latest = started.length ? started[started.length - 1].at : null;
  const now = latest !== null && mins - latest < NOW_FOR ? started.find((s) => s.at === latest) : null;
  const past = started.filter((s) => !now || s.at !== latest).map((s) => s.key);
  const after = trip.days[at + 1];
  return { now, next, past, tomorrow: (!next && after && timedStops(trip, after)[0]) || null };
};

/* ---------- before the trip ---------- */

// Booked places and hotels, in trip order: one entry each, on the first day they come up.
export const highlights = (trip) => {
  const seen = new Set();
  const out = [];
  const first = (key) => !seen.has(key) && Boolean(seen.add(key));
  for (const day of trip.days) {
    const plans = day.plan
      .map((plan) => ({ plan, idea: ideaOf(trip, plan) }))
      .sort((a, b) => (minutesOf(a.plan.time) ?? 1440) - (minutesOf(b.plan.time) ?? 1440));
    for (const { idea } of plans) {
      if (idea?.booking !== 'booked' || idea.hidden === true || !first(idea.id)) continue;
      out.push({ id: idea.id, date: day.date, name: idea.title, text: String(idea.summary || idea.note || '').trim(), photo: idea.photo || null, kind: idea.kind, idea });
    }
    const stay = day.sleep && trip.stays.find((s) => s.group === day.sleep && s.status === 'booked' && (!Array.isArray(s.nights) || s.nights.includes(day.date)));
    if (stay && first(stay.id)) {
      // "Booked by …" is admin, not something to look forward to.
      const why = String(stay.why ?? '').split(/(?<=\.)\s+/).filter((s) => !/^booked by\b/i.test(s)).join(' ').trim();
      out.push({ id: stay.id, date: day.date, name: stay.name, text: why || `Where we sleep in ${cityOf(trip, day.city)?.name || 'Japan'}`, photo: null, kind: 'stay', idea: null });
    }
  }
  return out;
};

// One a day, the same on both phones. It counts back through the trip, so the day before you leave shows the
// first thing you'll do.
export const lookForward = (trip, today) => {
  if (!trip.trip.start || !trip.trip.end) return null;
  const c = countdown(trip, today);
  if (c.phase !== 'before') return null;
  const all = highlights(trip);
  return all.length ? all[(c.days - 1) % all.length] : null;
};

/* ---------- greeting ---------- */

const hello = (hour) => (hour >= 4 && hour < 11 ? 'Ohayo' : hour >= 11 && hour < 18 ? 'Konnichiwa' : 'Konbanwa');

export const greeting = (trip, name, today, hour) => {
  const hi = `${hello(hour)}${name ? `, ${name}` : ''}`;
  if (!trip.trip.start || !trip.trip.end) return hi;
  const c = countdown(trip, today);
  if (c.phase === 'before') return `${hi}. ${c.days === 1 ? 'One more sleep' : `${c.days} sleeps to go`}`;
  if (c.phase === 'during') return `${hi}. ${addDays(today, 1) > trip.trip.end ? 'Last day, safe travels' : `Day ${c.day} of ${c.total}`}`;
  return hi;
};
