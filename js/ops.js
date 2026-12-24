import { todayIso, formatDay } from './dates.js';
import { GROUPS, STATUSES, personName } from './model.js';

const IDEA_FIELDS = ['title', 'url', 'note', 'city', 'kind', 'maps', 'booking', 'bookOn', 'meals', 'hours', 'bookPlan', 'targets', 'bookOpens', 'package', 'summary', 'area', 'google', 'tabelog', 'photo', 'cuisine', 'district'];
const BOOKING_WORDS = { 'walk-in': 'no booking needed', 'to-book': 'to book', booked: 'booked' };
const STAY_FIELDS = ['group', 'name', 'area', 'why', 'url'];
const STATUS_VERBS = {
  picked: (n) => `picked "${n}"`,
  option: (n) => `marked "${n}" as an option`,
  'ruled-out': (n) => `ruled out "${n}"`,
  booked: (n) => `marked "${n}" as booked`,
};

const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => k in (obj || {})).map((k) => [k, obj[k]]));
const str = (v) => (typeof v === 'string' ? v : '');
// A shopping item's optional fields, tidied. Empty ones are left out of the file.
const SHOP_EXTRAS = {
  price: (v) => str(v).trim(),
  url: (v) => str(v).trim(),
  alsoAt: (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []),
};
const setShopExtras = (item, fields) => {
  for (const [key, tidy] of Object.entries(SHOP_EXTRAS)) {
    if (!(key in fields)) continue;
    const v = tidy(fields[key]);
    if (v.length) item[key] = v;
    else delete item[key];
  }
  return item;
};
const UNCHANGED = (trip) => ({ trip, changed: false, message: '' });

