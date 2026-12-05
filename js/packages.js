// Packages: groups of nearby ideas (food and things to do) that fit together, with a rough time for the lot.
// Stored as trip.packages; an idea joins one with `package: "<package id>"`, and a package is
// pencilled onto a day with `day: "YYYY-MM-DD"` (or null). Everything here is pure, so it is tested in node.
import { formatDay } from './dates.js';

const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const WEEKDAY_IDS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const PKG_SLOTS = ['morning', 'afternoon', 'evening', 'day'];
export { WEEKDAY_IDS };

export const weekdayId = (iso) => WEEKDAY_IDS[new Date(`${iso}T00:00:00Z`).getUTCDay()];

export const allPackages = (trip) => list(trip.packages).filter((p) => typeof p.id === 'string' && p.id);

export const packagesOf = (trip, city = 'all') => allPackages(trip).filter((p) => city === 'all' || p.city === city || !p.city);

export const packageById = (trip, id) => allPackages(trip).find((p) => p.id === id) || null;

export const packageOf = (trip, idea) => (idea?.package ? packageById(trip, idea.package) : null);

export const packageIdeas = (trip, pkg) => trip.ideas.filter((i) => i.package === pkg.id);

// Pairs are written once, on either package; both sides show them.
export const pairsFor = (trip, pkg) => {
  const all = allPackages(trip);
  const name = (id) => all.find((p) => p.id === id)?.name;
  const out = [];
  for (const pr of list(pkg.pairs)) if (name(pr.with) && !out.some((o) => o.id === pr.with)) out.push({ id: pr.with, name: name(pr.with), text: pr.text || '' });
  for (const other of all) {
    if (other.id === pkg.id) continue;
    for (const pr of list(other.pairs)) if (pr.with === pkg.id && !out.some((o) => o.id === other.id)) out.push({ id: other.id, name: other.name, text: pr.text || '' });
  }
  return out;
};
export const paired = (trip, a, b) => pairsFor(trip, a).some((p) => p.id === b.id);

// Where each package sits: { id: date | null }, from the file. A draft is the same shape.
export const assignmentOf = (trip) => Object.fromEntries(allPackages(trip).map((p) => [p.id, typeof p.day === 'string' && p.day ? p.day : null]));

export const packagesOn = (trip, assign, date) => {
  const order = { morning: 0, day: 1, afternoon: 2, evening: 3 };
  return allPackages(trip).filter((p) => assign[p.id] === date).sort((a, b) => (order[a.slot] ?? 1.5) - (order[b.slot] ?? 1.5));
};

export const unplaced = (trip, assign) => allPackages(trip).filter((p) => !assign[p.id]);

const hoursOf = (p) => (p.full ? [9, 10] : Array.isArray(p.hours) && p.hours.length === 2 && p.hours.every((n) => typeof n === 'number') ? p.hours : null);
const num = (n) => String(Math.round(n * 10) / 10);
export const hoursText = (p) => {
  if (p.full) return 'Full day';
  const h = hoursOf(p);
  if (!h) return '';
  return h[0] === h[1] ? `${num(h[0])}h` : `${num(h[0])}–${num(h[1])}h`;
};

// How full a day is with these packages on it.
export const dayLoad = (pkgs) => {
  if (!pkgs.length) return null;
  if (pkgs.some((p) => p.full)) return { text: 'Full day', max: 10 };
  const hs = pkgs.map(hoursOf).filter(Boolean);
  if (!hs.length) return null;
  const lo = hs.reduce((s, h) => s + h[0], 0);
  const hi = hs.reduce((s, h) => s + h[1], 0);
  return { text: lo === hi ? `About ${num(lo)} hrs` : `About ${num(lo)}–${num(hi)} hrs`, max: hi };
};

const cityName = (trip, id) => trip.cities.find((c) => c.id === id)?.name || id;

