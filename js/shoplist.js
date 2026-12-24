// The shopping list as a route: each thing to buy sits under its shop, each shop under its neighbourhood, and the
// neighbourhoods come in the order the trip reaches them. Everything here is pure, so it is tested in node.
import { packageOf } from './packages.js';
import { districtOf, cityName } from './journal.js';
import { formatDay } from './dates.js';

const SLOT_TIME = { morning: '09:00', day: '10:00', afternoon: '14:00', evening: '18:00' };

export const ideaById = (trip, id) => (id ? trip.ideas.find((i) => i.id === id) || null : null);

// 'JINS Ginza — global flagship (glasses)' is 'JINS Ginza' on a list.
export const shopName = (idea) => String(idea?.title ?? '').split(' — ')[0].trim() || 'Untitled';

// When we're at a shop: the days it's planned on in the Days tab, else the day its package is pencilled in for.
const visitsOf = (trip, idea) => {
  const planned = trip.days.flatMap((d) => (d.plan || [])
    .filter((p) => p.ideaId === idea.id)
    .map((p) => ({ date: d.date, time: p.time || SLOT_TIME[p.slot] || '23:59' })));
  if (planned.length) return planned;
  const pkg = packageOf(trip, idea);
  return pkg?.day ? [{ date: pkg.day, time: SLOT_TIME[pkg.slot] || '23:59' }] : [];
};
const sortKey = (v) => `${v.date} ${v.time}`;
const byKey = (a, b) => sortKey(a).localeCompare(sortKey(b));

// The visit that matters now: today's or the next one, else the last one we made. null when it isn't planned.
const bestVisit = (visits, today) => {
  const sorted = [...visits].sort(byKey);
  return sorted.find((v) => v.date >= today) || sorted[sorted.length - 1] || null;
};
export const shopVisit = (trip, idea, today) => bestVisit(visitsOf(trip, idea), today);

// Where a shop is: its district, else its area, else its package's name, else its city.
export const shopArea = (trip, idea) => (idea
  ? districtOf(idea) || packageOf(trip, idea)?.name || (idea.city && cityName(trip, idea.city)) || 'Somewhere in Japan'
  : '');
const areaKey = (trip, idea) => shopArea(trip, idea).toLowerCase();

// Other shops that sell an item (`alsoAt`), leaving out its main one and any that no longer exist.
export const otherShops = (trip, item) => [...new Set(Array.isArray(item.alsoAt) ? item.alsoAt : [])]
  .filter((id) => id !== item.ideaId)
  .map((id) => ideaById(trip, id))
  .filter(Boolean);

const WHEN_ORDER = { today: 0, next: 1, someday: 2, past: 3 };
const whenOf = (visit, today) => (!visit ? 'someday' : visit.date === today ? 'today' : visit.date > today ? 'next' : 'past');

// One stop per neighbourhood: today's first, then the days ahead in order, then places with no day, then days gone by.
// Each stop: { key, label, when, date, shops: [{ idea, visit, items }], also: [{ item, idea }], total, left }.
// `also` is what's still to buy whose main shop is elsewhere but which a shop here sells too.
export const shopStops = (trip, today) => {
  const stops = new Map();
  const stopAt = (idea) => {
    const key = areaKey(trip, idea);
    if (!stops.has(key)) stops.set(key, { key, label: shopArea(trip, idea) || 'Anywhere', shops: new Map(), also: [] });
    return stops.get(key);
  };
  const items = trip.shopping || [];
  for (const item of items) {
    const idea = ideaById(trip, item.ideaId);
    const { shops } = stopAt(idea);
    const id = idea?.id || '';
    if (!shops.has(id)) shops.set(id, { idea, visit: idea && shopVisit(trip, idea, today), items: [] });
    shops.get(id).items.push(item);
  }
  for (const item of items.filter((x) => !x.done)) {
    const main = ideaById(trip, item.ideaId);
    const missed = whenOf(main && shopVisit(trip, main, today), today) === 'past';
    for (const idea of otherShops(trip, item)) {
      const key = areaKey(trip, idea);
      if (main && key === areaKey(trip, main)) continue;
      const visit = shopVisit(trip, idea, today);
      const when = whenOf(visit, today);
      // A neighbourhood with only second choices is worth a stop when we're there, or once the first choice is behind us.
      if (!stops.has(key) && !(when === 'today' || (missed && when === 'next'))) continue;
      const stop = stopAt(idea);
      if (!stop.also.some((a) => a.item.id === item.id)) stop.also.push({ item, idea, visit });
    }
  }
  return [...stops.values()].map((s) => {
    const shops = [...s.shops.values()]
      .map((x) => ({ ...x, items: [...x.items.filter((i) => !i.done), ...x.items.filter((i) => i.done)] }))
      .sort((a, b) => (a.visit ? sortKey(a.visit) : '9').localeCompare(b.visit ? sortKey(b.visit) : '9'));
    const visit = bestVisit([...shops, ...s.also].map((x) => x.visit).filter(Boolean), today);
    const all = shops.flatMap((x) => x.items);
    return { ...s, shops, visit, date: visit?.date || null, when: whenOf(visit, today), total: all.length, left: all.filter((i) => !i.done).length };
  }).sort((a, b) => WHEN_ORDER[a.when] - WHEN_ORDER[b.when]
    || (a.key === '') - (b.key === '')
    || (a.visit && b.visit ? byKey(a.visit, b.visit) : 0));
};

const things = (n) => `${n} thing${n === 1 ? '' : 's'}`;
const andList = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

// The line under the title: where we are, or where we're shopping next.
export const shopHeadline = (stops) => {
  const total = stops.reduce((n, s) => n + s.total, 0);
  const left = stops.reduce((n, s) => n + s.left, 0);
  if (!total) return '';
  if (!left) return 'Everything’s bought. Nice haul.';
  const today = stops.filter((s) => s.when === 'today' && s.left);
  if (today.length) return `Today in ${andList(today.map((s) => s.label))}: ${things(today.reduce((n, s) => n + s.left, 0))} to pick up`;
  const next = stops.find((s) => s.when === 'next' && s.left);
  if (next) return `Next stop ${next.label}, ${formatDay(next.date)}: ${things(next.left)} to pick up`;
  return `${things(left)} still to find`;
};
