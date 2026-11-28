import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a DOM for dom.js's append logic.
class FakeNode {}
globalThis.Node = FakeNode;
globalThis.document = { createTextNode: (text) => Object.assign(new FakeNode(), { text }) };
const { add } = await import('../js/dom.js');

const fakeEl = () => Object.assign(new FakeNode(), { kids: [], append(x) { this.kids.push(x); } });

test('add() skips false, null and undefined, so `cond && el` never prints "false"', () => {
  const el = fakeEl();
  const child = fakeEl();
  const out = add(el, 'a', false, null, undefined, [child, false, ['b']], 0);
  assert.equal(out, el);
  assert.deepEqual(el.kids.map((k) => (k === child ? 'child' : k.text)), ['a', 'child', 'b', '0']);
});
