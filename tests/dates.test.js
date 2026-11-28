import { test } from 'node:test';
import assert from 'node:assert/strict';
import { todayIso, addDays, tripDates, dayNumber, countdown, formatDay, formatShort, formatFull, formatLong, weekdayShort } from '../js/dates.js';

// Invented dates: this repo is public, so never use the real trip here.
const T = { trip: { start: '2031-05-08', end: '2031-05-20' } };

test('tripDates covers start to end inclusive', () => {
  const d = tripDates(T);
  assert.equal(d.length, 13);
  assert.equal(d[0], '2031-05-08');
  assert.equal(d[12], '2031-05-20');
});

test('dayNumber is 1-based and null outside the trip', () => {
  assert.equal(dayNumber(T, '2031-05-16'), 9);
  assert.equal(dayNumber(T, '2031-05-08'), 1);
  assert.equal(dayNumber(T, '2031-05-21'), null);
});

test('countdown before, during and after', () => {
  assert.deepEqual(countdown(T, '2031-03-15'), { phase: 'before', days: 54 });
  assert.deepEqual(countdown(T, '2031-05-12'), { phase: 'during', day: 5, total: 13 });
  assert.deepEqual(countdown(T, '2031-05-21'), { phase: 'after' });
});

test('formatDay and formatShort', () => {
  assert.equal(formatDay('2031-05-16'), 'Fri 16 May');
  assert.equal(formatDay('2031-05-08'), 'Thu 8 May');
  assert.equal(formatShort('2031-05-19'), '19 May');
});

test('formatFull, formatLong and weekdayShort', () => {
  assert.equal(formatFull('2031-05-16'), 'Friday 16 May');
  assert.equal(formatFull('2031-09-08'), 'Monday 8 September');
  assert.equal(formatLong('2031-02-02'), '2 February');
  assert.equal(weekdayShort('2031-05-08'), 'Thu');
});

test('addDays crosses month ends', () => {
  assert.equal(addDays('2031-05-31', 1), '2031-06-01');
  assert.equal(addDays('2031-06-01', -1), '2031-05-31');
});

test('todayIso uses the local calendar date', () => {
  assert.equal(todayIso(new Date(2031, 4, 5, 23, 59)), '2031-05-05');
});
