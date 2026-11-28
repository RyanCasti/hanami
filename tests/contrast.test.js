import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

const blockBody = (selector) => {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `missing ${selector} block`);
  return css.slice(start, css.indexOf('}', start));
};
const block = (selector) => {
  const body = blockBody(selector);
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1], m[2].toLowerCase()]));
};

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const over = (fg, bg, a) => fg.map((c, i) => c * a + bg[i] * (1 - a));
const luminance = (c) => {
  const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const TEXT = ['--ink', '--ink-2', '--pink', '--teal', '--amber', '--rose'];
const themes = { mist: block(':root'), moonlit: block(":root[data-theme='moonlit']") };

// What the page actually looks like behind text: the flat page, an opaque sheet, and each watercolour wash at its peak.
// Mist's paper grain is a multiply layer of violet (.25, .2, .4) at --grain-op; on average it darkens by half that.
const GRAIN = [64, 51, 102];
const backdrops = (name) => {
  const t = themes[name];
  const page = rgb(t['--page']);
  const svg = readFileSync(new URL(`../art/wash-${name}.svg`, import.meta.url), 'utf8');
  const washes = [...svg.matchAll(/fill="(#[0-9a-fA-F]{6})" fill-opacity="([\d.]+)"/g)].map((m) => over(rgb(m[1]), page, Number(m[2])));
  assert.ok(washes.length >= 4, `no washes found in wash-${name}.svg`);
  const multiply = /--grain-blend:\s*multiply/.test(name === 'mist' ? blockBody(':root') : blockBody(":root[data-theme='moonlit']"));
  const k = Number((name === 'mist' ? blockBody(':root') : blockBody(":root[data-theme='moonlit']")).match(/--grain-op:\s*([\d.]+)/)[1]) / 2;
  const grain = (c) => (multiply ? c.map((v, i) => v * (1 - k * (1 - GRAIN[i] / 255))) : c);
  return [page, rgb(t['--paper-solid']), ...washes].map(grain);
};

test('every text colour is at least 4.5:1 against the page in both themes', () => {
  for (const [name, tokens] of Object.entries(themes)) {
    for (const t of TEXT) {
      assert.ok(tokens[t], `${name} is missing ${t}`);
      const r = ratio(rgb(tokens[t]), rgb(tokens['--page']));
      assert.ok(r >= 4.5, `${name} ${t} is ${r.toFixed(2)}:1`);
    }
  }
});

test('text stays at least 4.5:1 over the watercolour washes and paper grain', () => {
  for (const name of Object.keys(themes)) {
    const bgs = backdrops(name);
    for (const t of TEXT) {
      const worst = Math.min(...bgs.map((bg) => ratio(rgb(themes[name][t]), bg)));
      assert.ok(worst >= 4.5, `${name} ${t} drops to ${worst.toFixed(2)}:1 over a wash`);
    }
  }
});

test('tinted badges, chips and toggles keep their text at least 4.5:1', () => {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map((m) => ({ sel: m[1].trim().split('\n').pop(), body: m[2] }))
    .map((r) => ({
      ...r,
      text: r.body.match(/(?:^|;|\s)color:\s*var\((--[\w-]+)\)/)?.[1],
      fill: r.body.match(/background:\s*color-mix\(in srgb, var\((--[\w-]+)\) ([\d.]+)%, (?:transparent|var\((--[\w-]+)\))\)/),
    }))
    .filter((r) => r.text && r.fill && TEXT.includes(r.text));
  assert.ok(rules.length >= 6, `expected tinted rules, found ${rules.length}`);
  for (const name of Object.keys(themes)) {
    const t = themes[name];
    for (const r of rules) {
      // An opaque base (e.g. var(--paper-solid)) hides whatever is behind; a transparent tint sits on every backdrop.
      const bases = r.fill[3] ? [rgb(t[r.fill[3]])] : backdrops(name);
      for (const bg of bases) {
        const fill = over(rgb(t[r.fill[1]]), bg, Number(r.fill[2]) / 100);
        const got = ratio(rgb(t[r.text]), fill);
        assert.ok(got >= 4.5, `${name} ${r.sel}: ${r.text} on ${r.fill[1]} ${r.fill[2]}% is ${got.toFixed(2)}:1`);
      }
    }
  }
});

test('the faint grey is never used for text on Mist', () => {
  assert.ok(ratio(rgb(themes.mist['--ink-3']), rgb(themes.mist['--page'])) < 4.5, 'if --ink-3 passes now, this guard is stale');
  for (const rule of css.matchAll(/(^|\})\s*([^{}]+)\{([^}]*)\}/g)) {
    if (/(^|;|\s)color:\s*var\(--ink-3\)/.test(rule[3])) assert.fail(`${rule[2].trim()} uses --ink-3 for text`);
  }
});
