export const safeUrl = (input) => {
  if (typeof input !== 'string') return null;
  const s = input.trim();
  if (!/^https:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && u.hostname ? u.href : null;
  } catch {
    return null;
  }
};

const hostOf = (url) => {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
};

export const linkKind = (url) => {
  const host = hostOf(url);
  if (!host) return 'web';
  if (/(^|\.)instagram\.com$/.test(host) || host === 'instagr.am') return 'instagram';
  const path = new URL(url).pathname;
  if (host === 'maps.app.goo.gl' || /^maps\.google\./.test(host)) return 'maps';
  if ((host === 'goo.gl' || /(^|\.)google\.[a-z.]+$/.test(host)) && path.startsWith('/maps')) return 'maps';
  return 'web';
};

export const hostLabel = (url) => hostOf(url).replace(/^www\./, '');

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

export const newId = (prefix) => {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const rand = Array.from(bytes, (b) => ALPHABET[b % 36]).join('');
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
};

export const safeStorage = {
  get(key) {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      /* storage unavailable: page still works without it */
    }
  },
  remove(key) {
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      /* storage unavailable */
    }
  },
};