// What happens if `pkg` sits on `date`, given where everything else is.
// Returns { warn: [text], good: [text] }.
export const checkPlacement = (trip, pkg, date, assign) => {
  const warn = [];
  const good = [];
  const day = trip.days.find((d) => d.date === date);
  if (!day) return { warn: ['Not a trip day'], good };
  if (pkg.city && day.city !== pkg.city) warn.push(`You're in ${cityName(trip, day.city)} that day`);
  else if (day.from && pkg.slot !== 'evening') warn.push(`Travel day: coming from ${cityName(trip, day.from)}`);
  if (!day.sleep && day.date === trip.trip?.end) warn.push('Flying home that day');
  const wd = weekdayId(date);
  for (const r of list(pkg.closed)) if (Array.isArray(r.days) && r.days.includes(wd)) warn.push(r.text || `Closed ${wd}`);
  for (const r of list(pkg.onlyOn)) if (Array.isArray(r.dates) && !r.dates.includes(date)) warn.push(r.text || `Only on ${r.dates.map(formatDay).join(' or ')}`);
  const others = packagesOn(trip, { ...assign, [pkg.id]: null }, date);
  for (const o of others) {
    if (paired(trip, pkg, o)) good.push(`Pairs with ${o.name}`);
    else if (pkg.full) warn.push(`${pkg.name} takes the whole day, and ${o.name} is already on it`);
    else if (o.full) warn.push(`${o.name} already takes the whole day`);
    else if (pkg.slot && pkg.slot === o.slot && pkg.slot !== 'day') warn.push(`${o.name} is also ${pkg.slot === 'morning' ? 'a morning' : pkg.slot === 'evening' ? 'an evening' : 'an afternoon'}`);
  }
  const load = dayLoad([...others, pkg]);
  if (load && !pkg.full && !others.some((o) => o.full) && load.max > 10) warn.push(`${load.text} in one day is a lot`);
  return { warn, good };
};

// Every warning on a day, for the board.
export const dayWarnings = (trip, assign, date) => {
  const out = [];
  for (const p of packagesOn(trip, assign, date)) {
    for (const w of checkPlacement(trip, p, date, assign).warn) if (!out.includes(w)) out.push(w);
  }
  // Two packages clash both ways; keep one line per pair.
  return out.filter((w, i) => {
    if (out.slice(0, i).some((x) => sameClash(x, w))) return false;
    const full = w.match(/^(.+) already takes the whole day$/);
    return !(full && out.some((x) => x.startsWith(`${full[1]} takes the whole day`)));
  });
};
const sameClash = (a, b) => {
  const m = (s) => s.match(/^(.+) is also an? \w+$/);
  return Boolean(m(a) && m(b));
};

// Booked things and travel on a day, shown greyed on the board.
const shortText = (s) => {
  const t = String(s || '').split(/ — | - |\. /)[0].replace(/^Tentative:\s*/i, '').trim();
  return t.length > 48 ? `${t.slice(0, 46).trimEnd()}…` : t;
};
export const dayFixed = (trip, day) => {
  const out = [];
  for (const f of list(trip.flights)) {
    if (f.date !== day.date) continue;
    out.push({ time: f.leg === 'home' ? f.dep : f.arr, text: f.leg === 'home' ? `Flight home ${f.flight || ''}`.trim() : `Land ${f.to || ''} ${f.flight || ''}`.replace(/\s+/g, ' ').trim() });
  }
  if (day.from) out.push({ time: null, text: `Travel from ${cityName(trip, day.from)}` });
  for (const p of day.plan || []) {
    const idea = p.ideaId ? trip.ideas.find((i) => i.id === p.ideaId) : null;
    if (idea?.booking === 'booked' || /\bBOOKED\b/.test(p.text)) out.push({ time: p.time || null, text: shortText(p.text) || idea?.title || 'Booked' });
  }
  return out.sort((a, b) => (a.time || '').localeCompare(b.time || ''));
};

// Plan items in the Days tab that point at this package's ideas, by date.
export const planDates = (trip, pkg) => {
  const ids = new Set(packageIdeas(trip, pkg).map((i) => i.id));
  const out = [];
  for (const d of trip.days) {
    const items = (d.plan || []).filter((p) => ids.has(p.ideaId));
    if (items.length) out.push({ date: d.date, items });
  }
  return out;
};

// Days-tab stops that sit on a different day from where the package is pencilled.
export const offDayStops = (trip, pkg, date) => planDates(trip, pkg).filter((x) => x.date !== date);

// What a draft changes, for the banner: [{ pkg, from, to }].
export const draftChanges = (trip, draft) => {
  const now = assignmentOf(trip);
  return allPackages(trip)
    .filter((p) => p.id in draft && (draft[p.id] || null) !== now[p.id])
    .map((p) => ({ pkg: p, from: now[p.id], to: draft[p.id] || null }));
};
