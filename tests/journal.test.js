import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../js/model.js';
import { TODO_GROUPS } from '../js/model.js';
import {
  titleWords, datesLine, dayGroups, daySubtitle, ideaFilters,
  TODO_LABELS, todoSummary, stayGroupLabel, stayIndex, stayMapUrl,
} from '../js/journal.js';

// Invented trip: this repo is public, so never use the real one here.
// Same shape as a real trip: five city runs of 5, 2, 1, 3 and 2 days.
const d = (date, city, extra = {}) => ({ date, city, from: null, sleep: city, travel: [], plan: [], ...extra });
const raw = {
  version: 1,
  trip: { title: 'Atlantis', start: '2031-05-08', end: '2031-05-20' },
  people: [{ id: 'p1', name: 'Ana' }, { id: 'p2', name: 'Ben' }],
  cities: [
    { id: 'harbor', name: 'Harbor' },
    { id: 'lake', name: 'Lake Town' },
    { id: 'peak', name: 'Mt Peak' },
    { id: 'old', name: 'Old City' },
  ],
  days: [
    d('2031-05-08', 'harbor', { title: 'Arrive in Harbor' }),
    d('2031-05-09', 'harbor', { title: 'Harbor' }),
    d('2031-05-10', 'harbor', { title: 'harbor' }),
    d('2031-05-11', 'harbor'),
    d('2031-05-12', 'harbor', { title: 'Harbor' }),
    d('2031-05-13', 'lake', { from: 'harbor', title: 'To the lake' }),
    d('2031-05-14', 'lake', { title: 'Bath day' }),
    d('2031-05-15', 'peak', { from: 'lake', sleep: 'peak', title: 'The ryokan' }),
    d('2031-05-16', 'old', { from: 'peak', title: 'Old City' }),
    d('2031-05-17', 'old', { title: 'Old City' }),
    d('2031-05-18', 'old', { title: 'Old City' }),
    d('2031-05-19', 'harbor', { from: 'old', sleep: 'tokyo-last', title: 'Back to Harbor' }),
    d('2031-05-20', 'harbor', { sleep: null, title: 'Fly home' }),
  ],
  ideas: [
    { id: 'i1', title: 'Noodles', city: 'harbor', kind: 'food', by: 'p1' },
    { id: 'i2', title: 'Shrine', city: 'old', kind: 'see', by: 'p2' },
    { id: 'i3', title: 'Market', city: 'harbor', kind: 'shop', by: 'p1' },
  ],
  todos: [
    { id: 't1', text: 'Pick', group: 'decide', done: true },
    { id: 't2', text: 'Book A', group: 'book', done: false },
    { id: 't3', text: 'Book B', group: 'book', done: true },
    { id: 't4', text: 'Form', group: 'admin', done: false },
  ],
  flights: [{ leg: 'out', flight: 'XX1' }, { leg: 'home', flight: 'XX2' }],
  stays: [
    { id: 's1', group: 'tokyo', name: 'Hotel One', status: 'option' },
    { id: 's2', group: 'tokyo', name: 'Hotel Two', status: 'option' },
    { id: 's3', group: 'hakone', name: 'Inn', status: 'picked' },
    { id: 's4', group: 'fuji', name: 'Ryokan', status: 'booked' },
    { id: 's5', group: 'kyoto', name: 'Ruled', status: 'ruled-out' },
  ],
  notes: [{ title: 'Weather', text: 'Cold' }],
};
const trip = normalize(raw);
const day = (date) => trip.days.find((x) => x.date === date);

test('titleWords: HANAMI when locked, title and year when open', () => {
  assert.deepEqual(titleWords(null), ['HANAMI']);
  assert.deepEqual(titleWords(trip), ['ATLANTIS', '2031']);
  assert.deepEqual(titleWords(normalize({ trip: { start: '2031-05-08', end: '2031-05-09' } })), ['JAPAN', '2031']);
});

test('titleWords splits a longer title into words, so the band can wrap between them', () => {
  assert.deepEqual(titleWords(normalize({ trip: { title: 'Atlantis  with Mum', start: '2031-05-08', end: '2031-05-09' } })), ['ATLANTIS', 'WITH', 'MUM', '2031']);
});

test('titleWords copes with a title that is not a string', () => {
  assert.deepEqual(titleWords(normalize({ trip: { title: 2031, start: '2031-05-08', end: '2031-05-09' } })), ['2031', '2031']);
  assert.deepEqual(titleWords(normalize({ trip: { title: { x: 1 }, start: '2031-05-08', end: '2031-05-09' } })), ['JAPAN', '2031']);
  assert.deepEqual(titleWords(normalize({ trip: { title: '  ', start: '2031-05-08', end: '2031-05-09' } })), ['JAPAN', '2031']);
});

test('datesLine spells out both ends', () => {
  assert.equal(datesLine(trip), '8 May — 20 May');
  assert.equal(datesLine(null), '');
  assert.equal(datesLine(normalize({})), '');
});

