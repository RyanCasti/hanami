import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOp } from '../js/ops.js';
import { normalize } from '../js/model.js';

const fixture = () =>
  normalize({
    version: 1,
    people: [{ id: 'p1', name: 'Ana' }, { id: 'p2', name: 'Ben' }],
    days: [
      { date: '2031-03-01', plan: [] },
      { date: '2031-03-02', plan: [] },
    ],
    todos: [
      { id: 't1', text: 'eSIM', group: 'admin', done: false, doneBy: null },
      { id: 't2', text: 'Flights', group: 'book', done: true, doneBy: 'p2' },
    ],
    ideas: [{ id: 'i1', title: 'Ramen', hearts: [] }],
    stays: [
      { id: 'sa', group: 'hakone', name: 'A', status: 'picked' },
      { id: 'sb', group: 'hakone', name: 'B', status: 'option' },
      { id: 'sc', group: 'fuji', name: 'C', status: 'booked' },
    ],
  });

test('applyOp never mutates its input', () => {
  const t = fixture();
  const snapshot = structuredClone(t);
  const ops = [
    { type: 'addIdea', idea: { id: 'i2', title: 'Sushi' } },
    { type: 'setTodoDone', id: 't1', done: true },
    { type: 'setStayStatus', id: 'sb', status: 'picked' },
    { type: 'setHeart', id: 'i1', on: true },
    { type: 'addPlan', date: '2031-03-01', item: { id: 'x1', slot: 'evening', text: 'Dinner' } },
    { type: 'renamePerson', id: 'p2', name: 'Bea' },
  ];
  for (const op of ops) {
    const r = applyOp(t, op, 'p1');
    assert.notEqual(r.trip, t);
    assert.equal(r.changed, true, op.type);
  }
  assert.deepEqual(t, snapshot);
});

