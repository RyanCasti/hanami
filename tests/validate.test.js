import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateTrip } from '../js/validate.js';

// Invented fixture: this repo is public.
const good = () => ({
  version: 1,
  trip: { title: 'Test', start: '2031-03-01', end: '2031-03-02' },
  people: [{ id: 'p1', name: 'Ana' }, { id: 'p2', name: 'Ben' }],
  cities: [{ id: 'tokyo', name: 'Tokyo', kanji: '東京' }],
  days: [
    { date: '2031-03-01', city: 'tokyo', sleep: 'tokyo', travel: [], plan: [{ id: 'plan-a', slot: 'evening', text: 'Dinner', by: 'p1' }] },
    { date: '2031-03-02', city: 'tokyo', sleep: null, travel: [], plan: [] },
  ],
  ideas: [{ id: 'idea-a', title: 'Ramen', url: 'https://example.com/r', city: 'tokyo', kind: 'food', by: 'p2', hearts: ['p1'] }],
  todos: [{ id: 'todo-a', text: 'Pack', group: 'admin', done: true, doneBy: 'p1', due: '2031-02-28' }],
  flights: [{ id: 'flight-a', leg: 'out', date: '2031-03-01' }],
  stays: [{ id: 'stay-a', group: 'tokyo', name: 'Inn', status: 'booked' }],
  notes: [{ id: 'note-a', title: 'Weather', text: 'Cold' }],
});

test('a well-formed trip has no problems', () => {
  assert.deepEqual(validateTrip(good()), []);
});

test('flags a missing or wrong version', () => {
  const t = good();
  delete t.version;
  assert.match(validateTrip(t).join('\n'), /version/);
});

test('flags duplicate ids across collections', () => {
  const t = good();
  t.todos[0].id = 'idea-a';
  assert.match(validateTrip(t).join('\n'), /duplicate id "idea-a"/);
});

test('flags bad enum values with where they are', () => {
  const t = good();
  t.stays[0].status = 'Booked';
  t.todos[0].group = 'misc';
  t.days[0].plan[0].slot = 'night';
  t.ideas[0].kind = 'drink';
  const out = validateTrip(t).join('\n');
  assert.match(out, /stays\[0\]\.status/);
  assert.match(out, /todos\[0\]\.group/);
  assert.match(out, /days\[0\]\.plan\[0\]\.slot/);
  assert.match(out, /ideas\[0\]\.kind/);
});

test('flags bad dates and day gaps', () => {
  const t = good();
  t.todos[0].due = '1 March';
  t.days[1].date = '2031-03-05';
  const out = validateTrip(t).join('\n');
  assert.match(out, /todos\[0\]\.due/);
  assert.match(out, /days/);
});

test('flags links that are not https', () => {
  const t = good();
  t.ideas[0].url = 'http://example.com';
  assert.match(validateTrip(t).join('\n'), /ideas\[0\]\.url/);
});

test('flags unknown people and places', () => {
  const t = good();
  t.ideas[0].by = 'p9';
  t.days[0].sleep = 'osaka';
  t.days[0].city = 'osaka';
  const out = validateTrip(t).join('\n');
  assert.match(out, /ideas\[0\]\.by/);
  assert.match(out, /days\[0\]\.sleep/);
  assert.match(out, /days\[0\]\.city/);
});

test('rejects things that are not a trip at all', () => {
  assert.ok(validateTrip(null).length > 0);
  assert.ok(validateTrip([]).length > 0);
});

test('food fields: maps must be https, booking from the list, bookOn a date', () => {
  const t = good();
  Object.assign(t.ideas[0], { maps: 'https://maps.app.goo.gl/x', booking: 'to-book', bookOn: '2031-02-01' });
  assert.deepEqual(validateTrip(t), []);
  Object.assign(t.ideas[0], { booking: null, bookOn: null, maps: null });
  assert.deepEqual(validateTrip(t), []);
  Object.assign(t.ideas[0], { maps: 'http://maps.example', booking: 'maybe', bookOn: '1 Feb' });
  const out = validateTrip(t).join('\n');
  assert.match(out, /ideas\[0\]\.maps/);
  assert.match(out, /ideas\[0\]\.booking/);
  assert.match(out, /ideas\[0\]\.bookOn/);
});

