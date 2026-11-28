import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('..', import.meta.url));
const walk = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : [];
});

test('the page shows English only: no kanji or kana in what the site renders', () => {
  for (const f of [join(site, 'index.html'), ...walk(join(site, 'js'))]) {
    assert.doesNotMatch(readFileSync(f, 'utf8'), /[぀-ヿ㐀-鿿]/, f);
  }
});

test('the old pond and city drawings are gone', () => {
  const files = readdirSync(join(site, 'js'));
  assert.ok(!files.includes('pond.js'), 'js/pond.js still exists');
  assert.ok(!files.includes('motifs.js'), 'js/motifs.js still exists');
});
