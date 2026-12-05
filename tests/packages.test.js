import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  packagesOf, packageOf, packageIdeas, pairsFor, assignmentOf, packagesOn, unplaced, hoursText, dayLoad,
  checkPlacement, dayWarnings, dayFixed, offDayStops, draftChanges, weekdayId,
} from '../js/packages.js';

// Invented fixture. 2031-03-01 is a Saturday.
const trip = () => ({
  trip: { start: '2031-03-01', end: '2031-03-04' },
  cities: [{ id: 'tokyo', name: 'Tokyo' }, { id: 'kyoto', name: 'Kyoto' }],
  days: [
    { date: '2031-03-01', city: 'tokyo', sleep: 'tokyo', plan: [{ id: 'pl1', text: 'Cafe — BOOKED', time: '10:00', ideaId: 'i1' }] },
    { date: '2031-03-02', city: 'tokyo', sleep: 'tokyo', plan: [{ id: 'pl2', text: 'Ramen', ideaId: 'i3' }] },
    { date: '2031-03-03', city: 'kyoto', from: 'tokyo', sleep: 'kyoto', plan: [] },
    { date: '2031-03-04', city: 'kyoto', sleep: null, plan: [] },
  ],
  flights: [{ id: 'f', leg: 'home', flight: 'XX1', date: '2031-03-04', dep: '09:00' }],
  packages: [
    { id: 'pkg-a', city: 'tokyo', name: 'East', day: '2031-03-01', hours: [2, 3], slot: 'morning', pairs: [{ with: 'pkg-b', text: 'Close' }, { with: 'pkg-gone' }],
      closed: [{ days: ['sun'], text: 'Shut Sun' }] },
    { id: 'pkg-b', city: 'tokyo', name: 'West', day: '2031-03-01', hours: [3, 4], slot: 'evening' },
    { id: 'pkg-c', city: 'kyoto', name: 'Temples', day: null, hours: [2, 2], pairs: [{ with: 'pkg-b', text: 'Far' }] },
    { id: 'pkg-d', city: 'tokyo', name: 'Park', full: true, day: '2031-03-02', onlyOn: [{ dates: ['2031-03-02'], text: 'Tickets for the 2nd' }] },
    { id: 'pkg-e', city: 'tokyo', name: 'Late', day: null, hours: [9, 9], slot: 'evening' },
    'junk',
  ],
  ideas: [{ id: 'i1', package: 'pkg-a', booking: 'booked' }, { id: 'i2' }, { id: 'i3', package: 'pkg-a' }],
});

test('packages filter by city and skip junk', () => {
  const t = trip();
  assert.deepEqual(packagesOf(t).map((p) => p.id), ['pkg-a', 'pkg-b', 'pkg-c', 'pkg-d', 'pkg-e']);
  assert.deepEqual(packagesOf(t, 'kyoto').map((p) => p.id), ['pkg-c']);
  assert.deepEqual(packagesOf({ ideas: [] }), []);
});

test('an idea finds its package, and a package its ideas', () => {
  const t = trip();
  assert.equal(packageOf(t, t.ideas[0]).name, 'East');
  assert.equal(packageOf(t, t.ideas[1]), null);
  assert.deepEqual(packageIdeas(t, t.packages[0]).map((i) => i.id), ['i1', 'i3']);
});

test('pairs show on both sides and drop unknown packages', () => {
  const t = trip();
  assert.deepEqual(pairsFor(t, t.packages[0]).map((p) => p.id), ['pkg-b']);
  assert.deepEqual(pairsFor(t, t.packages[1]).map((p) => [p.id, p.text]), [['pkg-a', 'Close'], ['pkg-c', 'Far']]);
});

test('assignment, days and the tray', () => {
  const t = trip();
  const a = assignmentOf(t);
  assert.deepEqual(a, { 'pkg-a': '2031-03-01', 'pkg-b': '2031-03-01', 'pkg-c': null, 'pkg-d': '2031-03-02', 'pkg-e': null });
  assert.deepEqual(packagesOn(t, a, '2031-03-01').map((p) => p.id), ['pkg-a', 'pkg-b']);
  assert.deepEqual(unplaced(t, a).map((p) => p.id), ['pkg-c', 'pkg-e']);
  assert.equal(weekdayId('2031-03-02'), 'sun');
});