test('meals: ideas list meals, plan items name one meal', () => {
  const t = good();
  t.ideas[0].meals = ['lunch', 'dinner'];
  t.days[0].plan[0].meal = 'dinner';
  assert.deepEqual(validateTrip(t), []);
  t.ideas[0].meals = ['brunch'];
  t.days[0].plan[0].meal = 'supper';
  const out = validateTrip(t).join('\n');
  assert.match(out, /ideas\[0\]\.meals/);
  assert.match(out, /plan\[0\]\.meal/);
});

test('hours: free text or null', () => {
  const t = good();
  t.ideas[0].hours = '11:00–15:00; closed Sun';
  assert.deepEqual(validateTrip(t), []);
  t.ideas[0].hours = ['11:00'];
  assert.match(validateTrip(t).join('\n'), /ideas\[0\]\.hours/);
});

test('the food ranking: rank a whole number from 1, bookPlan text', () => {
  const t = good();
  Object.assign(t.ideas[0], { rank: 1, bookPlan: 'Opens 1 Dec at 4pm', hidden: true });
  assert.deepEqual(validateTrip(t), []);
  Object.assign(t.ideas[0], { rank: 0, bookPlan: 3, hidden: 'yes' });
  const out = validateTrip(t).join('\n');
  assert.match(out, /ideas\[0\]\.rank/);
  assert.match(out, /ideas\[0\]\.hidden/);
  assert.match(out, /ideas\[0\]\.bookPlan/);
});

test('food cards: ratings out of 5, area text, photo an https link or a photos/ path', () => {
  const t = good();
  Object.assign(t.ideas[0], { google: 4.4, tabelog: 3.65, area: 'Shinjuku', district: 'Shinjuku', photo: 'photos/idea-a-m1x2.jpg' });
  assert.deepEqual(validateTrip(t), []);
  t.ideas[0].photo = 'https://example.com/a.jpg';
  assert.deepEqual(validateTrip(t), []);
  Object.assign(t.ideas[0], { google: '4.4', tabelog: 6, area: 3, district: ['x'], photo: '../trip.json' });
  const out = validateTrip(t).join('\n');
  for (const k of ['google', 'tabelog', 'area', 'district', 'photo']) assert.match(out, new RegExp(`ideas\\[0\\]\\.${k}`));
});

test('targets: a list of dates to book, each with an optional meal, time and note', () => {
  const t = good();
  t.ideas[0].targets = [{ date: '2031-01-05', meal: 'dinner', time: '18:00', note: '' }, { date: '2031-01-06', meal: null }];
  assert.deepEqual(validateTrip(t), []);
  t.ideas[0].targets = [{ date: 'Mon', meal: 'brunch', time: 18 }, 'x'];
  const out = validateTrip(t).join('\n');
  assert.match(out, /targets\[0\]\.date/);
  assert.match(out, /targets\[0\]\.meal/);
  assert.match(out, /targets\[0\]\.time/);
  assert.match(out, /targets\[1\] must be an object/);
});

test('booked food: summary text and details rows like a stay', () => {
  const t = good();
  Object.assign(t.ideas[0], { summary: 'Omakase', details: [{ label: 'Reservation ID', value: 'AB12', copy: true }, { label: 'Page', value: 'https://ex.com/r', type: 'link' }] });
  assert.deepEqual(validateTrip(t), []);
  Object.assign(t.ideas[0], { summary: 5, details: [{ label: 'Page', value: 'http://ex.com', type: 'link' }, { value: 'x' }] });
  const out = validateTrip(t).join('\n');
  assert.match(out, /ideas\[0\]\.summary/);
  assert.match(out, /ideas\[0\]\.details must be/);
  assert.match(out, /details\[0\] is a link/);
});

test('packages: ids unique, ideas and pairs point at real packages', () => {
  const t = good();
  t.packages = [
    { id: 'pkg-a', city: 'tokyo', name: 'East', time: '2 hrs', also: ['Park'], pairs: [{ with: 'pkg-b', text: 'Close' }] },
    { id: 'pkg-b', city: 'tokyo', name: 'West' },
  ];
  t.ideas[0].package = 'pkg-a';
  assert.deepEqual(validateTrip(t), []);
  t.ideas[0].package = 'pkg-x';
  t.packages[0].pairs[0].with = 'pkg-a';
  t.packages[1].id = 'idea-a';
  const out = validateTrip(t).join('\n');
  assert.match(out, /ideas\[0\]\.package/);
  assert.match(out, /packages\[0\]\.pairs\[0\]/);
  assert.match(out, /duplicate id "idea-a"/);
});

