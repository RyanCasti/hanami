import { h, clear } from './dom.js';
import { icon } from './icons.js';
import { openSheet, confirmSheet, field } from './sheet.js';
import { readChoice, resolveTheme, themeColor } from './theme.js';
import { GitHubStore, LocalStore, AuthError, NetError, ConflictError, readCache, writeCache, clearCache } from './store.js';
import { DataError, cityOf, personName } from './model.js';
import { photoSrc, uploadPhoto, forgetPhotos } from './photos.js';
import { applyOp } from './ops.js';
import { safeStorage } from './safe.js';
import { countdown, todayIso } from './dates.js';
import { titleWords, datesLine } from './journal.js';
import { emblem, branch } from './art.js';
import { greeting } from './moments.js';
import { petalFall } from './fx.js';
import * as days from './views/days.js';
import * as ideas from './views/ideas.js';
import * as food from './views/food.js';
import * as todos from './views/todos.js';
import * as stays from './views/stays.js';
import * as shopping from './views/shopping.js';

const DATA_REPO = { owner: 'RyanCasti', repo: 'hanami-data' };
const SYNC_MS = 60000;
const TABS = [
  { id: 'days', label: 'Days', rail: 'All days', view: days },
  { id: 'ideas', label: 'Ideas', rail: 'Filter ideas by city', view: ideas },
  { id: 'food', label: 'Food', rail: 'Filter food by city', view: food },
  { id: 'todo', label: 'To-do', rail: 'To-do groups', view: todos },
  { id: 'shopping', label: 'Shop', rail: 'Shopping list', view: shopping },
  { id: 'stays', label: 'Stays', rail: 'Stays index', view: stays },
];

const TAB_ICON = { food: 'bowl' };

const $ = (id) => document.getElementById(id);
const isLocalHost = ['localhost', '127.0.0.1'].includes(location.hostname);
const forceGithub = isLocalHost && new URLSearchParams(location.search).get('mode') === 'github';
const mode = isLocalHost && !forceGithub ? 'local' : 'github';

const state = {
  store: null,
  trip: null,
  sha: null,
  me: safeStorage.get('hanami:me'),
  tab: TABS.some((t) => t.id === safeStorage.get('hanami:tab')) ? safeStorage.get('hanami:tab') : 'days',
  tabArg: null,
  readOnly: false,
  pending: [],
  queue: Promise.resolve(),
  lastSync: null,
};

/* ---------- theme ---------- */

const lightQuery = globalThis.matchMedia?.('(prefers-color-scheme: light)');
const THEME_OPTIONS = [
  { value: 'mist', label: 'Mist' },
  { value: 'moonlit', label: 'Moonlit' },
  { value: 'auto', label: 'Match device' },
];

const applyTheme = (choice) => {
  const resolved = resolveTheme(choice, Boolean(lightQuery?.matches));
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.themeChoice = choice;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColor(resolved));
};

const setTheme = (choice) => {
  safeStorage.set('hanami:theme', choice);
  applyTheme(choice);
};

/* ---------- status pill ---------- */

let statusTimer = null;
const setStatus = (text, tone = 'quiet', sticky = false, ms = 1800) => {
  const el = $('status');
  clearTimeout(statusTimer);
  el.textContent = text || '';
  el.dataset.tone = tone;
  el.classList.toggle('show', Boolean(text));
  if (text && !sticky) statusTimer = setTimeout(() => el.classList.remove('show'), ms);
};

/* ---------- header ---------- */

const countdownText = (trip) => {
  if (!trip.trip.start || !trip.trip.end) return '';
  const c = countdown(trip, todayIso());
  const first = cityOf(trip, trip.days[0]?.city)?.name || trip.trip.title || 'the trip';
  if (c.phase === 'before') return c.days === 1 ? `Tomorrow: ${first}` : `${c.days} days until ${first}`;
  if (c.phase === 'during') {
    const day = trip.days.find((d) => d.date === todayIso());
    const city = cityOf(trip, day?.city)?.name;
    return `Day ${c.day} of ${c.total}${city ? `, ${city}` : ''}`;
  }
  return 'Okaeri. Welcome home.';
};

const dot = () => h('span', { class: 'dot', 'aria-hidden': 'true' }, '·');