test('dayGroups follows consecutive runs of the same city', () => {
  assert.deepEqual(dayGroups(trip).map((g) => [g.name, g.days.length]), [['Harbor', 5], ['Lake Town', 2], ['Mt Peak', 1], ['Old City', 3], ['Harbor', 2]]);
  assert.deepEqual(dayGroups(trip)[2].days[0], { date: '2031-05-15', n: 8, weekday: 'Thu', dom: 15 });
  assert.equal(dayGroups(trip)[0].city, 'harbor');
});

test('daySubtitle: title unless it repeats the city, plus the route on travel days', () => {
  assert.equal(daySubtitle(trip, day('2031-05-15')), 'The ryokan · Lake Town → Mt Peak');
  assert.equal(daySubtitle(trip, day('2031-05-08')), 'Arrive in Harbor');
  assert.equal(daySubtitle(trip, day('2031-05-09')), '');
  assert.equal(daySubtitle(trip, day('2031-05-10')), '');
  assert.equal(daySubtitle(trip, day('2031-05-11')), '');
  assert.equal(daySubtitle(trip, day('2031-05-16')), 'Mt Peak → Old City');
  assert.equal(daySubtitle(trip, day('2031-05-19')), 'Back to Harbor · Old City → Harbor');
});

test('unknown city ids and missing titles do not throw', () => {
  const odd = normalize({ ...raw, days: [{ date: '2031-05-08', city: 'nowhere', from: 'elsewhere', travel: [], plan: [] }] });
  assert.deepEqual(dayGroups(odd).map((g) => g.name), ['nowhere']);
  assert.equal(daySubtitle(odd, odd.days[0]), 'elsewhere → nowhere');
  assert.deepEqual(dayGroups(normalize({})), []);
});

test('ideaFilters: All first, then each city with its count', () => {
  assert.deepEqual(ideaFilters(trip), [
    { value: 'all', label: 'All', count: 3 },
    { value: 'harbor', label: 'Harbor', count: 2 },
    { value: 'lake', label: 'Lake Town', count: 0 },
    { value: 'peak', label: 'Mt Peak', count: 0 },
    { value: 'old', label: 'Old City', count: 1 },
  ]);
});

test('ideaFilters with a kind counts only that kind (the Food tab)', () => {
  assert.deepEqual(ideaFilters(trip, 'food'), [
    { value: 'all', label: 'All', count: 1 },
    { value: 'harbor', label: 'Harbor', count: 1 },
    { value: 'lake', label: 'Lake Town', count: 0 },
    { value: 'peak', label: 'Mt Peak', count: 0 },
    { value: 'old', label: 'Old City', count: 0 },
  ]);
});

test('todoSummary counts done per group, skipping empty groups', () => {
  assert.deepEqual(Object.keys(TODO_LABELS), TODO_GROUPS);
  assert.deepEqual(todoSummary(trip), {
    done: 2,
    total: 4,
    groups: [
      { id: 'decide', label: 'Decide', done: 1, total: 1 },
      { id: 'book', label: 'Book', done: 1, total: 2 },
      { id: 'admin', label: 'Admin', done: 0, total: 1 },
    ],
  });
});

test('stayGroupLabel names the last-night group', () => {
  assert.equal(stayGroupLabel(trip, 'tokyo-last'), 'Last night, tokyo');
  const withTokyo = normalize({ ...raw, cities: [...raw.cities, { id: 'tokyo', name: 'Tokyo' }] });
  assert.equal(stayGroupLabel(withTokyo, 'tokyo-last'), 'Last night, Tokyo');
  assert.equal(stayGroupLabel(withTokyo, 'tokyo'), 'Tokyo');
});

test('stayIndex lists flights, each stay group with its status, then notes', () => {
  const idx = stayIndex(trip);
  assert.deepEqual(idx.map((s) => s.id), ['flights', 'tokyo', 'hakone', 'fuji', 'kyoto', 'tokyo-last', 'notes']);
  assert.deepEqual(idx[0], { id: 'flights', label: 'Flights', note: '2 flights' });
  assert.equal(idx.find((s) => s.id === 'tokyo').note, '2 options');
  assert.equal(idx.find((s) => s.id === 'hakone').note, 'Picked');
  assert.equal(idx.find((s) => s.id === 'fuji').note, 'Booked');
  assert.equal(idx.find((s) => s.id === 'kyoto').note, 'To find');
  assert.equal(idx.find((s) => s.id === 'tokyo-last').note, 'To find');
  assert.deepEqual(idx[idx.length - 1], { id: 'notes', label: 'Good to know', note: '' });
  assert.deepEqual(stayIndex(normalize({})), []);
});

test('stayMapUrl builds a Google Maps search from name, area and city', () => {
  const t = normalize({ ...raw, cities: [...raw.cities, { id: 'tokyo', name: 'Tokyo' }] });
  const url = new URL(stayMapUrl(t, { name: 'Hotel One', area: 'Bayside', group: 'tokyo-last' }));
  assert.equal(url.origin + url.pathname, 'https://www.google.com/maps/search/');
  assert.equal(url.searchParams.get('api'), '1');
  assert.equal(url.searchParams.get('query'), 'Hotel One, Bayside, Tokyo, Japan');
  assert.equal(stayMapUrl(t, { name: '  ', group: 'tokyo' }), null);
});