test('hours add up per day', () => {
  const t = trip();
  assert.equal(hoursText(t.packages[0]), '2–3h');
  assert.equal(hoursText(t.packages[3]), 'Full day');
  assert.equal(dayLoad([t.packages[0], t.packages[1]]).text, 'About 5–7 hrs');
  assert.equal(dayLoad([t.packages[0], t.packages[3]]).text, 'Full day');
  assert.equal(dayLoad([]), null);
});

test('checkPlacement warns about closed days, bookings, cities, full days and clashes', () => {
  const t = trip();
  const a = assignmentOf(t);
  assert.deepEqual(checkPlacement(t, t.packages[0], '2031-03-01', a), { warn: [], good: ['Pairs with West'] });
  const sun = checkPlacement(t, t.packages[0], '2031-03-02', a).warn;
  assert.ok(sun.includes('Shut Sun'));
  assert.ok(sun.includes('Park already takes the whole day'));
  assert.ok(checkPlacement(t, t.packages[0], '2031-03-03', a).warn.includes("You're in Kyoto that day"));
  assert.ok(checkPlacement(t, t.packages[3], '2031-03-01', a).warn.includes('Tickets for the 2nd'));
  assert.ok(checkPlacement(t, t.packages[3], '2031-03-01', a).warn.some((w) => /Park takes the whole day/.test(w)));
  assert.ok(checkPlacement(t, t.packages[4], '2031-03-01', a).warn.includes('West is also an evening'));
  assert.ok(checkPlacement(t, t.packages[4], '2031-03-01', a).warn.some((w) => /is a lot/.test(w)));
  assert.deepEqual(checkPlacement(t, t.packages[2], '2031-03-03', a).warn, ['Travel day: coming from Tokyo']);
  assert.ok(checkPlacement(t, t.packages[2], '2031-03-04', a).warn.includes('Flying home that day'));
});

test('dayWarnings collects a day, one line per clash', () => {
  const t = trip();
  const a = { ...assignmentOf(t), 'pkg-e': '2031-03-01' };
  const w = dayWarnings(t, a, '2031-03-01');
  assert.equal(w.filter((x) => /is also an evening/.test(x)).length, 1);
  assert.deepEqual(dayWarnings(t, assignmentOf(t), '2031-03-01'), []);
});

test('dayFixed lists bookings, travel and flights', () => {
  const t = trip();
  assert.deepEqual(dayFixed(t, t.days[0]), [{ time: '10:00', text: 'Cafe' }]);
  assert.deepEqual(dayFixed(t, t.days[2]), [{ time: null, text: 'Travel from Tokyo' }]);
  assert.deepEqual(dayFixed(t, t.days[3]), [{ time: '09:00', text: 'Flight home XX1' }]);
});

test('offDayStops finds Days-tab stops away from the pencilled day', () => {
  const t = trip();
  assert.deepEqual(offDayStops(t, t.packages[0], '2031-03-01').map((o) => [o.date, o.items.map((i) => i.id)]), [['2031-03-02', ['pl2']]]);
});

test('draftChanges lists only real moves', () => {
  const t = trip();
  assert.deepEqual(draftChanges(t, { 'pkg-a': '2031-03-01', 'pkg-c': '2031-03-03', 'pkg-x': '2031-03-01' }).map((c) => [c.pkg.id, c.from, c.to]), [['pkg-c', null, '2031-03-03']]);
});

test('a full-day clash shows once on the board', () => {
  const t = trip();
  const a = { ...assignmentOf(t), 'pkg-a': '2031-03-02' };
  const w = dayWarnings(t, a, '2031-03-02').filter((x) => /whole day/.test(x));
  assert.equal(w.length, 1);
});
