import { normalize, DataError } from './model.js';
import { applyOp } from './ops.js';
import { safeStorage } from './safe.js';

const CACHE_KEY = 'hanami:cache';
const LOCAL_KEY = 'hanami:local';
const BACKOFF_MS = [300, 900, 2000];
const ATTEMPTS = 4;

export class AuthError extends Error {
  constructor(status) {
    super(`GitHub refused the key (${status})`);
    this.name = 'AuthError';
    this.status = status;
  }
}
export class NetError extends Error {
  constructor(message = 'No connection') {
    super(message);
    this.name = 'NetError';
  }
}
export class ConflictError extends Error {
  constructor() {
    super('Kept clashing with another save');
    this.name = 'ConflictError';
  }
}

export const encodeUtf8B64 = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

export const decodeUtf8B64 = (b64) => {
  const bin = atob(String(b64).replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

const parseTrip = (text) => {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new DataError("The trip file isn't valid JSON.");
  }
  return normalize(raw);
};

const isAuthStatus = (s) => s === 401 || s === 403 || s === 404;
const serialize = (trip) => `${JSON.stringify(trip, null, 2)}\n`;

export class GitHubStore {
  constructor({ owner, repo, path = 'trip.json', branch = 'main', token, fetch, sleep, timeoutMs = 15000 }) {
    this.base = `https://api.github.com/repos/${owner}/${repo}/contents/`;
    this.url = `${this.base}${path}`;
    this.branch = branch;
    this.token = token;
    this.fetch = fetch || globalThis.fetch.bind(globalThis);
    this.sleep = sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.timeoutMs = timeoutMs;
    this.current = null;
    this.saves = 0;
  }

  headers() {
    return { Authorization: `Bearer ${this.token}`, Accept: 'application/vnd.github+json' };
  }

  async request(url, opts, accept) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), this.timeoutMs);
    const headers = accept ? { ...this.headers(), Accept: accept } : this.headers();
    try {
      return await this.fetch(url, { ...opts, headers, cache: 'no-store', signal: abort.signal });
    } catch {
      throw new NetError(abort.signal.aborted ? 'GitHub took too long to answer' : 'No connection');
    } finally {
      clearTimeout(timer);
    }
  }

  async load() {
    const savesBefore = this.saves;
    const res = await this.request(`${this.url}?ref=${this.branch}`, {});
    if (isAuthStatus(res.status)) throw new AuthError(res.status);
    if (!res.ok) throw new NetError(`GitHub answered ${res.status}`);
    const json = await res.json();
    const loaded = { trip: parseTrip(decodeUtf8B64(json.content || '')), sha: json.sha };
    if (this.saves !== savesBefore && this.current) return this.current; // a save landed meanwhile: ours is newer
    this.current = loaded;
    return this.current;
  }

  async commit(op, by) {
    if (!this.current) await this.load();
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const { trip, changed, message } = applyOp(this.current.trip, op, by);
      if (!changed) return { ...this.current, changed: false };
      const res = await this.request(this.url, {
        method: 'PUT',
        body: JSON.stringify({ message, content: encodeUtf8B64(serialize(trip)), sha: this.current.sha, branch: this.branch }),
      });
      if (res.ok) {
        const json = await res.json();
        this.saves++;
        this.current = { trip, sha: json.content.sha };
        return { ...this.current, changed: true };
      }
      if (isAuthStatus(res.status)) throw new AuthError(res.status);
      if (res.status !== 409 && res.status !== 422) throw new NetError(`GitHub answered ${res.status}`);
      if (attempt < ATTEMPTS - 1) {
        await this.sleep(BACKOFF_MS[attempt]);
        await this.load();
      }
    }
    throw new ConflictError();
  }

  // Photos live next to trip.json, as photos/<name>.jpg. Each upload is a new file, so it never clashes.
  fileUrl(path) {
    if (!PHOTO_PATH.test(path)) throw new Error(`Not a photo path: ${path}`);
    return `${this.base}${path}`;
  }

  async putFile(path, base64, message) {
    const res = await this.request(this.fileUrl(path), { method: 'PUT', body: JSON.stringify({ message, content: base64, branch: this.branch }) });
    if (isAuthStatus(res.status)) throw new AuthError(res.status);
    if (!res.ok) throw new NetError(`GitHub answered ${res.status}`);
  }

  async readFile(path) {
    const res = await this.request(`${this.fileUrl(path)}?ref=${this.branch}`, {}, 'application/vnd.github.raw+json');
    if (!res.ok) throw new NetError(`GitHub answered ${res.status}`);
    return res.blob();
  }
}

export const PHOTO_PATH = /^photos\/[a-z0-9][a-z0-9._-]*\.(jpe?g|png|webp)$/i;

export class LocalStore {
  constructor({ seedUrl = '../data/trip.json', fetch, storage = safeStorage } = {}) {
    this.seedUrl = seedUrl;
    this.fetch = fetch || globalThis.fetch.bind(globalThis);
    this.storage = storage;
    this.current = null;
  }

  async load() {
    const saved = this.storage.get(LOCAL_KEY);
    if (saved) {
      try {
        this.current = { trip: parseTrip(saved), sha: 'local' };
        return this.current;
      } catch {
        this.storage.remove(LOCAL_KEY);
      }
    }
    let res;
    try {
      res = await this.fetch(this.seedUrl, { cache: 'no-store' });
    } catch {
      throw new NetError();
    }
    if (!res.ok) throw new NetError(`Couldn't load ${this.seedUrl} (${res.status})`);
    this.current = { trip: parseTrip(await res.text()), sha: 'local' };
    return this.current;
  }

  async commit(op, by) {
    if (!this.current) await this.load();
    const { trip, changed } = applyOp(this.current.trip, op, by);
    if (changed) {
      this.storage.set(LOCAL_KEY, JSON.stringify(trip));
      this.current = { trip, sha: 'local' };
    }
    return { ...this.current, changed };
  }

  // The local preview reads photos from ../data/photos/ and can't add new ones.
  async putFile() {
    throw new NetError('Photos can only be added on the live site');
  }

  async readFile(path) {
    if (!PHOTO_PATH.test(path)) throw new Error(`Not a photo path: ${path}`);
    const res = await this.fetch(new URL(path, new URL(this.seedUrl, globalThis.location?.href)).href);
    if (!res.ok) throw new NetError(`Couldn't load ${path}`);
    return res.blob();
  }

  reset() {
    this.storage.remove(LOCAL_KEY);
    this.current = null;
  }
}

export const readCache = (storage = safeStorage) => {
  const text = storage.get(CACHE_KEY);
  if (!text) return null;
  try {
    return parseTrip(text);
  } catch {
    return null;
  }
};

export const writeCache = (trip, storage = safeStorage) => storage.set(CACHE_KEY, JSON.stringify(trip));
export const clearCache = (storage = safeStorage) => storage.remove(CACHE_KEY);
