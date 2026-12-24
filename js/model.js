export const GROUPS = ['tokyo', 'hakone', 'fuji', 'kyoto', 'tokyo-last'];
export const STATUSES = ['booked', 'picked', 'option', 'ruled-out'];
export const SLOTS = ['morning', 'afternoon', 'evening'];
export const TODO_GROUPS = ['decide', 'book', 'find', 'admin'];
export const KINDS = ['food', 'see', 'shop', 'night', 'stay', 'other'];
// Food only: does this place take bookings, and are we booked? null means not sure yet.
export const BOOKING = ['walk-in', 'to-book', 'booked'];
// Meals a food place suits (an idea's `meals`), and the meal a planned food stop is for (a plan item's `meal`).
export const MEALS = ['breakfast', 'lunch', 'dinner'];
// Each meal also sits in the day slot it falls in, so older code that reads `slot` still makes sense of it.
export const MEAL_SLOT = { breakfast: 'morning', lunch: 'afternoon', dinner: 'evening' };
// Food only: what kind of food a place is (an idea's `cuisine`), in the order the Food tab's filter shows them.
export const CUISINES = [
  { id: 'sushi', label: 'Sushi', emoji: '🍣' },
  { id: 'ramen', label: 'Ramen', emoji: '🍜' },
  { id: 'soba', label: 'Soba & udon', emoji: '🥢' },
  { id: 'tempura', label: 'Tempura', emoji: '🍤' },
  { id: 'tonkatsu', label: 'Tonkatsu', emoji: '🐷' },
  { id: 'yakitori', label: 'Yakitori', emoji: '🍢' },
  { id: 'yakiniku', label: 'Yakiniku', emoji: '🥩' },
  { id: 'curry', label: 'Curry', emoji: '🍛' },
  { id: 'okonomiyaki', label: 'Okonomiyaki', emoji: '🥞' },
  { id: 'bowls', label: 'Rice bowls', emoji: '🍚' },
  { id: 'burgers', label: 'Burgers', emoji: '🍔' },
  { id: 'washoku', label: 'Washoku', emoji: '🍱' },
  { id: 'breakfast', label: 'Breakfast', emoji: '🍳' },
  { id: 'matcha', label: 'Matcha', emoji: '🍵' },
  { id: 'sweets', label: 'Sweets', emoji: '🍰' },
  { id: 'other', label: 'Other', emoji: '🍽️' },
];
export const cuisineOf = (idea) => CUISINES.find((c) => c.id === idea?.cuisine) || null;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const COLLECTIONS = ['people', 'cities', 'days', 'ideas', 'todos', 'shopping', 'flights', 'stays', 'notes'];

export class DataError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DataError';
  }
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v.filter(isObj) : []);
const oneOf = (value, allowed, fallback) => {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : value;
  return allowed.includes(v) ? v : fallback;
};
const str = (v) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const strOrNull = (v) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : null);
const dateOrNull = (v) => (typeof v === 'string' && DATE_RE.test(v) ? v : null);

export const normalize = (raw) => {
  if (!isObj(raw)) throw new DataError('The trip file is not a JSON object.');
  const t = { ...raw };
  for (const key of COLLECTIONS) t[key] = list(raw[key]);
  t.days = t.days.map((d) => ({
    ...d,
    travel: list(d.travel).map((x) => ({ ...x, time: strOrNull(x.time), text: str(x.text) })),
    plan: list(d.plan).map((p) => ({ ...p, slot: oneOf(p.slot, SLOTS, 'evening'), time: strOrNull(p.time), text: str(p.text) })),
  }));
  const trip = isObj(raw.trip) ? { ...raw.trip } : {};
  if (!dateOrNull(trip.start) && t.days[0]) trip.start = t.days[0].date;
  if (!dateOrNull(trip.end) && t.days.length) trip.end = t.days[t.days.length - 1].date;
  t.trip = trip;
  t.ideas = t.ideas.map((i) => ({ ...i, title: str(i.title), note: str(i.note), hearts: Array.isArray(i.hearts) ? i.hearts : [] }));
  t.todos = t.todos.map((x) => ({ ...x, text: str(x.text), group: oneOf(x.group, TODO_GROUPS, 'admin'), due: dateOrNull(x.due) }));
  t.shopping = t.shopping.map((x) => ({ ...x, text: str(x.text), note: str(x.note), ...(x.price !== undefined && { price: str(x.price) }), done: x.done === true }));
  t.stays = t.stays.map((s) => ({
    ...s,
    name: str(s.name),
    status: oneOf(s.status, STATUSES, 'option'),
    ...(s.details !== undefined && { details: list(s.details) }),
  }));
  t.notes = t.notes.map((n) => ({ ...n, ...(n.items !== undefined && { items: list(n.items) }) }));
  return t;
};

export const personName = (trip, id) => trip.people.find((p) => p.id === id)?.name || 'Someone';

// A stay may list the exact `nights` it covers (YYYY-MM-DD, the check-in date of each night).
// When a date is given, stays whose `nights` leave that date out are skipped, so two hotels
// in one stop each show on their own night. Stays without `nights` cover the whole stop.
const coversNight = (s, date) => !date || !Array.isArray(s.nights) || s.nights.includes(date);

export const stayFor = (trip, group, date) => {
  const inGroup = trip.stays.filter((s) => s.group === group && coversNight(s, date));
  return inGroup.find((s) => s.status === 'booked') || inGroup.find((s) => s.status === 'picked') || null;
};

export const cityOf = (trip, id) => trip.cities.find((c) => c.id === id) || null;
