import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shopStops, shopHeadline, shopName, shopArea, shopVisit, otherShops } from '../js/shoplist.js';
import { applyOp } from '../js/ops.js';
import { validateTrip } from '../js/validate.js';

// Invented fixture. 2031-03-01 is a Saturday.
const item = (id, ideaId, more = {}) => ({ id, text: id, note: '', ideaId, done: false, doneBy: null, by: 'p1', ...more });
const trip = () => ({
  version: 1,
  trip: { start: '2031-03-01', end: '2031-03-03' },
  people: [{ id: 'p1', name: 'Ana' }],
  cities: [{ id: 'harbor', name: 'Harbor' }],
  days: [
    { date: '2031-03-01', city: 'harbor', sleep: null, plan: [{ id: 'a', slot: 'afternoon', time: '15:00', text: 'Rope', ideaId: 'rope', by: 'p1' }, { id: 'b', slot: 'morning', time: '11:00', text: 'Tea', ideaId: 'tea', by: 'p1' }] },
    { date: '2031-03-02', city: 'harbor', sleep: null, plan: [] },
    { date: '2031-03-03', city: 'harbor', sleep: null, plan: [] },
  ],
  packages: [{ id: 'pkg-w', name: 'West walk', city: 'harbor', day: '2031-03-02', slot: 'morning' }],
  ideas: [
    { id: 'rope', title: 'Rope Shop — knots', kind: 'shop', city: 'harbor', district: 'Docks', by: 'p1' },
    { id: 'net', title: 'Net Shop', kind: 'shop', city: 'harbor', district: 'docks', by: 'p1' },
    { id: 'tea', title: 'Tea House', kind: 'shop', city: 'harbor', area: 'Hill', by: 'p1' },
    { id: 'hat', title: 'Hats', kind: 'shop', city: 'harbor', package: 'pkg-w', by: 'p1' },
    { id: 'lamp', title: 'Lamps', kind: 'shop', city: 'harbor', by: 'p1' },
  ],
  shopping: [item('any', null), item('lamp1', 'lamp'), item('hat1', 'hat'), item('rope1', 'rope'), item('net1', 'net'), item('tea1', 'tea', { alsoAt: ['hat'] })],
});
const labels = (t, today) => shopStops(t, today).map((s) => `${s.label}:${s.when}`);

test('stops are neighbourhoods in the order the trip reaches them', () => {
  assert.deepEqual(labels(trip(), '2031-02-01'), ['Hill:next', 'Docks:next', 'West walk:next', 'Harbor:someday', 'Anywhere:someday']);
  assert.deepEqual(labels(trip(), '2031-03-02'), ['West walk:today', 'Harbor:someday', 'Anywhere:someday', 'Hill:past', 'Docks:past']);
});

test('shops in one neighbourhood share a stop, whatever case it is written in', () => {
  const docks = shopStops(trip(), '2031-02-01').find((s) => s.key === 'docks');
  assert.deepEqual(docks.shops.map((x) => x.idea.id), ['rope', 'net']);
  assert.deepEqual([docks.total, docks.left, docks.date], [2, 2, '2031-03-01']);
});

test('a shop is visited on its planned day, else its package day', () => {
  const t = trip();
  assert.equal(shopVisit(t, t.ideas[0], '2031-02-01').date, '2031-03-01');
  assert.equal(shopVisit(t, t.ideas[3], '2031-02-01').date, '2031-03-02');
  assert.equal(shopVisit(t, t.ideas[4], '2031-02-01'), null);
  t.days[2].plan.push({ id: 'c', slot: 'evening', ideaId: 'rope' });
  assert.equal(shopVisit(t, t.ideas[0], '2031-03-02').date, '2031-03-03');
  assert.equal(shopArea(t, t.ideas[3]), 'West walk');
  assert.equal(shopName(t.ideas[0]), 'Rope Shop');
});

test('something sold elsewhere too shows there until it is bought', () => {
  const t = trip();
  const west = () => shopStops(t, '2031-02-01').find((s) => s.label === 'West walk');
  assert.deepEqual(west().also.map((a) => [a.item.id, a.idea.id]), [['tea1', 'hat']]);
  assert.equal(west().total, 1, 'second choices are not counted');
  t.shopping[5].done = true;
  assert.deepEqual(west().also, []);
});

test('a neighbourhood with only second choices appears when we are there or the first choice has gone by', () => {
  const t = trip();
  t.shopping = t.shopping.filter((x) => x.id === 'tea1');
  assert.deepEqual(labels(t, '2031-02-01'), ['Hill:next']);
  assert.deepEqual(labels(t, '2031-03-02'), ['West walk:today', 'Hill:past']);
  t.packages[0].day = '2031-03-03';
  assert.deepEqual(labels(t, '2031-03-02'), ['West walk:next', 'Hill:past']);
});

test('the headline says where to shop now or next', () => {
  const t = trip();
  assert.equal(shopHeadline(shopStops(t, '2031-02-01')), 'Next stop Hill, Sat 1 Mar: 1 thing to pick up');
  assert.equal(shopHeadline(shopStops(t, '2031-03-01')), 'Today in Hill and Docks: 3 things to pick up');
  assert.equal(shopHeadline(shopStops(t, '2031-03-03')), '6 things still to find');
  t.shopping.forEach((x) => { x.done = true; });
  assert.match(shopHeadline(shopStops(t, '2031-03-01')), /bought/);
  assert.equal(shopHeadline([]), '');
});

test('price, link and other shops save, and empty ones stay out of the file', () => {
  const added = applyOp(trip(), { type: 'addShop', item: { id: 'n', text: 'Net', price: ' ¥500 ', url: null, alsoAt: [], ideaId: 'net' } }, 'p1').trip;
  const got = added.shopping.at(-1);
  assert.equal(got.price, '¥500');
  assert.ok(!('url' in got) && !('alsoAt' in got));
  const edited = applyOp(added, { type: 'editShop', id: 'n', fields: { price: '', alsoAt: ['rope'] } }, 'p1').trip.shopping.at(-1);
  assert.ok(!('price' in edited));
  assert.deepEqual(edited.alsoAt, ['rope']);
});

test('deleting a shop takes it off the shopping list, so the file still checks out', () => {
  const t = trip();
  assert.deepEqual(validateTrip(t), []);
  for (const id of ['hat', 'tea']) {
    const after = applyOp(t, { type: 'deleteIdea', id }, 'p1').trip;
    assert.deepEqual(validateTrip(after), []);
  }
  assert.deepEqual(otherShops(t, { ideaId: 'tea', alsoAt: ['tea', 'gone', 'hat', 'hat'] }).map((i) => i.id), ['hat']);
  t.shopping[0].alsoAt = ['gone'];
  t.shopping[0].price = 5;
  assert.equal(validateTrip(t).length, 2);
});
