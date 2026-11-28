import { readFileSync } from 'node:fs';
import { validateTrip } from '../js/validate.js';

const path = process.argv[2];
if (!path) {
  console.error('Usage: node tools/check-trip.js path/to/trip.json');
  process.exit(2);
}

let raw;
try {
  raw = JSON.parse(readFileSync(path, 'utf8'));
} catch (e) {
  console.error(`Can't read ${path}: ${e.message}`);
  process.exit(1);
}

const problems = validateTrip(raw);
if (problems.length) {
  console.error(`${problems.length} problem(s) in ${path}:`);
  for (const p of problems) console.error(`- ${p}`);
  process.exit(1);
}
console.log(`${path} looks good.`);
