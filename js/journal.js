// Pure helpers for the top band and the left rail. No DOM here, so they are unit-tested.
import { cityOf, GROUPS, TODO_GROUPS, BOOKING, MEALS } from './model.js';
import { formatLong, formatShort, weekdayShort, addDays } from './dates.js';
import { safeUrl, linkKind } from './safe.js';

export const cityName = (trip, id) => cityOf(trip, id)?.name || id || '';
const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

export const titleWords = (trip) => {
  if (!trip) return ['HANAMI'];
  const { title, start } = trip.trip;
  const name = typeof title === 'string' || typeof title === 'number' ? String(title).trim() : '';
  return [...(name || 'Japan').toUpperCase().split(/\s+/), typeof start === 'string' ? start.slice(0, 4) : ''].filter(Boolean);
};

export const datesLine = (trip) => {
  const { start, end } = trip?.trip || {};
  return start && end ? `${formatLong(start)} — ${formatLong(end)}` : '';
};

export const dayGroups = (trip) => {
  const groups = [];
  trip.days.forEach((day, i) => {
    let g = groups[groups.length - 1];
    if (!g || g.city !== day.city) {
      g = { city: day.city, name: cityName(trip, day.city), days: [] };
      groups.push(g);
    }
    g.days.push({ date: day.date, n: i + 1, weekday: weekdayShort(day.date), dom: Number(day.date.slice(8, 10)) });
  });
  return groups;
};

export const daySubtitle = (trip, day) => {
  const city = cityName(trip, day.city);
  const title = typeof day.title === 'string' ? day.title.trim() : '';
  const route = day.from ? `${cityName(trip, day.from)} → ${city}` : '';
  return [title && !same(title, city) ? title : '', route].filter(Boolean).join(' · ');
};

// ideas is the list the tab shows: the Ideas tab leaves food out, the Food tab shows only food.
export const ideaFilters = (trip, ideas = trip.ideas) => {
  return [
    { value: 'all', label: 'All', count: ideas.length },
    ...trip.cities.map((c) => ({ value: c.id, label: c.name, count: ideas.filter((i) => i.city === c.id).length })),
  ];
};

export const TODO_LABELS = { decide: 'Decide', book: 'Book', find: 'Find', admin: 'Admin' };

export const todoSummary = (trip) => ({
  done: trip.todos.filter((t) => t.done).length,
  total: trip.todos.length,
  groups: TODO_GROUPS
    .map((g) => {
      const items = trip.todos.filter((t) => t.group === g);
      return { id: g, label: TODO_LABELS[g], done: items.filter((t) => t.done).length, total: items.length };
    })
    .filter((g) => g.total > 0),
});

const GROUP_CITY = { 'tokyo-last': 'tokyo' };

export const stayGroupLabel = (trip, group) => {
  const name = cityName(trip, GROUP_CITY[group] || group);
  return GROUP_CITY[group] ? `Last night, ${name}` : name;
};

export const stayMapUrl = (trip, stay) => {
  const name = String(stay?.name ?? '').trim();
  if (!name) return null;
  const city = cityName(trip, GROUP_CITY[stay.group] || stay.group);
  const area = String(stay.area ?? '').trim();
  const query = [name, name.toLowerCase().includes(area.toLowerCase()) ? '' : area, city, 'Japan'].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
};

const stayForNight = (trip, group, date) => {
  const inGroup = trip.stays.filter((s) => s.group === group);
  const listed = (s) => Array.isArray(s.nights) && s.nights.length > 0;
  const booked = inGroup.filter((s) => s.status === 'booked');
  const picked = inGroup.filter((s) => s.status === 'picked');
  return booked.find((s) => listed(s) && s.nights.includes(date))
    || (booked.filter((s) => !listed(s)).length === 1 && booked.find((s) => !listed(s)))
    || picked.find((s) => listed(s) && s.nights.includes(date))
    || (picked.filter((s) => !listed(s)).length === 1 && picked.find((s) => !listed(s)))
    || null;
};

const stayNote = (trip, group) => {
  const inGroup = trip.stays.filter((s) => s.group === group);
  if (inGroup.some((s) => s.status === 'booked')) {
    const nights = trip.days.filter((d) => d.sleep === group);
    const covered = nights.filter((d) => stayForNight(trip, group, d.date)?.status === 'booked').length;
    return covered < nights.length ? 'Part booked' : 'Booked';
  }
  if (inGroup.some((s) => s.status === 'picked')) return 'Picked';
  const options = inGroup.filter((s) => s.status === 'option').length;
  return options ? `${options} option${options === 1 ? '' : 's'}` : 'To find';
};

