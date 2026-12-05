import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packagesOf, packageOf, packageIdeas, pairsFor } from '../js/packages.js';

// Invented fixture.
const trip = {
  packages: [
    { id: 'pkg-a', city: 'tokyo', name: 'East', pairs: [{ with: 'pkg-b', text: 'Close' }, { with: 'pkg-gone' }] },
    { id: 'pkg-b', city: 'tokyo', name: 'West' },
    { id: 'pkg-c', city: 'kyoto', name: 'Temples', pairs: [{ with: 'pkg-b', text: 'Far' }] },
    'junk',
  ],
  ideas: [{ id: 'i1', package: 'pkg-a' }, { id: 'i2' }, { id: 'i3', package: 'pkg-a' }],
};

test('packages filter by city and skip junk', () => {
  assert.deepEqual(packagesOf(trip).map((p) => p.id), ['pkg-a', 'pkg-b', 'pkg-c']);
  assert.deepEqual(packagesOf(trip, 'kyoto').map((p) => p.id), ['pkg-c']);
  assert.deepEqual(packagesOf({ ideas: [] }), []);
});

test('an idea finds its package, and a package its ideas', () => {
  assert.equal(packageOf(trip, trip.ideas[0]).name, 'East');
  assert.equal(packageOf(trip, trip.ideas[1]), null);
  assert.deepEqual(packageIdeas(trip, trip.packages[0]).map((i) => i.id), ['i1', 'i3']);
});

test('pairs show on both sides and drop unknown packages', () => {
  assert.deepEqual(pairsFor(trip, trip.packages[0]).map((p) => p.id), ['pkg-b']);
  assert.deepEqual(pairsFor(trip, trip.packages[1]).map((p) => [p.id, p.text]), [['pkg-a', 'Close'], ['pkg-c', 'Far']]);
});