const renderHeader = () => {
  const { trip } = state;
  const words = titleWords(trip);
  const title = clear($('title'));
  title.setAttribute('aria-label', words.join(' '));
  // A zero-width space after each dot lets a longer title wrap between words on a narrow phone.
  title.append(dot(), ...words.flatMap((w) => [h('span', { class: 'word' }, w), dot(), '​']));
  $('dates').textContent = datesLine(trip);
  $('countdown').textContent = trip ? countdownText(trip) : '';
};

/* ---------- tabs and views ---------- */

const renderTabs = () => {
  const nav = $('tabs');
  nav.hidden = false;
  clear(nav).append(
    ...TABS.map((t) =>
      h('button', {
        type: 'button',
        class: 'tab',
        'aria-label': t.label,
        'aria-current': t.id === state.tab ? 'page' : null,
        // Days, tapped again while you're on it, comes back to today.
        on: { click: () => go(t.id, t.id === 'days' && state.tab === 'days' ? todayIso() : null) },
      }, icon(TAB_ICON[t.id] || t.id), h('span', {}, t.label))),
  );
};

const ctx = () => ({
  trip: state.trip,
  me: state.me,
  readOnly: state.readOnly,
  mode,
  commit,
  go,
  notify: (text, tone) => setStatus(text, tone),
  photoSrc: (value) => photoSrc(() => state.store, value),
  uploadPhoto: (ideaId, blob, title) => {
    if (!state.store || state.readOnly) return Promise.reject(new Error("you're offline"));
    return uploadPhoto(state.store, ideaId, blob, `${personName(state.trip, state.me)}: added a photo for "${title}"`);
  },
});

const render = () => {
  renderHeader();
  if (!state.trip) return;
  renderTabs();
  const tab = TABS.find((t) => t.id === state.tab) || TABS[0];
  const main = $('view');
  const rail = $('rail');
  // Redrawing the same tab (after a save, a drag or a sync) keeps the page where it was. Holding the
  // old height while the tab is rebuilt stops the browser, Safari above all, jumping back to the top.
  const same = main.dataset.tab === tab.id;
  const scrolled = same ? [document.scrollingElement, document.body].filter(Boolean).map((el) => [el, el.scrollTop]) : [];
  if (same) main.style.minHeight = `${main.offsetHeight}px`;
  main.dataset.tab = tab.id;
  rail.dataset.tab = tab.id;
  rail.setAttribute('aria-label', tab.rail);
  rail.hidden = false;
  clear(main);
  clear(rail);
  state.renderedOn = todayIso();
  try {
    tab.view.render({ main, rail }, ctx(), { arg: state.tabArg });
  } catch (err) {
    console.error(err);
    clear(rail);
    clear(main).append(h('div', { class: 'empty' },
      h('strong', {}, "This tab couldn't be shown"),
      `Something in the trip file doesn't fit here (${err.message}). The other tabs may still work. Run tools/check-trip.js on trip.json to find it.`));
  }
  state.tabArg = null;
  for (const [el, top] of scrolled) if (el.scrollTop !== top) el.scrollTop = top;
  main.style.minHeight = '';
};

// Typing in the page itself (a rank number, say): a sync that redraws would throw the text away.
const typingInView = () => {
  const el = document.activeElement;
  return Boolean(el && $('view').contains(el) && el.matches('input, textarea, select, [contenteditable="true"]'));
};

function go(tab, arg = null) {
  const changed = tab !== state.tab;
  state.tab = tab;
  state.tabArg = arg;
  safeStorage.set('hanami:tab', tab);
  render();
  if (changed) window.scrollTo({ top: 0, behavior: 'instant' });
}

/* ---------- saving ---------- */

const replayPending = (trip) => state.pending.reduce((t, op) => applyOp(t, op, state.me).trip, trip);

function commit(op) {
  if (state.readOnly) {
    setStatus("You're offline, so changes can't be saved yet", 'warn');
    return Promise.resolve(false);
  }
  const optimistic = applyOp(state.trip, op, state.me);
  if (!optimistic.changed) return Promise.resolve(true);
  state.pending.push(op);
  state.trip = optimistic.trip;
  render();
  setStatus('Saving…', 'quiet', true);
  const run = async () => {
    if (!state.store) {
      state.pending = state.pending.filter((p) => p !== op);
      return false;
    }
    try {
      const r = await state.store.commit(op, state.me);
      state.pending = state.pending.filter((p) => p !== op);
      state.sha = r.sha;
      state.trip = replayPending(r.trip);
      state.lastSync = Date.now();
      if (mode === 'github' && !state.pending.length) writeCache(r.trip);
      if (!state.pending.length) setStatus('Saved');
      render();
      return true;
    } catch (e) {
      state.pending = state.pending.filter((p) => p !== op);
      state.trip = replayPending(state.store?.current?.trip || state.trip);
      render();
      if (e instanceof AuthError) showLock('Your key stopped working. Paste a new one to keep saving.');
      else if (e instanceof NetError) setStatus("Couldn't save: no connection. Try again in a moment", 'warn', true);
      else if (e instanceof ConflictError) setStatus("Couldn't save: someone else was saving at the same time. Try again", 'warn', true);
      else setStatus(`Couldn't save: ${e.message}`, 'warn', true);
      return false;
    }
  };
  const result = state.queue.then(run);
  state.queue = result.catch(() => {});
  return result;
}

