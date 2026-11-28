import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dom = readFileSync(new URL('../js/dom.js', import.meta.url), 'utf8');
const helpers = [...dom.matchAll(/^export const (\w+)/gm)].map((m) => m[1]);
const viewDir = new URL('../js/views/', import.meta.url);
const files = ['../app.js', ...readdirSync(viewDir).filter((f) => f.endsWith('.js'))];

// A local `const add = ...` inside a view once hid dom.js's add(), so add(body, ...) saved a blank plan.
test('no view declares a local name that hides a dom.js helper', () => {
  assert.ok(helpers.includes('add') && helpers.includes('h'), 'dom.js exports not found');
  for (const f of files) {
    const src = readFileSync(new URL(f, viewDir), 'utf8');
    for (const name of helpers) {
      assert.doesNotMatch(src, new RegExp(`\\b(const|let|var|function)\\s+${name}\\b(?!\\s*,)`), `${f} declares its own "${name}"`);
    }
  }
});
