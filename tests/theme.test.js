import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { THEME_CHOICES, readChoice, resolveTheme, themeColor } from '../js/theme.js';

test('choices are mist, moonlit and auto', () => {
  assert.deepEqual(THEME_CHOICES, ['mist', 'moonlit', 'auto']);
});

test('missing or unknown choice is mist; old values map across', () => {
  assert.equal(readChoice(null), 'mist');
  assert.equal(readChoice('pink'), 'mist');
  assert.equal(readChoice('day'), 'mist');
  assert.equal(readChoice('night'), 'moonlit');
  assert.equal(readChoice('moonlit'), 'moonlit');
  assert.equal(readChoice('auto'), 'auto');
});

test('auto follows the device, the others are fixed', () => {
  assert.equal(resolveTheme('auto', true), 'mist');
  assert.equal(resolveTheme('auto', false), 'moonlit');
  assert.equal(resolveTheme('mist', false), 'mist');
  assert.equal(resolveTheme('moonlit', true), 'moonlit');
});

test('status bar colour per theme', () => {
  assert.equal(themeColor('mist'), '#f4f2f7');
  assert.equal(themeColor('moonlit'), '#15142a');
});

const runBoot = (stored, prefersLight) => {
  const src = readFileSync(new URL('../js/theme-boot.js', import.meta.url), 'utf8');
  const meta = { content: '', setAttribute(k, v) { this[k] = v; } };
  const documentElement = { dataset: {} };
  const sandbox = {
    localStorage: { getItem: () => stored },
    document: { documentElement, querySelector: () => meta },
  };
  sandbox.window = { matchMedia: () => ({ matches: prefersLight }) };
  vm.runInNewContext(src, sandbox);
  return { theme: documentElement.dataset.theme, color: meta.content };
};

test('the boot script applies the same rule as theme.js', () => {
  for (const stored of [null, 'day', 'night', 'pink', 'mist', 'moonlit', 'auto']) {
    for (const prefersLight of [true, false]) {
      const expected = resolveTheme(readChoice(stored), prefersLight);
      const got = runBoot(stored, prefersLight);
      assert.equal(got.theme, expected, `${stored} / light=${prefersLight}`);
      assert.equal(got.color, themeColor(expected), `${stored} / light=${prefersLight} colour`);
    }
  }
});
