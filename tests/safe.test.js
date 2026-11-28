import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeUrl, linkKind, hostLabel, newId } from '../js/safe.js';

test('safeUrl accepts https and trims', () => {
  assert.equal(safeUrl('https://www.instagram.com/p/abc/'), 'https://www.instagram.com/p/abc/');
  assert.equal(safeUrl('  https://a.com  '), 'https://a.com/');
});

test('rejects non-https schemes', () => {
  assert.equal(safeUrl('javascript:alert(1)'), null);
  assert.equal(safeUrl('http://x.com'), null);
  assert.equal(safeUrl('not a url'), null);
  assert.equal(safeUrl(''), null);
  assert.equal(safeUrl(null), null);
  assert.equal(safeUrl(' JAVASCRIPT:alert(1)'), null);
});

test('linkKind recognises instagram and maps', () => {
  assert.equal(linkKind('https://www.instagram.com/p/x'), 'instagram');
  assert.equal(linkKind('https://instagr.am/x'), 'instagram');
  assert.equal(linkKind('https://www.google.com/maps/place/x'), 'maps');
  assert.equal(linkKind('https://maps.app.goo.gl/x'), 'maps');
  assert.equal(linkKind('https://goo.gl/maps/x'), 'maps');
  assert.equal(linkKind('https://tabelog.com/x'), 'web');
  assert.equal(linkKind('garbage'), 'web');
});

test('hostLabel drops www', () => {
  assert.equal(hostLabel('https://www.tabelog.com/a'), 'tabelog.com');
});

test('newId has prefix, time and random parts', () => {
  const a = newId('idea');
  const b = newId('idea');
  assert.match(a, /^idea-[a-z0-9]+-[a-z0-9]{4}$/);
  assert.notEqual(a, b);
});
