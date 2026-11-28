import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeUtf8B64, decodeUtf8B64, GitHubStore, LocalStore,
  AuthError, NetError, ConflictError, readCache, writeCache, clearCache,
} from '../js/store.js';
import { DataError } from '../js/model.js';

const TRIP = {
  version: 1,
  people: [{ id: 'p1', name: 'Ana' }, { id: 'p2', name: 'Ben' }],
  todos: [{ id: 't1', text: 'eSIM', group: 'admin', done: false, doneBy: null }],
};
const URL_ = 'https://api.github.com/repos/ana/trip-data/contents/trip.json';

// A tiny stand-in for the GitHub contents API: it holds the file and rejects stale shas with 409.
const fakeGitHub = (initial, { beforePut } = {}) => {
  const server = { text: JSON.stringify(initial), sha: 'sha-1', n: 1, calls: [] };
  server.fetch = async (url, opts = {}) => {
    server.calls.push({ url, ...opts });
    const method = opts.method || 'GET';
    if (method === 'GET') {
      const b64 = encodeUtf8B64(server.text).replace(/(.{60})/g, '$1\n');
      return new Response(JSON.stringify({ content: b64, sha: server.sha }), { status: 200 });
    }
    beforePut?.(server);
    const body = JSON.parse(opts.body);
    if (body.sha !== server.sha) return new Response('{"message":"conflict"}', { status: 409 });
    server.text = decodeUtf8B64(body.content);
    server.sha = `sha-${++server.n}`;
    return new Response(JSON.stringify({ content: { sha: server.sha } }), { status: 200 });
  };
  server.puts = () => server.calls.filter((c) => c.method === 'PUT');
  server.trip = () => JSON.parse(server.text);
  return server;
};

const store = (server, extra = {}) =>
  new GitHubStore({ owner: 'ana', repo: 'trip-data', token: 'tok', fetch: server.fetch, sleep: async () => {}, ...extra });

const memStorage = () => {
  const m = new Map();
  return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, String(v)), remove: (k) => m.delete(k) };
};

test('utf8 base64 round-trips kanji and emoji', () => {
  const s = '東京 ♨ 🍣 Gōra';
  assert.equal(decodeUtf8B64(encodeUtf8B64(s)), s);
  assert.equal(decodeUtf8B64(encodeUtf8B64(s).replace(/(.{4})/g, '$1\n')), s);
});

test('load sends one authenticated uncached GET and normalizes', async () => {
  const gh = fakeGitHub(TRIP);
  const { trip, sha } = await store(gh).load();
  assert.equal(gh.calls.length, 1);
  assert.equal(gh.calls[0].url, `${URL_}?ref=main`);
  assert.equal(gh.calls[0].headers.Authorization, 'Bearer tok');
  assert.equal(gh.calls[0].cache, 'no-store');
  assert.equal(sha, 'sha-1');
  assert.deepEqual(trip.ideas, []);
});

test('commit PUTs the change with the loaded sha', async () => {
  const gh = fakeGitHub(TRIP);
  const s = store(gh);
  await s.load();
  const r = await s.commit({ type: 'setTodoDone', id: 't1', done: true }, 'p1');
  assert.equal(gh.puts().length, 1);
  const body = JSON.parse(gh.puts()[0].body);
  assert.equal(body.sha, 'sha-1');
  assert.equal(body.branch, 'main');
  assert.equal(body.message, 'Ana: ticked "eSIM"');
  assert.equal(gh.trip().todos[0].done, true);
  assert.equal(r.sha, 'sha-2');
  assert.equal(r.changed, true);
});