/* ---------- syncing ---------- */

// Runs in the same queue as saves, so a load never overlaps a save and never undoes one.
const sync = ({ force = false } = {}) => {
  const run = async () => {
    if (!state.store) return 'locked';
    if (!force && (document.visibilityState !== 'visible' || document.querySelector('dialog.sheet[open]') || typingInView())) return 'skipped';
    if (state.pending.length) return 'skipped';
    try {
      const { trip, sha } = await state.store.load();
      state.lastSync = Date.now();
      if (state.pending.length) return 'skipped';
      if (state.readOnly) {
        state.readOnly = false;
        setStatus('Back online');
      }
      if (sha !== state.sha) {
        state.trip = trip;
        state.sha = sha;
        if (mode === 'github') writeCache(trip);
        render();
      }
      return 'ok';
    } catch (e) {
      if (e instanceof AuthError) {
        showLock('Your key stopped working. Paste a new one to keep saving.');
        return 'locked';
      }
      return e instanceof DataError ? 'bad-file' : 'offline';
    }
  };
  const result = state.queue.then(run);
  state.queue = result.catch(() => {});
  return result;
};

const SYNC_MESSAGES = {
  ok: ['Up to date', 'quiet'],
  offline: ["Can't reach GitHub right now", 'warn'],
  'bad-file': ['The trip file has a mistake, so this copy stays as it is', 'warn'],
  skipped: ['Still saving, try again in a moment', 'warn'],
};

/* ---------- who's this ---------- */

const ensureMe = () => {
  if (state.trip.people.some((p) => p.id === state.me)) return;
  openSheet({
    title: "Who's this?",
    dismissible: false,
    build: (body, close) => {
      body.append(
        h('p', { class: 'sheet-text' }, 'Pick your name once on this device. Your ideas and ticks will show it.'),
        h('div', { class: 'who' },
          ...state.trip.people.map((p) =>
            h('button', {
              type: 'button',
              class: 'who-btn',
              on: {
                click: () => {
                  state.me = p.id;
                  safeStorage.set('hanami:me', p.id);
                  close();
                  render();
                },
              },
            }, h('span', { class: 'who-initial', 'aria-hidden': 'true' }, (p.name || '?').slice(0, 1)), p.name))),
      );
    },
  });
};

/* ---------- the first open of the day ---------- */

const greetOnce = () => {
  const today = todayIso();
  if (!state.trip || document.querySelector('dialog.sheet[open]') || safeStorage.get('hanami:greeted') === today) return;
  const me = state.trip.people.find((p) => p.id === state.me);
  if (!me) return;
  safeStorage.set('hanami:greeted', today);
  petalFall();
  if (!state.readOnly) setStatus(greeting(state.trip, me.name, today, new Date().getHours()), 'quiet', false, 4500);
};

/* ---------- settings ---------- */

