import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../js/model.js';
import { minutesOf, inText, plainName, nowNext, highlights, lookForward, greeting } from '../js/moments.js';

// Invented trip: this repo is public, so never use the real one here.
const trip = normalize({
  version: 1,
  trip: { title: 'Atlantis', start: '2031-05-08', end: '2031-05-10' },
  people: [{ id: 'p1', name: 'Ana' }, { id: 'p2', name: 'Ben' }],
  cities: [{ id: 'harbor', name: 'Harbor' }],
  days: [
    { date: '2031-05-08', city: 'harbor', sleep: 'harbor', travel: [{ time: '09:00', text: 'Boat leaves' }, { time: null, text: 'Walk to the inn' }], plan: [
      { id: 'a', slot: 'evening', time: '19:00', text: 'Kelp Bar — BOOKED (XY12)', ideaId: 'i-kelp', meal: 'dinner' },
      { id: 'b', slot: 'afternoon', time: '13:00', text: 'Option: Clam Hut', meal: 'lunch' },
      { id: 'c', slot: 'afternoon', time: '13:00', text: 'Reef Diner — BOOKED', meal: 'lunch' },
      { id: 'd', slot: 'afternoon', time: null, text: 'Browse the market' },
    ] },
    { date: '2031-05-09', city: 'harbor', sleep: 'harbor', travel: [], plan: [
      { id: 'e', slot: 'morning', time: '10:00', text: 'Aquarium', ideaId: 'i-aqua' },
      { id: 'f', slot: 'evening', time: '19:00', text: 'Kelp Bar again', ideaId: 'i-kelp' },
    ] },
    { date: '2031-05-10', city: 'harbor', sleep: null, travel: [], plan: [] },
  ],
  ideas: [
    { id: 'i-kelp', title: 'Kelp Bar', kind: 'food', booking: 'booked', summary: 'Kelp, mostly.', photo: 'photos/kelp.jpg' },
    { id: 'i-aqua', title: 'Aquarium', kind: 'see', booking: 'to-book' },
  ],
  stays: [{ id: 's1', group: 'harbor', name: 'Pearl Inn', status: 'booked', why: 'Bath on the roof. Booked by Ana on a website.' }],
});
const at = (time, date = '2031-05-08') => nowNext(trip, date, minutesOf(time));

test('minutesOf reads HH:MM and nothing else', () => {
  assert.equal(minutesOf('09:05'), 545);
  for (const bad of ['24:00', '18:00 or 20:30', 'late', '', null, undefined]) assert.equal(minutesOf(bad), null, String(bad));
});

test('inText says how long until something', () => {
  assert.deepEqual([0, 5, 60, 95].map(inText), ['now', 'in 5 min', 'in 1 h', 'in 1 h 35 min']);
});

test('plainName drops the booked note', () => {
  assert.equal(plainName('Reef Diner — BOOKED (XY12). Arrive early'), 'Reef Diner');
  assert.equal(plainName('Kelp — late snack'), 'Kelp — late snack');
});

test('before the first stop there is a next and no now', () => {
  const r = at('08:00');
  assert.equal(r.now, null);
  assert.equal(r.next.name, 'Boat leaves');
  assert.deepEqual(r.past, []);
});

test('two stops at once: the booked one shows, and neither counts as past while it is on', () => {
  assert.equal(at('12:00').next.key, 'c');
  const r = at('13:30');
  assert.equal(r.now.key, 'c');
  assert.equal(r.next.name, 'Kelp Bar');
  assert.deepEqual(r.past, ['travel-0']);
});

test('a stop stops being now after 90 minutes', () => {
  const r = at('14:30');
  assert.equal(r.now, null);
  assert.deepEqual(r.past.sort(), ['b', 'c', 'travel-0']);
});

test('once the day is done it points at tomorrow, if tomorrow has anything timed', () => {
  assert.equal(at('19:30').tomorrow.name, 'Aquarium');
  assert.equal(at('18:00').tomorrow, null);
  const last = at('12:00', '2031-05-10');
  assert.deepEqual([last.now, last.next, last.tomorrow], [null, null, null]);
  assert.equal(at('12:00', '2031-06-01'), null);
});

test('highlights are booked places and hotels, once each, without the booking admin', () => {
  assert.deepEqual(highlights(trip).map((x) => [x.name, x.date, x.text]), [
    ['Kelp Bar', '2031-05-08', 'Kelp, mostly.'],
    ['Pearl Inn', '2031-05-08', 'Bath on the roof.'],
  ]);
});

test('lookForward shows only during the trip: the next booked thing after today', () => {
  const later = { ...trip, ideas: trip.ideas.map((i) => (i.id === 'i-aqua' ? { ...i, booking: 'booked' } : i)) };
  assert.equal(lookForward(later, '2031-05-07'), null, 'never while planning');
  assert.equal(lookForward(later, '2031-05-08').name, 'Aquarium');
  assert.equal(lookForward(later, '2031-05-09'), null, 'nothing booked is left');
  assert.equal(lookForward(later, '2031-05-11'), null);
});

test('greeting follows the clock and the trip', () => {
  assert.equal(greeting(trip, 'Ana', '2031-05-01', 8), 'Ohayo, Ana. 7 sleeps to go');
  assert.equal(greeting(trip, 'Ana', '2031-05-07', 13), 'Konnichiwa, Ana. One more sleep');
  assert.equal(greeting(trip, 'Ben', '2031-05-09', 20), 'Konbanwa, Ben. Day 2 of 3');
  assert.equal(greeting(trip, 'Ben', '2031-05-10', 7), 'Ohayo, Ben. Last day, safe travels');
  assert.equal(greeting(trip, 'Ben', '2031-05-20', 1), 'Konbanwa, Ben');
});
