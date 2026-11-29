import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, DataError, personName, stayFor, cityOf } from '../js/model.js';

test('fills missing collections and keeps unknown fields', () => {
  const t = normalize({ version: 1, extra: { a: 1 }, ideas: [{ id: 'i1' }], days: [{ date: '2031-03-01' }] });
  for (const k of ['people', 'cities', 'todos', 'flights', 'stays', 'notes']) assert.deepEqual(t[k], []);
  assert.equal(t.extra.a, 1);
  assert.deepEqual(t.ideas[0].hearts, []);
  assert.deepEqual(t.days[0].plan, []);
});

test('normalize rejects non-objects', () => {
  assert.throws(() => normalize(null), DataError);
  assert.throws(() => normalize('x'), DataError);
  assert.throws(() => normalize([]), DataError);
});

test('normalize coerces unknown enums', () => {
  const t = normalize({
    stays: [{ id: 's1', status: 'maybe' }],
    todos: [{ id: 't1', group: 'whatever' }],
    days: [{ date: '2031-03-01', plan: [{ id: 'p', slot: 'night' }] }],
  });
  assert.equal(t.stays[0].status, 'option');
  assert.equal(t.todos[0].group, 'admin');
  assert.equal(t.days[0].plan[0].slot, 'evening');
});

test('nested lists drop entries that are not objects', () => {
  const t = normalize({
    stays: [{ id: 's1', details: [null, { label: 'Room', value: 'A' }] }],
    notes: [{ id: 'n1', items: ['x', { name: 'Osaka', text: 'Food' }] }],
    days: [{ date: '2031-03-01', travel: [null, { text: 'Taxi' }] }],
  });
  assert.equal(t.stays[0].details.length, 1);
  assert.equal(t.notes[0].items.length, 1);
  assert.equal(t.days[0].travel.length, 1);
});

test('enum values match ignoring case and spaces', () => {
  const t = normalize({
    stays: [{ id: 's1', status: ' Booked' }],
    todos: [{ id: 't1', group: 'Book' }],
    days: [{ date: '2031-03-01', plan: [{ id: 'p', slot: 'Evening ' }] }],
  });
  assert.equal(t.stays[0].status, 'booked');
  assert.equal(t.todos[0].group, 'book');
  assert.equal(t.days[0].plan[0].slot, 'evening');
});

test('times, dues and text fields are coerced to safe types', () => {
  const t = normalize({
    days: [{ date: '2031-03-01', travel: [{ time: 930, text: 7 }], plan: [{ id: 'p', slot: 'evening', time: { h: 1 }, text: null }] }],
    todos: [{ id: 't1', text: 42, due: 20310101 }, { id: 't2', text: 'ok', due: '2031-03-04' }],
    ideas: [{ id: 'i1' }],
    stays: [{ id: 's1' }],
  });
  assert.equal(t.days[0].travel[0].time, '930');
  assert.equal(t.days[0].travel[0].text, '7');
  assert.equal(t.days[0].plan[0].time, null);
  assert.equal(t.days[0].plan[0].text, '');
  assert.equal(t.todos[0].text, '42');
  assert.equal(t.todos[0].due, null);
  assert.equal(t.todos[1].due, '2031-03-04');
  assert.equal(t.ideas[0].title, '');
  assert.equal(t.stays[0].name, '');
});

test('missing trip start and end fall back to the days', () => {
  const t = normalize({ days: [{ date: '2031-03-01' }, { date: '2031-03-02' }] });
  assert.equal(t.trip.start, '2031-03-01');
  assert.equal(t.trip.end, '2031-03-02');
});

test('normalize drops entries that are not objects', () => {
  const t = normalize({ ideas: [null, 'x', { id: 'i1' }] });
  assert.equal(t.ideas.length, 1);
});

test('lookups', () => {
  const t = normalize({
    people: [{ id: 'p1', name: 'Ana' }],
    cities: [{ id: 'tokyo', name: 'Tokyo' }],
    stays: [
      { id: 'a', group: 'hakone', status: 'option' },
      { id: 'b', group: 'hakone', status: 'picked' },
      { id: 'c', group: 'fuji', status: 'booked' },
    ],
  });
  assert.equal(personName(t, 'p1'), 'Ana');
  assert.equal(personName(t, 'zz'), 'Someone');
  assert.equal(stayFor(t, 'hakone').id, 'b');
  assert.equal(stayFor(t, 'fuji').id, 'c');
  assert.equal(stayFor(t, 'kyoto'), null);
  const split = { stays: [
    { id: 'n1', group: 'hakone', status: 'booked', nights: ['2027-01-26'] },
    { id: 'n2', group: 'hakone', status: 'booked', nights: ['2027-01-27'] },
  ] };
  assert.equal(stayFor(split, 'hakone', '2027-01-26').id, 'n1');
  assert.equal(stayFor(split, 'hakone', '2027-01-27').id, 'n2');
  assert.equal(stayFor({ stays: [{ id: 'n2', group: 'hakone', status: 'booked', nights: ['2027-01-27'] }] }, 'hakone', '2027-01-26'), null);
  assert.equal(stayFor(t, 'fuji', '2027-01-28').id, 'c');
  assert.equal(cityOf(t, 'tokyo').name, 'Tokyo');
  assert.equal(cityOf(t, 'nope'), null);
});