test('addIdea is idempotent by id', () => {
  const op = { type: 'addIdea', idea: { id: 'i2', title: 'Sushi', url: 'https://a.com', city: 'tokyo', kind: 'food' } };
  const first = applyOp(fixture(), op, 'p1');
  const second = applyOp(first.trip, op, 'p1');
  assert.equal(second.changed, false);
  assert.equal(second.trip.ideas.filter((i) => i.id === 'i2').length, 1);
  const added = first.trip.ideas.find((i) => i.id === 'i2');
  assert.equal(added.by, 'p1');
  assert.deepEqual(added.hearts, []);
  assert.match(added.added, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(first.message, 'Ana: added food "Sushi"');
});

test('setTodoDone sets an explicit state', () => {
  const r1 = applyOp(fixture(), { type: 'setTodoDone', id: 't1', done: true }, 'p1');
  assert.equal(r1.trip.todos[0].done, true);
  assert.equal(r1.trip.todos[0].doneBy, 'p1');
  assert.equal(r1.message, 'Ana: ticked "eSIM"');
  const r2 = applyOp(r1.trip, { type: 'setTodoDone', id: 't1', done: true }, 'p2');
  assert.equal(r2.changed, false);
  assert.equal(r2.message, '');
  const r3 = applyOp(r1.trip, { type: 'setTodoDone', id: 't1', done: false }, 'p2');
  assert.equal(r3.trip.todos[0].doneBy, null);
  assert.equal(r3.message, 'Ben: unticked "eSIM"');
});

test('picking a stay un-picks others in its group only', () => {
  const r = applyOp(fixture(), { type: 'setStayStatus', id: 'sb', status: 'picked' }, 'p1');
  const s = Object.fromEntries(r.trip.stays.map((x) => [x.id, x.status]));
  assert.deepEqual(s, { sa: 'option', sb: 'picked', sc: 'booked' });
  assert.equal(r.message, 'Ana: picked "B"');
});

test('setStayStatus rejects unknown statuses', () => {
  const r = applyOp(fixture(), { type: 'setStayStatus', id: 'sb', status: 'meh' }, 'p1');
  assert.equal(r.changed, false);
});

test('setHeart on is idempotent and off removes', () => {
  const on = applyOp(fixture(), { type: 'setHeart', id: 'i1', on: true }, 'p1');
  assert.deepEqual(on.trip.ideas[0].hearts, ['p1']);
  assert.equal(applyOp(on.trip, { type: 'setHeart', id: 'i1', on: true }, 'p1').changed, false);
  const off = applyOp(on.trip, { type: 'setHeart', id: 'i1', on: false }, 'p1');
  assert.deepEqual(off.trip.ideas[0].hearts, []);
});

test('plan items: add, idempotent, missing date, delete', () => {
  const item = { id: 'x1', slot: 'evening', text: 'Dinner', ideaId: 'i1' };
  const r = applyOp(fixture(), { type: 'addPlan', date: '2031-03-02', item }, 'p2');
  assert.equal(r.trip.days[1].plan[0].by, 'p2');
  assert.equal(applyOp(r.trip, { type: 'addPlan', date: '2031-03-02', item }, 'p2').changed, false);
  assert.equal(applyOp(fixture(), { type: 'addPlan', date: '2030-01-01', item }, 'p2').changed, false);
  const del = applyOp(r.trip, { type: 'deletePlan', date: '2031-03-02', id: 'x1' }, 'p1');
  assert.deepEqual(del.trip.days[1].plan, []);
});

test('todos: add and delete', () => {
  const r = applyOp(fixture(), { type: 'addTodo', todo: { id: 't3', text: 'Pack', group: 'admin', due: '2031-02-20' } }, 'p1');
  const t3 = r.trip.todos.find((t) => t.id === 't3');
  assert.equal(t3.done, false);
  assert.equal(t3.doneBy, null);
  assert.equal(t3.due, '2031-02-20');
  const d = applyOp(r.trip, { type: 'deleteTodo', id: 't3' }, 'p1');
  assert.equal(d.trip.todos.length, 2);
  assert.equal(applyOp(d.trip, { type: 'deleteTodo', id: 't3' }, 'p1').changed, false);
});

test('ideas: edit and delete', () => {
  const e = applyOp(fixture(), { type: 'editIdea', id: 'i1', fields: { note: 'Late night', id: 'hack', by: 'p2' } }, 'p1');
  assert.equal(e.trip.ideas[0].note, 'Late night');
  assert.equal(e.trip.ideas[0].id, 'i1');
  assert.notEqual(e.trip.ideas[0].by, 'p2');
  const d = applyOp(e.trip, { type: 'deleteIdea', id: 'i1' }, 'p1');
  assert.equal(d.trip.ideas.length, 0);
});

test('food: booking fields save, and a booking-only change reads as a status change', () => {
  const added = applyOp(fixture(), { type: 'addIdea', idea: { id: 'f1', title: 'Sushi', kind: 'food', maps: 'https://maps.app.goo.gl/x', booking: 'to-book', bookOn: '2031-02-01' } }, 'p1');
  assert.equal(added.message, 'Ana: added food "Sushi"');
  assert.deepEqual(['maps', 'booking', 'bookOn'].map((k) => added.trip.ideas[1][k]), ['https://maps.app.goo.gl/x', 'to-book', '2031-02-01']);
  const booked = applyOp(added.trip, { type: 'editIdea', id: 'f1', fields: { booking: 'booked' } }, 'p2');
  assert.equal(booked.trip.ideas[1].booking, 'booked');
  assert.equal(booked.message, 'Ben: marked "Sushi" as booked');
});

test('several lunches on one day, each saved with its meal', () => {
  let t = fixture();
  for (const id of ['l1', 'l2']) t = applyOp(t, { type: 'addPlan', date: '2031-03-01', item: { id, slot: 'afternoon', meal: 'lunch', text: id } }, 'p1').trip;
  assert.deepEqual(t.days[0].plan.map((p) => [p.id, p.meal]), [['l1', 'lunch'], ['l2', 'lunch']]);
  const r = applyOp(t, { type: 'addPlan', date: '2031-03-01', item: { id: 'd1', slot: 'evening', meal: 'dinner', text: 'Sushi' } }, 'p1');
  assert.equal(r.message, 'Ana: planned "Sushi" for dinner on Sat 1 Mar');
  const m = applyOp(t, { type: 'editIdea', id: 'i1', fields: { meals: ['breakfast'], hours: '07:00–10:00' } }, 'p1');
  assert.deepEqual([m.trip.ideas[0].meals, m.trip.ideas[0].hours], [['breakfast'], '07:00–10:00']);
});

test('renamePerson trims and ignores empty names', () => {
  const r = applyOp(fixture(), { type: 'renamePerson', id: 'p2', name: '  Bea ' }, 'p1');
  assert.equal(r.trip.people[1].name, 'Bea');
  assert.equal(applyOp(fixture(), { type: 'renamePerson', id: 'p2', name: '   ' }, 'p1').changed, false);
});

test('addStay adds an option once and ignores unknown groups', () => {
  const stay = { id: 'sk', group: 'kyoto', name: 'Kyoto inn', area: 'Gion', why: 'Quiet', url: 'https://k.com', status: 'booked' };
  const r = applyOp(fixture(), { type: 'addStay', stay }, 'p1');
  const added = r.trip.stays.find((s) => s.id === 'sk');
  assert.equal(added.status, 'option');
  assert.equal(added.by, 'p1');
  assert.equal(r.message, 'Ana: added stay "Kyoto inn"');
  assert.equal(applyOp(r.trip, { type: 'addStay', stay }, 'p1').changed, false);
  assert.equal(applyOp(fixture(), { type: 'addStay', stay: { ...stay, id: 'sz', group: 'mars' } }, 'p1').changed, false);
});

test('unknown op throws', () => {
  assert.throws(() => applyOp(fixture(), { type: 'nope' }, 'p1'), /Unknown op/);
});

test('setFoodRank ranks food places 1, 2, 3 and clears the rank of the rest', () => {
  let t = fixture();
  for (const id of ['f1', 'f2', 'f3']) t = applyOp(t, { type: 'addIdea', idea: { id, title: id.toUpperCase(), kind: 'food', booking: 'to-book', bookPlan: `Plan ${id}` } }, 'p1').trip;
  assert.equal(t.ideas[1].bookPlan, 'Plan f1');
  t = applyOp(t, { type: 'editIdea', id: 'f1', fields: { targets: [{ date: '2031-03-01', meal: 'lunch', time: '', note: '' }] } }, 'p1').trip;
  assert.equal(t.ideas[1].targets[0].date, '2031-03-01');
  const r = applyOp(t, { type: 'setFoodRank', ids: ['f3', 'f1', 'i1', 'nope'], moved: 'f3' }, 'p1');
  assert.deepEqual(r.trip.ideas.map((i) => i.rank), [undefined, 2, undefined, 1]);
  assert.equal(r.message, 'Ana: moved "F3" to #1 in the food ranking');
  const out = applyOp(r.trip, { type: 'setFoodRank', ids: ['f3'], moved: 'f1' }, 'p2');
  assert.equal('rank' in out.trip.ideas[1], false);
  assert.equal(out.message, 'Ben: took "F1" out of the food ranking');
  assert.equal(applyOp(out.trip, { type: 'setFoodRank', ids: ['f3'] }, 'p1').changed, false);
});

test('setFoodRank with a city renumbers only that city, so each city keeps its own ranking', () => {
  let t = { ...fixture(), cities: [{ id: 'tokyo', name: 'Tokyo' }, { id: 'kyoto', name: 'Kyoto' }] };
  const add = (id, city) => { t = applyOp(t, { type: 'addIdea', idea: { id, title: id.toUpperCase(), kind: 'food', city } }, 'p1').trip; };
  add('t1', 'tokyo'); add('t2', 'tokyo'); add('k1', 'kyoto'); add('k2', 'kyoto'); add('x1', 'osaka');
  t = applyOp(t, { type: 'setFoodRank', ids: ['k2', 'k1'], city: 'kyoto' }, 'p1').trip;
  const ranks = (trip) => Object.fromEntries(trip.ideas.filter((i) => i.kind === 'food').map((i) => [i.id, i.rank]));
  assert.deepEqual(ranks(t), { t1: undefined, t2: undefined, k1: 2, k2: 1, x1: undefined });
  const r = applyOp(t, { type: 'setFoodRank', ids: ['t2', 't1', 'k1'], moved: 't2', city: 'tokyo' }, 'p2');
  assert.deepEqual(ranks(r.trip), { t1: 2, t2: 1, k1: 2, k2: 1, x1: undefined });
  assert.equal(r.message, 'Ben: moved "T2" to #1 in the Tokyo food ranking');
  const other = applyOp(r.trip, { type: 'setFoodRank', ids: ['x1'], moved: 'x1', city: null }, 'p1');
  assert.deepEqual(ranks(other.trip), { t1: 2, t2: 1, k1: 2, k2: 1, x1: 1 });
  assert.equal(other.message, 'Ana: moved "X1" to #1 in the other food ranking');
});

test('setFoodHidden hides a food place, dropping its rank, and brings it back', () => {
  let t = fixture();
  t = applyOp(t, { type: 'addIdea', idea: { id: 'f1', title: 'Fuunji', kind: 'food' } }, 'p1').trip;
  t = applyOp(t, { type: 'setFoodRank', ids: ['f1'] }, 'p1').trip;
  const hid = applyOp(t, { type: 'setFoodHidden', id: 'f1', hidden: true }, 'p1');
  const f = (trip) => trip.ideas.find((i) => i.id === 'f1');
  assert.equal(f(hid.trip).hidden, true);
  assert.equal('rank' in f(hid.trip), false);
  assert.equal(hid.message, 'Ana: hid "Fuunji" from the food list');
  assert.equal(applyOp(hid.trip, { type: 'setFoodHidden', id: 'f1', hidden: true }, 'p1').changed, false);
  const back = applyOp(hid.trip, { type: 'setFoodHidden', id: 'f1', hidden: false }, 'p2');
  assert.equal('hidden' in f(back.trip), false);
  assert.equal(back.message, 'Ben: brought back "Fuunji" to the food list');
});

test('setPackageDays pencils packages onto trip days and ignores unknown dates', () => {
  const t = { ...fixture(), packages: [{ id: 'pa', name: 'East', day: null }, { id: 'pb', name: 'West', day: '2031-03-01' }] };
  const one = applyOp(t, { type: 'setPackageDays', days: { pa: '2031-03-02' } }, 'p1');
  assert.equal(one.trip.packages[0].day, '2031-03-02');
  assert.match(one.message, /pencilled "East" in for/);
  const two = applyOp(one.trip, { type: 'setPackageDays', days: { pa: null, pb: '2031-03-02' } }, 'p1');
  assert.deepEqual(two.trip.packages.map((p) => p.day), [null, '2031-03-02']);
  assert.match(two.message, /moved 2 packages/);
  assert.equal(applyOp(two.trip, { type: 'setPackageDays', days: { pb: '2031-03-02' } }, 'p1').changed, false);
  assert.equal(applyOp(two.trip, { type: 'setPackageDays', days: { pb: '2040-01-01' } }, 'p1').trip.packages[1].day, null);
});

test('movePlans moves plan items between days', () => {
  const t = fixture();
  t.days[0].plan = [{ id: 'x', slot: 'morning', text: 'Cafe' }, { id: 'y', slot: 'evening', text: 'Bar' }];
  const r = applyOp(t, { type: 'movePlans', items: [{ date: '2031-03-01', id: 'x' }], to: '2031-03-02' }, 'p1');
  assert.deepEqual(r.trip.days.map((d) => d.plan.map((p) => p.id)), [['y'], ['x']]);
  assert.match(r.message, /moved 1 plan item/);
  assert.equal(applyOp(t, { type: 'movePlans', items: [{ date: '2031-03-01', id: 'nope' }], to: '2031-03-02' }, 'p1').changed, false);
});

test('shopping: add, edit, tick and delete', () => {
  const t = fixture();
  assert.deepEqual(t.shopping, []);
  const a = applyOp(t, { type: 'addShop', item: { id: 's1', text: '  Shoes ', note: 'Size 27', ideaId: 'i1' } }, 'p1');
  assert.equal(a.changed, true);
  assert.deepEqual({ ...a.trip.shopping[0], added: 'x' }, { id: 's1', text: 'Shoes', note: 'Size 27', ideaId: 'i1', done: false, doneBy: null, by: 'p1', added: 'x' });
  assert.equal(a.message, 'Ana: added "Shoes" to the shopping list');
  assert.equal(applyOp(a.trip, { type: 'addShop', item: { id: 's2', text: '  ' } }, 'p1').changed, false);
  const e = applyOp(a.trip, { type: 'editShop', id: 's1', fields: { note: 'Size 27.5', ideaId: null } }, 'p2');
  assert.equal(e.trip.shopping[0].note, 'Size 27.5');
  assert.equal(e.trip.shopping[0].ideaId, null);
  assert.equal(applyOp(e.trip, { type: 'editShop', id: 's1', fields: { note: 'Size 27.5' } }, 'p2').changed, false);
  const d = applyOp(e.trip, { type: 'setShopDone', id: 's1', done: true }, 'p2');
  assert.equal(d.trip.shopping[0].doneBy, 'p2');
  assert.equal(d.message, 'Ben: bought "Shoes"');
  const r = applyOp(d.trip, { type: 'deleteShop', id: 's1' }, 'p1');
  assert.deepEqual(r.trip.shopping, []);
});

test('editIdea saves the food card fields: description, area, ratings, photo', () => {
  let t = applyOp(fixture(), { type: 'addIdea', idea: { id: 'f1', title: 'Fuunji', kind: 'food' } }, 'p1').trip;
  const fields = { summary: 'Tsukemen', area: 'Shinjuku', district: 'Shinjuku', google: 4.4, tabelog: 3.72, photo: 'photos/f1-abc.jpg' };
  t = applyOp(t, { type: 'editIdea', id: 'f1', fields }, 'p1').trip;
  for (const [k, v] of Object.entries(fields)) assert.equal(t.ideas[1][k], v);
});

test('editIdea and addIdea save the food type (cuisine)', () => {
  const t = applyOp(fixture(), { type: 'addIdea', idea: { id: 'f9', title: 'Counter', kind: 'food', cuisine: 'sushi' } }, 'p1').trip;
  assert.equal(t.ideas.find((i) => i.id === 'f9').cuisine, 'sushi');
  const e = applyOp(t, { type: 'editIdea', id: 'f9', fields: { cuisine: null } }, 'p1').trip;
  assert.equal(e.ideas.find((i) => i.id === 'f9').cuisine, null);
});