test('retries on 409 and re-applies op to fresh data', async () => {
  let once = false;
  const gh = fakeGitHub(TRIP, {
    beforePut: (server) => {
      if (once) return;
      once = true; // the other phone saves first
      const t = JSON.parse(server.text);
      t.todos.push({ id: 't2', text: 'Pack', group: 'admin', done: false, doneBy: null });
      server.text = JSON.stringify(t);
      server.sha = `sha-${++server.n}`;
    },
  });
  const s = store(gh);
  await s.load();
  await s.commit({ type: 'setTodoDone', id: 't1', done: true }, 'p1');
  const final = gh.trip();
  assert.equal(final.todos.length, 2, "other phone's to-do survives");
  assert.equal(final.todos.find((t) => t.id === 't1').done, true, 'our tick survives');
  assert.equal(gh.puts().length, 2);
});

test('four conflicts in a row reject with ConflictError', async () => {
  const gh = fakeGitHub(TRIP, { beforePut: (server) => { server.sha = `sha-${++server.n}`; } });
  const s = store(gh);
  await assert.rejects(s.commit({ type: 'setTodoDone', id: 't1', done: true }, 'p1'), ConflictError);
  assert.equal(gh.puts().length, 4);
});

test('maps 401 to AuthError', async () => {
  const fetch = async () => new Response('{}', { status: 401 });
  await assert.rejects(store({ fetch }).load(), AuthError);
});

test('an unchanged op sends no PUT', async () => {
  const gh = fakeGitHub(TRIP);
  const s = store(gh);
  const r = await s.commit({ type: 'setTodoDone', id: 't1', done: false }, 'p1');
  assert.equal(r.changed, false);
  assert.equal(gh.puts().length, 0);
});

test('fetch rejecting gives NetError', async () => {
  const fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(store({ fetch }).load(), NetError);
});

test('a file that is not JSON gives DataError', async () => {
  const fetch = async () => new Response(JSON.stringify({ content: encodeUtf8B64('{oops'), sha: 'x' }), { status: 200 });
  await assert.rejects(store({ fetch }).load(), DataError);
});

test('a request that never answers fails as NetError', async () => {
  const fetch = (url, opts) => new Promise((_, reject) => {
    opts.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  });
  await assert.rejects(store({ fetch }, { timeoutMs: 20 }).load(), NetError);
});

test('a slow load that lands after a save does not roll the store back', async () => {
  const gh = fakeGitHub(TRIP);
  let release;
  const gate = new Promise((r) => { release = r; });
  let gets = 0;
  const fetch = async (url, opts = {}) => {
    if ((opts.method || 'GET') === 'GET' && ++gets === 2) {
      const stale = await gh.fetch(url, opts); // snapshot taken before the save
      await gate;
      return stale;
    }
    return gh.fetch(url, opts);
  };
  const s = store({ fetch });
  await s.load();
  const slow = s.load();
  await s.commit({ type: 'setTodoDone', id: 't1', done: true }, 'p1');
  release();
  const r = await slow;
  assert.equal(s.current.sha, 'sha-2');
  assert.equal(r.sha, 'sha-2');
  assert.equal(r.trip.todos[0].done, true);
});

test('LocalStore loads the seed, then keeps edits in storage', async () => {
  let fetches = 0;
  const fetch = async () => { fetches++; return new Response(JSON.stringify(TRIP), { status: 200 }); };
  const storage = memStorage();
  const a = new LocalStore({ fetch, storage });
  await a.load();
  await a.commit({ type: 'setTodoDone', id: 't1', done: true }, 'p1');
  const b = new LocalStore({ fetch, storage });
  const { trip } = await b.load();
  assert.equal(trip.todos[0].done, true);
  assert.equal(fetches, 1);
  b.reset();
  assert.equal(storage.get('hanami:local'), null);
});

test('cache round-trips and clears', () => {
  const storage = memStorage();
  assert.equal(readCache(storage), null);
  writeCache(TRIP, storage);
  assert.equal(readCache(storage).todos[0].text, 'eSIM');
  storage.set('hanami:cache', '{broken');
  assert.equal(readCache(storage), null);
  clearCache(storage);
  assert.equal(storage.get('hanami:cache'), null);
});