test('packages: day, hours, slot and rules are checked', () => {
  const t = good();
  t.packages = [{ id: 'pkg-a', name: 'East', day: '2031-03-01', hours: [2, 3], slot: 'morning', full: false, closed: [{ days: ['sun'] }], onlyOn: [{ dates: ['2031-03-01'] }] }];
  assert.deepEqual(validateTrip(t), []);
  Object.assign(t.packages[0], { day: '2040-01-01', hours: [2], slot: 'noon', closed: [{ days: ['sunday'] }], onlyOn: [{ dates: ['soon'] }] });
  const out = validateTrip(t).join('\n');
  for (const k of ['day', 'hours', 'slot', 'closed', 'onlyOn']) assert.match(out, new RegExp(`packages\\[0\\]\\.${k}`));
});

test('shopping items are checked', () => {
  const base = {
    version: 1, trip: { start: '2031-03-01', end: '2031-03-01' }, people: [{ id: 'p1' }], cities: [{ id: 'tokyo' }],
    days: [{ date: '2031-03-01', city: 'tokyo', sleep: null, plan: [] }],
    ideas: [{ id: 'i1', kind: 'shop', by: 'p1' }],
  };
  const ok = { id: 's1', text: 'Shoes', note: '', ideaId: 'i1', done: false, doneBy: null, by: 'p1' };
  assert.deepEqual(validateTrip({ ...base, shopping: [ok] }), []);
  assert.deepEqual(validateTrip(base), []);
  const bad = validateTrip({ ...base, shopping: [{ ...ok, text: '', ideaId: 'nope', done: 'no' }] });
  assert.equal(bad.length, 3, bad.join('\n'));
});

test('a food place can carry a known cuisine, or none', () => {
  const t = good();
  t.ideas[0].cuisine = 'ramen';
  assert.deepEqual(validateTrip(t), []);
  t.ideas[0].cuisine = null;
  assert.deepEqual(validateTrip(t), []);
  t.ideas[0].cuisine = 'noodles';
  assert.match(validateTrip(t).join('\n'), /ideas\[0\]\.cuisine must be one of sushi, ramen/);
});

test('maps links on plans and on detail rows must be https', () => {
  const t = good();
  Object.assign(t.days[0].plan[0], { maps: 'https://maps.app.goo.gl/a', summary: 'Rope and nets', details: [{ label: 'Shop', value: 'Rope', maps: 'https://maps.app.goo.gl/b' }] });
  t.ideas[0].details = [{ label: 'Shop', value: 'Rope', maps: 'https://maps.app.goo.gl/c' }];
  assert.deepEqual(validateTrip(t), []);
  t.days[0].plan[0].maps = 'http://x';
  t.days[0].plan[0].details[0].maps = 'maps.google.com';
  t.ideas[0].details[0].maps = 'javascript:1';
  const out = validateTrip(t).join('\n');
  assert.match(out, /plan\[0\]\.maps/);
  assert.match(out, /plan\[0\]\.details\[0\]\.maps/);
  assert.match(out, /ideas\[0\]\.details\[0\]\.maps/);
});

test('a plan summary is text', () => {
  const t = good();
  t.days[0].plan[0].summary = 4;
  assert.match(validateTrip(t).join('\n'), /plan\[0\]\.summary/);
});

test('a stay can carry a taxi card, which needs a name and address', () => {
  const t = good();
  t.trip.taxiAsk = 'To here, please';
  t.stays[0].taxi = { name: 'Inn', address: '1 Road', phone: '012-345' };
  assert.deepEqual(validateTrip(t), []);
  t.stays[0].taxi = { name: 'Inn', phone: 12345 };
  const out = validateTrip(t).join('\n');
  assert.match(out, /stays\[0\]\.taxi\.address is missing/);
  assert.match(out, /stays\[0\]\.taxi\.phone must be text/);
});