// Same group filter as the Stays view, so every rail link has a section to land on.
export const stayGroupsShown = (trip) => GROUPS.filter((g) => trip.days.some((d) => d.sleep === g) || trip.stays.some((s) => s.group === g));

// "Good to know" cards for one tab: a note with tab "food" shows at the top of Food; any other note shows under Stays.
export const notesFor = (trip, tab) => trip.notes.filter((n) => (n.tab === 'food' ? 'food' : 'stays') === tab);

export const stayIndex = (trip) => [
  trip.flights.length > 0 && { id: 'flights', label: 'Flights', note: `${trip.flights.length} flight${trip.flights.length === 1 ? '' : 's'}` },
  ...stayGroupsShown(trip).map((g) => ({ id: g, label: stayGroupLabel(trip, g), note: stayNote(trip, g) })),
  notesFor(trip, 'stays').length > 0 && { id: 'notes', label: 'Good to know', note: '' },
].filter(Boolean);

// Night-by-night "where we sleep" strip for the top of Stays. Each night takes the booked hotel that lists it in
// `nights`, else the group's only booked hotel without `nights`, else its picked one; runs of the same hotel merge.
const nightRange = (from, to) => {
  const a = formatShort(from).split(' ');
  const b = formatShort(to).split(' ');
  return a[1] === b[1] ? `${a[0]}–${b[0]} ${b[1]}` : `${a.join(' ')} – ${b.join(' ')}`;
};
const shortStayName = (name) => String(name ?? '').replace(/\s*\([^)]*\)\s*$/, '').trim() || String(name ?? '');

export const stayTimeline = (trip) => {
  const runs = [];
  for (const day of trip.days) {
    if (!day.sleep) continue;
    const stay = stayForNight(trip, day.sleep, day.date);
    const key = stay ? stay.id : `group:${day.sleep}`;
    const last = runs[runs.length - 1];
    if (last && last.key === key && addDays(last.dates[last.dates.length - 1], 1) === day.date) {
      last.dates.push(day.date);
      continue;
    }
    runs.push({ key, group: day.sleep, stay, dates: [day.date] });
  }
  return runs.map(({ key, group, stay, dates }) => {
    const from = dates[0];
    const to = addDays(dates[dates.length - 1], 1);
    const options = trip.stays.filter((s) => s.group === group && s.status === 'option').length;
    return {
      key,
      group,
      stayId: stay?.id || null,
      name: stay ? shortStayName(stay.name) : stayGroupLabel(trip, group),
      place: stayGroupLabel(trip, group),
      status: stay ? stay.status : 'open',
      note: stay ? (stay.status === 'booked' ? 'Booked' : 'Picked') : options ? `Not booked · ${options} option${options === 1 ? '' : 's'}` : 'Not booked',
      from,
      to,
      nights: dates.length,
      range: nightRange(from, to),
    };
  });
};

/* ---------- food ---------- */

export const isFood = (idea) => idea.kind === 'food';
const bookingOf = (idea) => (BOOKING.includes(idea.booking) ? idea.booking : null);

