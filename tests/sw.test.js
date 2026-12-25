import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const src = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const shell = [...src.match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

test('every file the offline cache lists exists, so install never fails', () => {
  assert.ok(shell.length > 10, 'SHELL list not found');
  for (const p of shell.filter((x) => x !== './')) {
    assert.ok(existsSync(new URL(`../${p.slice(2)}`, import.meta.url)), `${p} is listed in sw.js but missing`);
  }
});

test('the cache version is bumped for the taxi card', () => {
  assert.match(src, /const CACHE = 'hanami-shell-v44';/);
});

test('install fetches fresh copies, not whatever the browser cache holds', () => {
  // After a deploy that deletes files, a stale app.js from the HTTP cache would import a file that no longer exists.
  assert.match(src, /new Request\(\w+, \{ cache: 'reload' \}\)/);
});

test('the new modules and art are cached for offline use', () => {
  for (const p of ['./js/journal.js', './js/art.js', './art/wash-mist.svg', './art/wash-moonlit.svg']) assert.ok(shell.includes(p), p);
});

test('the greeting, next-stop and look-forward helpers are cached for offline use', () => {
  assert.ok(shell.includes('./js/moments.js'));
});

test('the taxi card is cached for offline use', () => {
  assert.ok(shell.includes('./js/views/taxi.js'));
});

test('the Food tab is cached for offline use', () => {
  assert.ok(shell.includes('./js/views/food.js'));
  assert.ok(shell.includes('./js/views/meals.js'));
});

test('the packages module is cached for offline use', () => {
  assert.ok(shell.includes('./js/packages.js'));
});

test('the Shopping tab is cached for offline use', () => {
  assert.ok(shell.includes('./js/views/shopping.js'));
  assert.ok(shell.includes('./js/shoplist.js'));
});

test('food photos are cached for offline use and survive app updates', () => {
  assert.ok(shell.includes('./js/photos.js'));
  assert.match(src, /k !== CACHE && k !== PHOTOS/);
});