const ago = (t) => {
  if (!t) return 'not yet';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

const openSettings = () => {
  openSheet({
    title: 'Settings',
    build: (body, close) => {
      const names = state.trip.people.map((p) => ({ p, input: h('input', { class: 'input', value: p.name, maxLength: 30, autocomplete: 'off' }) }));
      body.append(
        h('section', { class: 'settings-block' },
          h('h3', {}, 'This device belongs to'),
          h('div', { class: 'who compact' },
            ...state.trip.people.map((p) =>
              h('button', {
                type: 'button',
                class: 'who-btn',
                'aria-pressed': String(p.id === state.me),
                on: {
                  click: () => {
                    state.me = p.id;
                    safeStorage.set('hanami:me', p.id);
                    close();
                    render();
                  },
                },
              }, h('span', { class: 'who-initial', 'aria-hidden': 'true' }, (p.name || '?').slice(0, 1)), p.name)))),
        h('section', { class: 'settings-block' },
          h('h3', {}, 'Theme'),
          h('div', { class: 'chips', role: 'group', 'aria-label': 'Theme' },
            ...THEME_OPTIONS.map((opt) =>
              h('button', {
                type: 'button',
                class: 'chip',
                dataset: { theme: opt.value },
                'aria-pressed': String(readChoice(safeStorage.get('hanami:theme')) === opt.value),
                on: {
                  click: (e) => {
                    setTheme(opt.value);
                    for (const b of e.currentTarget.parentElement.children) b.setAttribute('aria-pressed', String(b.dataset.theme === opt.value));
                  },
                },
              }, opt.label))),
          h('p', { class: 'muted' }, 'Saved in this browser only.')),
        h('section', { class: 'settings-block' },
          h('h3', {}, 'Names'),
          ...names.map(({ input }, i) => field(`Person ${i + 1}`, input)),
          h('button', {
            type: 'button',
            class: 'btn',
            disabled: state.readOnly,
            on: {
              click: async () => {
                for (const { p, input } of names) await commit({ type: 'renamePerson', id: p.id, name: input.value });
                close();
              },
            },
          }, 'Save names')),
        h('section', { class: 'settings-block' },
          h('h3', {}, 'Sync'),
          mode === 'local' && h('p', { class: 'muted' }, 'Local preview: changes stay in this browser.'),
          mode === 'github' && !state.store && h('p', { class: 'muted' }, 'This is a read-only copy. Paste a new key to see changes and save again.'),
          mode === 'github' && !state.store && h('button', { type: 'button', class: 'btn primary', on: { click: () => { close(); showLock(); } } }, 'Paste a new key'),
          mode === 'github' && state.store && h('p', { class: 'muted' }, `Last synced ${ago(state.lastSync)}.`),
          mode === 'github' && state.store && h('button', {
            type: 'button',
            class: 'btn',
            on: {
              click: async () => {
                close();
                setStatus('Syncing…', 'quiet', true);
                const [text, tone] = SYNC_MESSAGES[await sync({ force: true })] || ['', 'quiet'];
                setStatus(text, tone);
              },
            },
          }, 'Sync now')),
        h('section', { class: 'settings-block' },
          mode === 'github'
            ? h('button', {
              type: 'button',
              class: 'btn danger',
              on: {
                click: async () => {
                  close();
                  const ok = await confirmSheet({ title: 'Forget the key?', text: 'This device will lock and forget the saved copy of the plan. You can paste the key again any time.', confirmLabel: 'Forget key', danger: true });
                  if (!ok) return;
                  safeStorage.remove('hanami:token');
                  safeStorage.remove('hanami:me');
                  clearCache();
                  await forgetPhotos();
                  location.reload();
                },
              },
            }, 'Forget key on this device')
            : h('button', {
              type: 'button',
              class: 'btn danger',
              on: {
                click: async () => {
                  close();
                  const ok = await confirmSheet({ title: 'Reset local data?', text: 'Throws away the edits made in this preview and reloads trip.json.', confirmLabel: 'Reset', danger: true });
                  if (!ok) return;
                  state.store.reset();
                  location.reload();
                },
              },
            }, 'Reset local data')),
      );
    },
  });
};

/* ---------- lock screen and errors ---------- */

function hideRail() {
  const rail = clear($('rail'));
  rail.hidden = true;
  delete rail.dataset.tab;
}

function showLock(message) {
  state.store = null;
  state.trip = null;
  state.pending = [];
  $('tabs').hidden = true;
  $('settings-btn').hidden = true;
  hideRail();
  setStatus('');
  renderHeader();
  const cached = readCache();
  const input = h('input', { class: 'input', type: 'password', autocomplete: 'off', spellcheck: false, placeholder: 'github_pat_…', 'aria-label': 'Key' });
  const error = h('p', { class: 'lock-error', role: 'alert' }, message || '');
  const unlock = async (e) => {
    e.preventDefault();
    const token = input.value.trim();
    if (!token) {
      error.textContent = 'Paste the key first.';
      return;
    }
    error.textContent = 'Checking…';
    const store = new GitHubStore({ ...DATA_REPO, token });
    try {
      await store.load();
    } catch (err) {
      error.textContent = err instanceof AuthError
        ? "That key didn't open the plan. Check you copied all of it and that it can read hanami-data."
        : "Can't reach GitHub right now. Check your connection and try again.";
      return;
    }
    safeStorage.set('hanami:token', token);
    start(store);
  };
  const main = clear($('view'));
  main.dataset.tab = 'lock';
  main.append(
    h('form', { class: 'lock', on: { submit: unlock } },
      h('h2', { class: 'lock-title' }, 'Paste your key to open the plan'),
      h('p', { class: 'muted' }, 'The key is saved on this device only. Nothing about the trip shows until it is.'),
      input,
      error,
      h('button', { class: 'btn primary', type: 'submit' }, 'Open the plan'),
      cached && h('button', {
        class: 'btn ghost',
        type: 'button',
        on: {
          click: () => {
            state.trip = cached;
            state.readOnly = true;
            state.me = safeStorage.get('hanami:me');
            setStatus('Read-only copy. Settings has "Paste a new key"', 'warn', true);
            showSettingsButton();
            render();
          },
        },
      }, 'Read the last saved copy')),
  );
}

const showError = (title, text, retry) => {
  hideRail();
  renderHeader();
  const main = clear($('view'));
  main.dataset.tab = 'error';
  main.append(
    h('div', { class: 'lock' },
      h('h2', { class: 'lock-title' }, title),
      h('p', { class: 'muted' }, text),
      retry && h('button', { class: 'btn primary', type: 'button', on: { click: retry } }, 'Try again')),
  );
};

/* ---------- boot ---------- */

async function start(store) {
  state.store = store;
  setStatus('Loading…', 'quiet', true);
  try {
    const { trip, sha } = await store.load();
    state.trip = trip;
    state.sha = sha;
    state.readOnly = false;
    state.lastSync = Date.now();
    if (mode === 'github') writeCache(trip);
    setStatus('');
  } catch (e) {
    if (e instanceof AuthError) return showLock('Your key stopped working. Paste a new one.');
    const bad = e instanceof DataError;
    const cached = mode === 'github' ? readCache() : null;
    if (!cached) {
      return bad
        ? showError("The trip file couldn't be read", `${e.message} Fix trip.json in hanami-data (tools/check-trip.js finds the problem), then try again.`, () => start(store))
        : showError("Can't reach the plan", `${e.message}. Check your connection, then try again.`, () => start(store));
    }
    state.trip = cached;
    state.readOnly = true;
    setStatus(bad ? 'The trip file has a mistake. Showing the last good copy' : 'Offline: showing the last saved copy', 'warn', true);
  }
  showSettingsButton();
  render();
  ensureMe();
  greetOnce();
}

function showSettingsButton() {
  const settings = $('settings-btn');
  settings.hidden = false;
  if (!settings.firstChild) settings.append(icon('settings'));
}

const registerOffline = () => {
  const wanted = mode === 'github' || new URLSearchParams(location.search).has('sw');
  if (!wanted || !('serviceWorker' in navigator)) return;
  // A phone app left open can run an old version for days. Look for a new one each time the app comes
  // back to the front; once it has taken over, reload the next time the app is opened again.
  const hadOne = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadOne) state.updateReady = true;
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch(() => {});
};