const handlers = {
  addIdea(t, { idea }, by) {
    if (!idea?.id || t.ideas.some((i) => i.id === idea.id)) return null;
    const added = { id: idea.id, ...pick(idea, IDEA_FIELDS), by, added: todayIso(), hearts: [] };
    t.ideas.push(added);
    return `added ${added.kind === 'food' ? 'food' : 'idea'} "${added.title || 'link'}"`;
  },
  editIdea(t, { id, fields }) {
    const idea = t.ideas.find((i) => i.id === id);
    if (!idea) return null;
    Object.assign(idea, pick(fields, IDEA_FIELDS));
    if (Object.keys(fields || {}).length === 1 && 'booking' in fields) return `marked "${idea.title || 'a place'}" as ${BOOKING_WORDS[fields.booking] || 'not sure'}`;
    return `edited ${idea.kind === 'food' ? 'food' : 'idea'} "${idea.title || 'link'}"`;
  },
  deleteIdea(t, { id }) {
    const idea = t.ideas.find((i) => i.id === id);
    if (!idea) return null;
    t.ideas = t.ideas.filter((i) => i.id !== id);
    // The shopping list can't point at a shop that's gone.
    for (const x of t.shopping) {
      if (x.ideaId === id) x.ideaId = null;
      if (Array.isArray(x.alsoAt)) x.alsoAt = x.alsoAt.filter((a) => a !== id);
    }
    return `removed idea "${idea.title || 'link'}"`;
  },
  // The Food tab's ranking: ids get ranks 1, 2, 3… and every other food place loses its rank.
  // ids: the ranking in its new order. With city (a city id, or null for places in no known city) only that
  // city's places are renumbered, 1 to n: each city has its own ranking. Without it, all food is one ranking.
  setFoodRank(t, { ids, moved, city }) {
    if (!Array.isArray(ids)) return null;
    const known = new Set(t.cities.map((c) => c.id));
    const cityKey = (x) => (known.has(x.city) ? x.city : null);
    const scoped = city !== undefined;
    const inScope = (x) => x.kind === 'food' && (!scoped || cityKey(x) === (city ?? null));
    const order = ids.filter((id, i) => ids.indexOf(id) === i && t.ideas.some((x) => x.id === id && inScope(x)));
    let changed = false;
    for (const idea of t.ideas.filter(inScope)) {
      const rank = order.indexOf(idea.id) + 1 || null;
      if ((idea.rank ?? null) === rank) continue;
      changed = true;
      if (rank) idea.rank = rank;
      else delete idea.rank;
    }
    if (!changed) return null;
    const where = scoped ? `the ${t.cities.find((c) => c.id === city)?.name || 'other'} food ranking` : 'the food ranking';
    const m = t.ideas.find((x) => x.id === moved);
    if (!m) return `reordered ${where}`;
    return m.rank ? `moved "${m.title || 'a place'}" to #${m.rank} in ${where}` : `took "${m.title || 'a place'}" out of ${where}`;
  },
  // Hide a food place you've gone off: it leaves the ranking (losing its rank) and sits in the Food tab's
  // Hidden fold until it's brought back, at the end of its city's ranking.
  setFoodHidden(t, { id, hidden }) {
    const idea = t.ideas.find((i) => i.id === id);
    if (!idea || Boolean(idea.hidden) === Boolean(hidden)) return null;
    if (hidden) {
      idea.hidden = true;
      delete idea.rank;
      return `hid "${idea.title || 'a place'}" from the food list`;
    }
    delete idea.hidden;
    return `brought back "${idea.title || 'a place'}" to the food list`;
  },
  setHeart(t, { id, on }, by) {
    const idea = t.ideas.find((i) => i.id === id);
    if (!idea || idea.hearts.includes(by) === Boolean(on)) return null;
    idea.hearts = on ? [...idea.hearts, by] : idea.hearts.filter((p) => p !== by);
    return `${on ? 'hearted' : 'unhearted'} "${idea.title || 'link'}"`;
  },
  addPlan(t, { date, item }, by) {
    const day = t.days.find((d) => d.date === date);
    if (!day || !item?.id || day.plan.some((p) => p.id === item.id)) return null;
    day.plan.push({ time: null, url: null, ideaId: null, ...item, by });
    return item.meal ? `planned "${item.text}" for ${item.meal} on ${formatDay(date)}` : `planned "${item.text}" for ${formatDay(date)}`;
  },
  deletePlan(t, { date, id }) {
    const day = t.days.find((d) => d.date === date);
    const item = day?.plan.find((p) => p.id === id);
    if (!item) return null;
    day.plan = day.plan.filter((p) => p.id !== id);
    return `removed "${item.text}" from ${formatDay(date)}`;
  },
  addTodo(t, { todo }) {
    if (!todo?.id || t.todos.some((x) => x.id === todo.id)) return null;
    t.todos.push({ due: null, ...todo, done: false, doneBy: null });
    return `added to-do "${todo.text}"`;
  },
  setTodoDone(t, { id, done }, by) {
    const todo = t.todos.find((x) => x.id === id);
    if (!todo || Boolean(todo.done) === Boolean(done)) return null;
    todo.done = Boolean(done);
    todo.doneBy = done ? by : null;
    return `${done ? 'ticked' : 'unticked'} "${todo.text}"`;
  },
  deleteTodo(t, { id }) {
    const todo = t.todos.find((x) => x.id === id);
    if (!todo) return null;
    t.todos = t.todos.filter((x) => x.id !== id);
    return `removed to-do "${todo.text}"`;
  },
  addShop(t, { item }, by) {
    const text = typeof item?.text === 'string' ? item.text.trim() : '';
    if (!item?.id || !text || t.shopping.some((x) => x.id === item.id)) return null;
    t.shopping.push(setShopExtras({ id: item.id, text, note: str(item.note).trim(), ideaId: item.ideaId || null, done: false, doneBy: null, by, added: todayIso() }, item));
    return `added "${text}" to the shopping list`;
  },
  editShop(t, { id, fields }) {
    const item = t.shopping.find((x) => x.id === id);
    if (!item || !fields) return null;
    const next = { ...item };
    if (typeof fields.text === 'string' && fields.text.trim()) next.text = fields.text.trim();
    if ('note' in fields) next.note = str(fields.note).trim();
    if ('ideaId' in fields) next.ideaId = fields.ideaId || null;
    setShopExtras(next, fields);
    if (JSON.stringify(next) === JSON.stringify(item)) return null;
    t.shopping[t.shopping.indexOf(item)] = next;
    return `edited "${next.text}" on the shopping list`;
  },
  setShopDone(t, { id, done }, by) {
    const item = t.shopping.find((x) => x.id === id);
    if (!item || Boolean(item.done) === Boolean(done)) return null;
    item.done = Boolean(done);
    item.doneBy = done ? by : null;
    return done ? `bought "${item.text}"` : `put "${item.text}" back on the shopping list`;
  },
  deleteShop(t, { id }) {
    const item = t.shopping.find((x) => x.id === id);
    if (!item) return null;
    t.shopping = t.shopping.filter((x) => x.id !== id);
    return `removed "${item.text}" from the shopping list`;
  },
  addStay(t, { stay }, by) {
    if (!stay?.id || !GROUPS.includes(stay.group) || t.stays.some((s) => s.id === stay.id)) return null;
    t.stays.push({ ...pick(stay, STAY_FIELDS), id: stay.id, status: 'option', by });
    return `added stay "${stay.name}"`;
  },
  setStayStatus(t, { id, status }) {
    const stay = t.stays.find((s) => s.id === id);
    if (!stay || !STATUSES.includes(status) || stay.status === status) return null;
    if (status === 'picked') {
      for (const s of t.stays) if (s.group === stay.group && s.status === 'picked') s.status = 'option';
    }
    stay.status = status;
    return STATUS_VERBS[status](stay.name);
  },
  // Pencil packages onto days: days is { packageId: 'YYYY-MM-DD' | null }.
  setPackageDays(t, { days }) {
    if (!days || typeof days !== 'object' || !Array.isArray(t.packages)) return null;
    const dates = new Set(t.days.map((d) => d.date));
    const moved = [];
    for (const [id, date] of Object.entries(days)) {
      const pkg = t.packages.find((p) => p && p.id === id);
      const to = date && dates.has(date) ? date : null;
      if (!pkg || (pkg.day || null) === to) continue;
      pkg.day = to;
      moved.push(pkg);
    }
    if (!moved.length) return null;
    if (moved.length > 1) return `moved ${moved.length} packages on the board`;
    const m = moved[0];
    return m.day ? `pencilled "${m.name}" in for ${formatDay(m.day)}` : `took "${m.name}" off the board`;
  },
  // Move Days-tab plan items to another day: items is [{ date, id }].
  movePlans(t, { items, to }) {
    const target = t.days.find((d) => d.date === to);
    if (!target || !Array.isArray(items)) return null;
    let n = 0;
    for (const { date, id } of items) {
      if (date === to) continue;
      const day = t.days.find((d) => d.date === date);
      const item = day?.plan.find((p) => p.id === id);
      if (!item) continue;
      day.plan = day.plan.filter((p) => p.id !== id);
      target.plan.push(item);
      n += 1;
    }
    if (!n) return null;
    return `moved ${n} plan ${n === 1 ? 'item' : 'items'} to ${formatDay(to)}`;
  },
  renamePerson(t, { id, name }) {
    const person = t.people.find((p) => p.id === id);
    const clean = typeof name === 'string' ? name.trim() : '';
    if (!person || !clean || person.name === clean) return null;
    const old = person.name;
    person.name = clean;
    return `renamed ${old} to "${clean}"`;
  },
};

export const applyOp = (trip, op, by) => {
  const handler = handlers[op?.type];
  if (!handler) throw new Error(`Unknown op: ${op?.type}`);
  const actor = personName(trip, by);
  const next = structuredClone(trip);
  const verb = handler(next, op, by);
  if (!verb) return UNCHANGED(trip);
  return { trip: next, changed: true, message: `${actor}: ${verb}` };
};
