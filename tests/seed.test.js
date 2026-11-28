import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateTrip } from '../js/validate.js';

// Checks the real trip file when it sits beside this checkout (../data/trip.json).
// To check any copy explicitly, run: node tools/check-trip.js path/to/trip.json
const seedPath = fileURLToPath(new URL('../../data/trip.json', import.meta.url));

test('the trip file beside this checkout is valid', { skip: !existsSync(seedPath) && 'no ../data/trip.json here' }, () => {
  assert.deepEqual(validateTrip(JSON.parse(readFileSync(seedPath, 'utf8'))), []);
});
