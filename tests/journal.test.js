import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../js/model.js';
import { TODO_GROUPS } from '../js/model.js';
import {
  titleWords, datesLine, dayGroups, daySubtitle, ideaFilters,
  foodMapUrl, planMapUrl, bookWhen, foodOrder, foodSummary, reorder, targetsOf, bookedDates, bookedFood, foodRanking, mergeOrder, moveToRank, bookSoon, ratingOf, ratingText, sortByRating, districtOf, districtGroups, dayMeals, mealChoices, mealsText,
  TODO_LABELS, todoSummary, stayGroupLabel, stayIndex, stayMapUrl, notesFor, stayTimeline, taxiInfo,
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

test('ideaFilters counts only the ideas the tab shows (the Food tab passes its food)', () => {
  assert.deepEqual(ideaFilters(trip, trip.ideas.filter((i) => i.kind === 'food')), [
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

test('foodMapUrl: own Maps link, else a Maps main link, else a search by name and city', () => {
  const t = { cities: [{ id: 'harbor', name: 'Harbor' }] };
  assert.deepEqual(foodMapUrl(t, { title: 'X', maps: 'https://maps.app.goo.gl/abc', url: 'https://ex.com' }), { href: 'https://maps.app.goo.gl/abc', search: false });
  assert.deepEqual(foodMapUrl(t, { title: 'X', url: 'https://maps.app.goo.gl/zzz' }), { href: 'https://maps.app.goo.gl/zzz', search: false });
  assert.deepEqual(foodMapUrl(t, { title: 'Noodle Bar', city: 'harbor', maps: 'javascript:alert(1)' }),
    { href: 'https://www.google.com/maps/search/?api=1&query=Noodle%20Bar%2C%20Harbor%2C%20Japan', search: true });
  assert.equal(foodMapUrl(t, { title: '  ' }), null);
});

test('bookWhen: what the When to book column says', () => {
  const today = '2031-01-10';
  assert.deepEqual(bookWhen({ booking: 'booked', bookOn: '2031-01-01' }, today), { text: 'Booked', tone: 'done' });
  assert.deepEqual(bookWhen({ booking: 'walk-in' }, today), { text: 'No need', tone: 'none' });
  assert.deepEqual(bookWhen({ booking: 'to-book' }, today), { text: 'Pick a date', tone: 'todo' });
  assert.deepEqual(bookWhen({}, today), { text: '', tone: 'none' });
  assert.deepEqual(bookWhen({ booking: 'to-book', bookOn: '2031-01-08' }, today), { text: 'Book now (from 8 Jan)', tone: 'overdue' });
  assert.deepEqual(bookWhen({ booking: 'to-book', bookOn: today }, today), { text: 'Book today', tone: 'overdue' });
  assert.deepEqual(bookWhen({ booking: 'to-book', bookOn: '2031-01-20' }, today), { text: 'Book 20 Jan', tone: 'soon' });
  assert.deepEqual(bookWhen({ bookOn: '2031-03-01' }, today), { text: 'Book 1 Mar', tone: 'set' });
  assert.deepEqual(bookWhen({ booking: 'to-book', bookOn: 'soon' }, today), { text: 'Pick a date', tone: 'todo' });
});

test('foodOrder: to book by date first, then not sure, walk-ins, booked; newest first within a group', () => {
  const list = [
    { id: 'a', booking: 'booked' },
    { id: 'b', booking: 'to-book' },
    { id: 'c', booking: 'to-book', bookOn: '2031-02-01' },
    { id: 'd', booking: 'walk-in' },
    { id: 'e' },
    { id: 'f', booking: 'to-book', bookOn: '2031-01-15' },
    { id: 'g' },
  ];
  assert.deepEqual(foodOrder(list).map((x) => x.id), ['f', 'c', 'b', 'g', 'e', 'd', 'a']);
});

test('foodSummary counts places, booked, to book and walk-in', () => {
  assert.equal(foodSummary([]), '0 places');
  assert.equal(foodSummary([{ booking: 'walk-in' }]), '1 place · 1 walk-in');
  assert.equal(foodSummary([{ booking: 'to-book' }, { booking: 'booked' }, { booking: 'walk-in' }, {}]), '4 places · 1 booked · 1 to book · 1 walk-in');
});

test('dayMeals: each meal holds any number of food stops, by time, with their food place', () => {
  const t = { ideas: [{ id: 'f1', kind: 'food', title: 'Noodles' }] };
  const day = { plan: [
    { id: 'a', slot: 'afternoon', meal: 'lunch', text: 'Noodles', time: '13:00', ideaId: 'f1' },
    { id: 'b', slot: 'afternoon', meal: 'lunch', text: 'Dumplings', time: '12:00', ideaId: 'gone' },
    { id: 'c', slot: 'evening', text: 'Temple walk' },
  ] };
  const meals = dayMeals(t, day);
  assert.deepEqual(meals.map((m) => [m.meal, m.items.map((i) => i.plan.id)]), [['breakfast', []], ['lunch', ['b', 'a']], ['dinner', []]]);
  assert.equal(meals[1].items[1].idea.title, 'Noodles');
  assert.equal(meals[1].items[0].idea, null);
});

test('mealChoices: this city for that meal first, then the rest of the city, then elsewhere; skips what is on the day', () => {
  const t = { ideas: [
    { id: 'a', kind: 'food', city: 'harbor', meals: ['lunch'] },
    { id: 'b', kind: 'food', city: 'harbor', meals: ['dinner'] },
    { id: 'c', kind: 'food', city: 'harbor' },
    { id: 'd', kind: 'food', city: 'old', meals: ['lunch'] },
    { id: 'e', kind: 'see', city: 'harbor' },
    { id: 'f', kind: 'food', city: 'harbor', meals: ['lunch', 'dinner'] },
    { id: 'g', kind: 'food', city: 'harbor', meals: ['lunch'], hidden: true },
  ] };
  const day = { city: 'harbor', plan: [{ id: 'p', ideaId: 'f' }] };
  const ids = (l) => l.map((i) => i.id);
  const c = mealChoices(t, day, 'lunch');
  assert.deepEqual([ids(c.suggested), ids(c.city), ids(c.elsewhere)], [['a'], ['b', 'c'], ['d']]);
});

test('mealsText lists meals in day order and ignores junk', () => {
  assert.equal(mealsText({ meals: ['dinner', 'breakfast', 'brunch'] }), 'Breakfast, Dinner');
  assert.equal(mealsText({}), '');
});

test('notesFor puts tab "food" notes on Food and every other note on Stays', () => {
  const t = normalize({ notes: [{ id: 'n1', title: 'Weather' }, { id: 'n2', title: 'Booking trick', tab: 'food' }, { id: 'n3', title: 'Odd', tab: 'nowhere' }] });
  assert.deepEqual(notesFor(t, 'food').map((n) => n.id), ['n2']);
  assert.deepEqual(notesFor(t, 'stays').map((n) => n.id), ['n1', 'n3']);
  const onlyFood = normalize({ notes: [{ id: 'n2', title: 'Booking trick', tab: 'food' }] });
  assert.equal(stayIndex(onlyFood).some((s) => s.id === 'notes'), false);
});

test('foodRanking: not-booked places, ranked ones in order, then hearted ones, then the rest', () => {
  const list = [
    { id: 'a', booking: 'to-book', rank: 2 },
    { id: 'b', booking: 'walk-in' },
    { id: 'c', booking: 'booked', rank: 1 },
    { id: 'd', booking: null, rank: 1 },
    { id: 'e', booking: 'walk-in' },
    { id: 'f', booking: 'walk-in', hearts: ['p1'] },
    { id: 'g', booking: 'to-book', rank: 0 },
  ];
  assert.deepEqual(foodRanking(list).map((x) => x.id), ['d', 'a', 'f', 'g', 'e', 'b']);
});

test('sortByRating: highest first, unrated last, ties keep their order; our order leaves it alone', () => {
  const list = [
    { id: 'a', tabelog: 3.5, google: 4.1 },
    { id: 'b' },
    { id: 'c', tabelog: '3.72', google: 4.6 },
    { id: 'd', tabelog: 3.5 },
    { id: 'e', tabelog: 9, google: 4.1 },
  ];
  assert.deepEqual(sortByRating(list, 'tabelog').map((x) => x.id), ['c', 'a', 'd', 'b', 'e']);
  assert.deepEqual(sortByRating(list, 'google').map((x) => x.id), ['c', 'a', 'e', 'b', 'd']);
  assert.deepEqual(sortByRating(list, 'ours').map((x) => x.id), ['a', 'b', 'c', 'd', 'e']);
});

test('sortByRating hybrid: average of the Tabelog and Google positions, a missing rating counts as last', () => {
  const list = [
    { id: 'a', tabelog: 3.9, google: 4.0 }, // Tabelog 2nd, Google 3rd → 2.5
    { id: 'b', tabelog: 3.5, google: 4.6 }, // Tabelog 4th, Google 1st → 2.5 (ties keep our order)
    { id: 'c', tabelog: 3.6, google: 4.2 }, // Tabelog 3rd, Google 2nd → 2.5
    { id: 'd', tabelog: 3.95 }, // Tabelog 1st, no Google (counts as 5th) → 3
    { id: 'e' }, // neither: last
    { id: 'f', google: 3.5 }, // no Tabelog (counts as 5th), Google 4th → 4.5
  ];
  assert.deepEqual(sortByRating(list, 'hybrid').map((x) => x.id), ['a', 'b', 'c', 'd', 'f', 'e']);
});

test('bookedFood: booked places by their booked date, undated last', () => {
  const list = [
    { id: 'a', booking: 'booked' },
    { id: 'b', booking: 'booked', targets: [{ date: '2031-01-01' }, { date: '2031-01-09', note: 'Booked — seat B' }] },
    { id: 'c', booking: 'to-book', targets: [{ date: '2031-01-01' }] },
    { id: 'd', booking: 'booked', targets: [{ date: '2031-01-03' }] },
  ];
  assert.deepEqual(bookedFood(list).map((x) => x.id), ['d', 'b', 'a']);
});

test('mergeOrder puts a filtered drag back into the full order, leaving hidden places where they were', () => {
  assert.deepEqual(mergeOrder(['a', 'b', 'c', 'd', 'e'], ['d', 'b']), ['a', 'd', 'c', 'b', 'e']);
  assert.deepEqual(mergeOrder(['a', 'b', 'c'], ['c', 'b', 'a']), ['c', 'b', 'a']);
});

test('moveToRank puts a place at a typed number and shifts the rest down', () => {
  const ids = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moveToRank(ids, 'd', 2), ['a', 'd', 'b', 'c']);
  assert.deepEqual(moveToRank(ids, 'a', 3), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveToRank(ids, 'b', 99), ['a', 'c', 'd', 'b']);
  assert.deepEqual(moveToRank(ids, 'c', 0), ['c', 'a', 'b', 'd']);
});

test('bookSoon: places to book whose day is here or within two weeks', () => {
  const list = [
    { id: 'a', booking: 'to-book', bookOn: '2031-01-20' },
    { id: 'b', booking: 'to-book', bookOn: '2031-01-02' },
    { id: 'c', booking: 'to-book', bookOn: '2031-03-01' },
    { id: 'd', booking: 'walk-in', bookOn: '2031-01-02' },
    { id: 'e', booking: 'to-book', bookOn: '2030-12-20' },
  ];
  assert.deepEqual(bookSoon(list, '2031-01-10').map((x) => x.id), ['e', 'b', 'a']);
});

test('ratingOf keeps ratings from 0 to 5; ratingText shows them with set decimals', () => {
  assert.equal(ratingOf(4.4), 4.4);
  assert.equal(ratingOf('3.654'), 3.65);
  for (const bad of [0, 6, 'x', null, undefined, NaN]) assert.equal(ratingOf(bad), null);
  assert.equal(ratingText(3.7, 2), '3.70');
  assert.equal(ratingText(null, 1), '');
});

test('bookedDates: the targets noted Booked, else every target', () => {
  assert.deepEqual(bookedDates({ targets: [{ date: '2031-01-01' }, { date: '2031-01-02', note: 'booked - 10:55' }] }).map((t) => t.date), ['2031-01-02']);
  assert.deepEqual(bookedDates({ targets: [{ date: '2031-01-01' }] }).map((t) => t.date), ['2031-01-01']);
  assert.deepEqual(bookedDates({}), []);
});

test('reorder moves one place up, down, to the end or out, and stays inside the list', () => {
  const ids = ['a', 'b', 'c'];
  assert.deepEqual(reorder(ids, 'b', 'up'), ['b', 'a', 'c']);
  assert.deepEqual(reorder(ids, 'b', 'down'), ['a', 'c', 'b']);
  assert.deepEqual(reorder(ids, 'a', 'up'), ['a', 'b', 'c']);
  assert.deepEqual(reorder(ids, 'c', 'down'), ['a', 'b', 'c']);
  assert.deepEqual(reorder(ids, 'b', 'remove'), ['a', 'c']);
  assert.deepEqual(reorder(ids, 'z', 'add'), ['a', 'b', 'c', 'z']);
  assert.deepEqual(reorder(ids, 'c', 'top'), ['c', 'a', 'b']);
});

test('targetsOf keeps dated targets in order and tidies the rest', () => {
  assert.deepEqual(targetsOf({}), []);
  assert.deepEqual(targetsOf({ targets: [{ date: '2031-01-05', meal: 'dinner', time: ' 18:00 ' }, { date: 'soon' }, null, { date: '2031-01-06', meal: 'brunch', note: 'fallback' }] }), [
    { date: '2031-01-05', meal: 'dinner', time: '18:00', note: '' },
    { date: '2031-01-06', meal: null, time: '', note: 'fallback' },
  ]);
});

test('stayTimeline merges nights per hotel and marks unbooked runs', () => {
  const t = normalize({
    trip: { start: '2031-05-08', end: '2031-05-13' },
    cities: [{ id: 'tokyo', name: 'Tokyo' }, { id: 'hakone', name: 'Hakone' }],
    days: [
      { date: '2031-05-08', city: 'tokyo', sleep: 'tokyo' },
      { date: '2031-05-09', city: 'tokyo', sleep: 'tokyo' },
      { date: '2031-05-10', city: 'tokyo', sleep: 'tokyo' },
      { date: '2031-05-11', city: 'hakone', sleep: 'hakone' },
      { date: '2031-05-12', city: 'tokyo', sleep: 'tokyo-last' },
      { date: '2031-05-13', city: 'tokyo', sleep: null },
    ],
    stays: [
      { id: 'a', group: 'tokyo', name: 'Grand (spa)', status: 'booked', nights: ['2031-05-09', '2031-05-10'] },
      { id: 'b', group: 'tokyo', name: 'Other', status: 'option' },
      { id: 'c', group: 'hakone', name: 'Inn', status: 'booked' },
      { id: 'd', group: 'tokyo-last', name: 'Airport', status: 'picked' },
    ],
  });
  const rows = stayTimeline(t);
  assert.deepEqual(rows.map((r) => [r.range, r.name, r.nights, r.status, r.note]), [
    ['8–9 May', 'Tokyo', 1, 'open', 'Not booked · 1 option'],
    ['9–11 May', 'Grand', 2, 'booked', 'Booked'],
    ['11–12 May', 'Inn', 1, 'booked', 'Booked'],
    ['12–13 May', 'Airport', 1, 'picked', 'Picked'],
  ]);
  assert.equal(stayIndex(t).find((s) => s.id === 'tokyo').note, 'Part booked');
  assert.equal(stayIndex(t).find((s) => s.id === 'hakone').note, 'Booked');
  assert.deepEqual(stayTimeline(normalize({})), []);
});

test('districtOf: the district, else the area, trimmed; empty when neither', () => {
  assert.equal(districtOf({ district: ' Old Quay ', area: 'Quay Steps' }), 'Old Quay');
  assert.equal(districtOf({ district: '', area: 'Quay Steps ' }), 'Quay Steps');
  assert.equal(districtOf({ district: null, area: null }), '');
  assert.equal(districtOf({}), '');
});

test('districtGroups: one per neighbourhood ignoring case, biggest first, A to Z, none last', () => {
  const list = [
    { id: 'a', district: 'Old Quay' },
    { id: 'b', area: 'old quay' },
    { id: 'c', district: 'Hilltop' },
    { id: 'd' },
    { id: 'e', area: 'Bridge End' },
  ];
  assert.deepEqual(districtGroups(list), [
    { key: 'old quay', label: 'Old Quay', n: 2 },
    { key: 'bridge end', label: 'Bridge End', n: 1 },
    { key: 'hilltop', label: 'Hilltop', n: 1 },
    { key: '', label: 'No area', n: 1 },
  ]);
  assert.deepEqual(districtGroups([]), []);
});

test('planMapUrl: the plan Maps link, then the place one, then a saved Maps link, else a search for the place', () => {
  const t = { cities: [{ id: 'harbor', name: 'Harbor' }] };
  const shop = { id: 'i1', title: 'Rope Shop — knots and nets', city: 'harbor', maps: null, url: 'https://ex.com' };
  assert.deepEqual(planMapUrl(t, { text: 'Shopping', maps: 'https://maps.app.goo.gl/p' }, { ...shop, maps: 'https://maps.app.goo.gl/i' }), { href: 'https://maps.app.goo.gl/p', search: false });
  assert.deepEqual(planMapUrl(t, { text: 'Shopping' }, { ...shop, maps: 'https://maps.app.goo.gl/i' }), { href: 'https://maps.app.goo.gl/i', search: false });
  assert.deepEqual(planMapUrl(t, { text: 'Shopping', url: 'https://maps.app.goo.gl/u' }, shop), { href: 'https://maps.app.goo.gl/u', search: false });
  // The place's name before the dash, so the search finds the shop rather than its description.
  assert.deepEqual(planMapUrl(t, { text: 'Shopping' }, shop),
    { href: 'https://www.google.com/maps/search/?api=1&query=Rope%20Shop%2C%20Harbor%2C%20Japan', search: true });
  // A plan with no place: a meal searches its text; anything else (a taxi, sending bags) gets no Maps link.
  assert.equal(planMapUrl(t, { text: 'Taxi to the pier', url: 'https://ex.com' }, null), null);
  assert.equal(planMapUrl(t, { text: 'Noodle Bar', meal: 'lunch', city: 'harbor' }, null).search, true);
});

test('foodMapUrl searches the name before any dash, with the neighbourhood, so a chain finds its branch', () => {
  const t = { cities: [{ id: 'harbor', name: 'Harbor' }] };
  assert.equal(foodMapUrl(t, { title: 'Noodle Bar — late night', area: 'Old Quay', city: 'harbor' }).href,
    'https://www.google.com/maps/search/?api=1&query=Noodle%20Bar%2C%20Old%20Quay%2C%20Harbor%2C%20Japan');
  // An area already in the name isn't repeated.
  assert.equal(foodMapUrl(t, { title: 'Noodle Bar Old Quay', area: 'Old Quay', city: 'harbor' }).href,
    'https://www.google.com/maps/search/?api=1&query=Noodle%20Bar%20Old%20Quay%2C%20Harbor%2C%20Japan');
});

test('taxiInfo gives the driver card, and nothing without a name and address', () => {
  const t = { trip: { taxiAsk: ' To here, please ' } };
  const taxi = { name: 'Pearl Inn', address: '1 Reef Road', phone: '012-345' };
  assert.deepEqual(taxiInfo(t, { taxi }), { ...taxi, note: '', noteEnglish: '', ask: 'To here, please' });
  assert.equal(taxiInfo({ trip: {} }, { taxi }).ask, '');
  for (const bad of [null, undefined, {}, { taxi: null }, { taxi: { name: 'Pearl Inn' } }, { taxi: { name: 'Pearl Inn', address: ' ' } }]) assert.equal(taxiInfo(t, bad), null);
});