// The place's own Maps link, else a Maps link pasted as its main link, else a Maps search for its name and city.
export const foodMapUrl = (trip, idea) => {
  const own = safeUrl(idea.maps);
  if (own) return { href: own, search: false };
  const main = safeUrl(idea.url);
  if (main && linkKind(main) === 'maps') return { href: main, search: false };
  const name = String(idea.title ?? '').trim();
  if (!name) return null;
  const query = [name, cityName(trip, idea.city), 'Japan'].filter(Boolean).join(', ');
  return { href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`, search: true };
};

// What the "When to book" column says. tone: overdue, soon, set, todo, done or none.
export const bookWhen = (idea, today) => {
  const booking = bookingOf(idea);
  if (booking === 'booked') return { text: 'Booked', tone: 'done' };
  if (booking === 'walk-in') return { text: 'No need', tone: 'none' };
  const on = typeof idea.bookOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(idea.bookOn) ? idea.bookOn : null;
  if (!on) return booking === 'to-book' ? { text: 'Pick a date', tone: 'todo' } : { text: '', tone: 'none' };
  if (on < today) return { text: `Book now (from ${formatShort(on)})`, tone: 'overdue' };
  if (on === today) return { text: 'Book today', tone: 'overdue' };
  if (on <= addDays(today, 14)) return { text: `Book ${formatShort(on)}`, tone: 'soon' };
  return { text: `Book ${formatShort(on)}`, tone: 'set' };
};

// To book first (soonest date first, undated after), then not sure, then walk-ins, then booked.
const BOOKING_RANK = { 'to-book': 0, null: 1, 'walk-in': 2, booked: 3 };
export const foodOrder = (list) => list
  .map((idea, i) => ({ idea, i }))
  .sort((a, b) => BOOKING_RANK[bookingOf(a.idea)] - BOOKING_RANK[bookingOf(b.idea)]
    || (a.idea.bookOn || '9999').localeCompare(b.idea.bookOn || '9999')
    || b.i - a.i)
  .map((x) => x.idea);

// The "To book" list: places still to book. Ranked ones first in your order (bookRank 1, 2, 3…),
// then the unranked ones by booking date. Ranks are only an order: gaps and ties are fine.
const rankOf = (idea) => (Number.isInteger(idea.bookRank) && idea.bookRank > 0 ? idea.bookRank : null);
export const bookingQueue = (list) => {
  const todo = list.filter((i) => bookingOf(i) === 'to-book');
  return {
    ranked: todo.filter((i) => rankOf(i) !== null).sort((a, b) => rankOf(a) - rankOf(b)),
    unranked: foodOrder(todo.filter((i) => rankOf(i) === null)),
  };
};

// The "Booked & must-go" list: everything booked, plus places marked mustGo. Not-yet-booked ones first,
// booked ones last; each group by its first date (booked date, else first target), undated last.
export const isMustGo = (idea) => bookingOf(idea) === 'booked' || idea?.mustGo === true;
// The dates a booked place is booked for: targets whose note starts with "Booked", else all its targets.
export const bookedDates = (idea) => {
  const all = targetsOf(idea);
  const booked = all.filter((t) => /^booked\b/i.test(t.note));
  return booked.length ? booked : all;
};
const firstDate = (idea) => (bookingOf(idea) === 'booked' ? bookedDates(idea) : targetsOf(idea))
  .map((t) => t.date).sort()[0] || '9999';
export const mustGoList = (list) => list
  .filter(isMustGo)
  .map((idea, i) => ({ idea, i }))
  .sort((a, b) => (bookingOf(a.idea) === 'booked' ? 1 : 0) - (bookingOf(b.idea) === 'booked' ? 1 : 0)
    || firstDate(a.idea).localeCompare(firstDate(b.idea))
    || a.i - b.i)
  .map((x) => x.idea);

// The ranked ids after moving one place: up or down a step, to the end ('add'), or out of the order ('remove').
export const reorder = (ids, id, move) => {
  const out = ids.filter((x) => x !== id);
  const at = ids.indexOf(id);
  if (move === 'remove') return out;
  if (move === 'add' || at === -1) return [...out, id];
  const to = Math.max(0, Math.min(out.length, at + (move === 'up' ? -1 : 1)));
  out.splice(to, 0, id);
  return out;
};

// The dates to aim for when booking, first choice first: [{date, meal, time, note}]. Bad entries are skipped.
export const targetsOf = (idea) => (Array.isArray(idea?.targets) ? idea.targets : [])
  .filter((t) => t && typeof t.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.date))
  .map((t) => ({
    date: t.date,
    meal: MEALS.includes(t.meal) ? t.meal : null,
    time: typeof t.time === 'string' ? t.time.trim() : '',
    note: typeof t.note === 'string' ? t.note.trim() : '',
  }));

export const foodSummary = (list) => {
  const n = (b) => list.filter((i) => bookingOf(i) === b).length;
  return [
    `${list.length} place${list.length === 1 ? '' : 's'}`,
    n('to-book') && `${n('to-book')} to book`,
    n('booked') && `${n('booked')} booked`,
  ].filter(Boolean).join(' · ');
};

export const MEAL_LABELS = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };
export const mealsOf = (idea) => (Array.isArray(idea?.meals) ? MEALS.filter((m) => idea.meals.includes(m)) : []);
export const mealsText = (idea) => mealsOf(idea).map((m) => MEAL_LABELS[m]).join(', ');

// A day's food, meal by meal: each planned stop with the food place it came from (if it still exists).
export const dayMeals = (trip, day) => MEALS.map((meal) => ({
  meal,
  label: MEAL_LABELS[meal],
  items: day.plan
    .filter((p) => p.meal === meal)
    .sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'))
    .map((plan) => ({ plan, idea: trip.ideas.find((i) => i.id === plan.ideaId) || null })),
}));

// Food to offer when adding a meal to a day: this city's places for that meal first, then the rest of
// this city's food, then food in other cities. Places already on this day are left out.
export const mealChoices = (trip, day, meal) => {
  const onDay = new Set(day.plan.map((p) => p.ideaId).filter(Boolean));
  const food = trip.ideas.filter((i) => isFood(i) && !onDay.has(i.id));
  const here = food.filter((i) => i.city === day.city);
  return {
    suggested: here.filter((i) => mealsOf(i).includes(meal)),
    city: here.filter((i) => !mealsOf(i).includes(meal)),
    elsewhere: food.filter((i) => i.city !== day.city),
  };
};