const boot = () => {
  applyTheme(readChoice(safeStorage.get('hanami:theme')));
  lightQuery?.addEventListener?.('change', () => applyTheme(readChoice(safeStorage.get('hanami:theme'))));
  $('emblem').append(emblem(78));
  $('emblem').addEventListener('click', () => petalFall(24));
  $('branch').append(branch());
  renderHeader(); // · HANAMI · shows while the plan loads
  // Desktop: once most of the band has scrolled away, it shrinks to a slim bar so the nav stays in reach.
  new IntersectionObserver(([entry]) => document.body.classList.toggle('compact', entry.intersectionRatio < 0.35), { threshold: [0, 0.35, 1] }).observe($('band'));
  registerOffline();
  $('settings-btn').addEventListener('click', () => state.trip && openSettings());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (state.updateReady && !state.pending.length && !document.querySelector('dialog.sheet[open]')) {
      location.reload();
      return;
    }
    if (state.trip && state.renderedOn !== todayIso()) {
      days.resetDay();
      render();
    }
    greetOnce();
    sync();
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') sync();
  }, SYNC_MS);

  if (mode === 'local') return start(new LocalStore());
  const token = safeStorage.get('hanami:token');
  if (!token) return showLock();
  return start(new GitHubStore({ ...DATA_REPO, token }));
};

boot();
