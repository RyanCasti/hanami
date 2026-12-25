import { h, add, clear, jumpTo } from '../dom.js';
import { icon } from '../icons.js';
import { openSheet, field, choiceChips, confirmSheet } from '../sheet.js';
import { formatDay, formatShort, weekdayShort, todayIso } from '../dates.js';
import { cityOf, personName, stayFor, KINDS, SLOTS, MEALS, MEAL_SLOT } from '../model.js';
import { safeUrl, hostLabel, linkKind, newId, safeStorage } from '../safe.js';
import { linkChip, SLOT_INFO } from './days.js';
import { ideaFilters, isFood, mealsOf, districtOf, MEAL_LABELS } from '../journal.js';
import {
  packagesOf, packageOf, packageIdeas, pairsFor, allPackages, assignmentOf, packagesOn, unplaced, hoursText,
  dayLoad, checkPlacement, dayWarnings, dayFixed, offDayStops, draftChanges,
} from '../packages.js';
import { foodSheet } from './food.js';
import { mapLink } from './meals.js';
import { petalFall } from '../fx.js';

const KIND_INFO = {
  food: { label: 'Food', icon: 'bowl' },
  see: { label: 'See', icon: 'torii' },
  shop: { label: 'Shop', icon: 'bag' },
  night: { label: 'Night', icon: 'moon' },
  stay: { label: 'Stay', icon: 'stays' },
  other: { label: 'Other', icon: 'sparkle' },
};
const LINK_ICON = { instagram: 'instagram', maps: 'pin' };

let bloomId = null;



const tileIcon = (idea) => {
  const href = safeUrl(idea.url);
  const kind = href ? linkKind(href) : null;
  return LINK_ICON[kind] || KIND_INFO[idea.kind]?.icon || 'sparkle';
};

// The package choice in the idea and food sheets. Null when the trip has no packages.
export const packageChips = (trip, idea) => {
  const pkgs = packagesOf(trip);
  if (!pkgs.length) return null;
  return choiceChips({ label: 'Package', value: packageOf(trip, idea)?.id ?? null, allowNone: true, options: pkgs.map((p) => ({ value: p.id, label: p.name || p.id })) });
};
export const packageField = (chips) => h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Package'), chips,
  h('span', { class: 'field-hint' }, 'Nearby places done together. Tap again to take it out'));

const ideaSheet = (ctx, idea = null) => {
  const { trip } = ctx;
  openSheet({
    title: idea ? 'Edit idea' : 'Add an idea',
    build: (body, close) => {
      const newIdeaId = newId('idea');
      let done = false;
      const link = h('input', { class: 'input', type: 'url', inputMode: 'url', value: idea?.url || '', placeholder: 'https://www.instagram.com/p/…', autocomplete: 'off', autofocus: !idea });
      const title = h('input', { class: 'input', value: idea?.title || '', maxLength: 120, placeholder: 'Senso-ji at dawn', autocomplete: 'off' });
      const note = h('textarea', { class: 'input', maxLength: 600, placeholder: 'Why it looks good, when to go, who found it' });
      note.value = idea?.note || '';
      const city = choiceChips({ label: 'City', value: idea?.city ?? null, allowNone: true, options: trip.cities.map((c) => ({ value: c.id, label: c.name })) });
      // Food has its own tab, so it isn't offered here.
      const kind = choiceChips({ label: 'Kind', value: idea?.kind ?? 'see', options: KINDS.filter((k) => k !== 'food').map((k) => ({ value: k, label: KIND_INFO[k].label })) });
      const pkg = packageChips(trip, idea);
      const area = h('input', { class: 'input', value: districtOf(idea), maxLength: 40, placeholder: 'Ginza', autocomplete: 'off' });
      area.setAttribute('list', 'idea-area-options');
      const areaOptions = h('datalist', { id: 'idea-area-options' },
        [...new Set(trip.ideas.filter((i) => i.kind === 'shop').map(districtOf).filter(Boolean))].sort().map((a) => h('option', { value: a })));
      const error = h('p', { class: 'lock-error', role: 'alert' });
      const save = async () => {
        const url = link.value.trim();
        if (url && !safeUrl(url)) return (error.textContent = 'Links need to start with https://');
        if (!url && !title.value.trim()) return (error.textContent = 'Add a link or a name first.');
        const fields = { title: title.value.trim() || hostLabel(safeUrl(url)), url: safeUrl(url), note: note.value.trim(), city: city.value, kind: kind.value, ...(pkg && { package: pkg.value }), ...(area.value.trim() !== districtOf(idea) && { district: area.value.trim() || null }) };
        if (done) return;
        done = true;
        close();
        if (idea) await ctx.commit({ type: 'editIdea', id: idea.id, fields });
        else {
          await ctx.commit({ type: 'addIdea', idea: { id: newIdeaId, ...fields } });
        }
      };
      add(body,
        field('Link', link, 'Instagram, Google Maps, Tabelog, anything'),
        field('Name', title),
        field('Note', note),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'City'), city),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Kind'), kind),
        field('Area (optional)', area, 'The Shop tab groups what you’re buying by area'),
        areaOptions,
        pkg && packageField(pkg),
        error,
        h('div', { class: 'sheet-actions' },
          idea && h('button', {
            class: 'btn danger',
            type: 'button',
            on: {
              click: async () => {
                close();
                const ok = await confirmSheet({ title: 'Delete this idea?', text: `"${idea.title}" will be removed for both of you.`, confirmLabel: 'Delete', danger: true });
                if (ok) await ctx.commit({ type: 'deleteIdea', id: idea.id });
              },
            },
          }, 'Delete'),
          h('button', { class: 'btn primary', type: 'button', on: { click: save } }, idea ? 'Save' : 'Add idea')),
      );
    },
  });
};

export const pinSheet = (ctx, idea) => {
  const { trip } = ctx;
  const today = todayIso();
  const cityDay = trip.days.find((d) => d.city === idea.city && !d.from && d.sleep);
  const defaultDate = trip.days.some((d) => d.date === today) ? today : (cityDay || trip.days[0]).date;
  openSheet({
    title: `Plan "${idea.title || 'this idea'}"`,
    build: (body, close) => {
      const planId = newId('plan');
      let done = false;
      const day = choiceChips({ label: 'Day', value: defaultDate, options: trip.days.map((d) => ({ value: d.date, label: `${formatDay(d.date).split(' ').slice(0, 2).join(' ')} ${cityOf(trip, d.city)?.name || ''}`.trim() })) });
      // Food goes on the day as a meal (any number per meal); other ideas go in a morning, afternoon or evening slot.
      const food = isFood(idea);
      const slot = food
        ? choiceChips({ label: 'Meal', value: mealsOf(idea)[0] || 'dinner', options: MEALS.map((m) => ({ value: m, label: MEAL_LABELS[m] })) })
        : choiceChips({ label: 'When', value: 'evening', options: SLOTS.map((s) => ({ value: s, label: SLOT_INFO[s].label })) });
      add(body,
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Day'), day),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, food ? 'Meal' : 'When'), slot),
        h('div', { class: 'sheet-actions' },
          h('button', {
            class: 'btn primary',
            type: 'button',
            on: {
              click: () => {
                if (done) return;
                done = true;
                close();
                const date = day.value;
                const when = food ? { slot: MEAL_SLOT[slot.value], meal: slot.value } : { slot: slot.value };
                ctx.commit({ type: 'addPlan', date, item: { id: planId, ...when, text: idea.title || 'Idea', time: null, url: safeUrl(idea.url) || safeUrl(idea.maps), ideaId: idea.id } });
                ctx.go('days', date);
              },
            },
          }, 'Add to the day')),
      );
    },
  });
};

export const plannedFor = (trip, idea) => trip.days.flatMap((d) => d.plan.filter((p) => p.ideaId === idea.id).map((p) => `${formatDay(d.date)}, ${(MEAL_LABELS[p.meal] || SLOT_INFO[p.slot].label).toLowerCase()}`));

export const heartButton = (ctx, idea) => {
  const loved = idea.hearts.includes(ctx.me);
  const btn = h('button', {
    type: 'button',
    class: `icon-btn heart${bloomId === idea.id ? ' bloom' : ''}`,
    'aria-pressed': String(loved),
    'aria-label': loved ? 'Remove your heart' : 'Heart this idea',
    disabled: ctx.readOnly,
    on: {
      click: () => {
        bloomId = loved ? null : idea.id;
        const saved = ctx.commit({ type: 'setHeart', id: idea.id, on: !loved });
        // The other one hearted it first: a match.
        if (loved || !idea.hearts.some((id) => id !== ctx.me)) return;
        petalFall();
        saved.then((ok) => ok && ctx.notify('You both love this one'));
      },
    },
  }, icon('heart', 20));
  if (bloomId === idea.id) bloomId = null;
  return btn;
};

const ideaItem = (ctx, idea) => {
  const { trip } = ctx;
  const city = cityOf(trip, idea.city);
  const planned = plannedFor(trip, idea);
  return h('li', { class: 'idea' },
    h('div', { class: 'idea-tile', 'aria-hidden': 'true' }, icon(tileIcon(idea))),
    h('div', { class: 'idea-main' },
      h('h3', { class: 'idea-title' }, idea.title || 'Untitled'),
      idea.note && h('p', { class: 'idea-note' }, idea.note),
      linkChip(idea.url),
      h('p', { class: 'idea-meta' },
        h('span', {}, [city?.name, KIND_INFO[idea.kind]?.label].filter(Boolean).join(', ')),
        h('span', {}, `Added by ${personName(trip, idea.by)}`)),
      planned.length > 0 && h('p', { class: 'idea-pinned' }, `Planned for ${planned.join(' and ')}`),
      h('div', { class: 'idea-actions' },
        heartButton(ctx, idea),
        idea.hearts.length > 0 && h('span', { class: 'heart-count' }, idea.hearts.map((id) => personName(trip, id)).join(' and ')),
        !ctx.readOnly && h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Plan it for a day', on: { click: () => pinSheet(ctx, idea) } }, icon('calendarPin', 20)),
        !ctx.readOnly && h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Edit or delete', on: { click: () => ideaSheet(ctx, idea) } }, icon('edit', 20)))));
};

/* ---------- the board: packages pencilled onto days ---------- */

// Moves go into a draft on this phone first, so you can try things. Keep saves it for both of you.
const DRAFT_KEY = 'hanami:pkg-draft';
let draft = (() => {
  try {
    const v = JSON.parse(safeStorage.get(DRAFT_KEY) || 'null');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
})();
let redraw = () => {};
const saveDraft = () => (draft ? safeStorage.set(DRAFT_KEY, JSON.stringify(draft)) : safeStorage.remove(DRAFT_KEY));
const assignNow = (trip) => ({ ...assignmentOf(trip), ...(draft || {}) });

const moveTo = (trip, pkg, date) => {
  draft = { ...(draft || {}), [pkg.id]: date };
  if (!draftChanges(trip, draft).length) draft = null;
  saveDraft();
  redraw();
};

const dayLabel = (iso) => `${weekdayShort(iso)} ${formatShort(iso)}`;

const STATUS = { booked: 'Booked', 'to-book': 'To book', 'walk-in': 'Walk-in' };
const statusBadge = (idea) => {
  const s = idea.booking;
  if (!STATUS[s] || (s === 'walk-in' && !isFood(idea))) return null;
  return h('span', { class: `badge${s === 'booked' ? ' booked' : s === 'to-book' ? ' tbc' : ''}` }, STATUS[s]);
};

const moveSheet = (ctx, pkg) => {
  const { trip } = ctx;
  const assign = assignNow(trip);
  openSheet({
    title: `Move ${pkg.name}`,
    build: (body, close) => {
      const choose = (date) => {
        close();
        moveTo(trip, pkg, date);
      };
      add(body,
        h('p', { class: 'sheet-text' }, 'Pick a day to see how it fits. Nothing changes for either of you until you tap Keep.'),
        h('ul', { class: 'move-days' }, trip.days.map((d) => {
          const { warn, good } = checkPlacement(trip, pkg, d.date, assign);
          const here = assign[pkg.id] === d.date;
          return h('li', {},
            h('button', {
              type: 'button',
              class: `move-day${here ? ' is-here' : ''}${warn.length ? ' has-warn' : good.length ? ' has-good' : ''}`,
              'aria-current': here ? 'true' : null,
              on: { click: () => choose(d.date) },
            },
            h('span', { class: 'move-date' }, h('strong', {}, dayLabel(d.date)), h('span', {}, cityOf(trip, d.city)?.name || ''), here && h('em', {}, 'Here now')),
            (warn.length > 0 || good.length > 0) && h('span', { class: 'move-notes' },
              good.map((g) => h('span', { class: 'move-good' }, icon('check', 14), g)),
              warn.map((w) => h('span', { class: 'move-warn' }, '⚠ ', w)))));
        })),
        h('div', { class: 'sheet-actions' },
          assign[pkg.id] && h('button', { type: 'button', class: 'btn', on: { click: () => choose(null) } }, 'Take it off the board'),
          h('button', { type: 'button', class: 'btn', on: { click: () => { close(); jumpTo(`pkg-${pkg.id}`); } } }, 'See the package')),
      );
    },
  });
};

const pkgChip = (ctx, pkg, moved) => {
  const label = [h('span', { class: 'bd-chip-name' }, pkg.name), hoursText(pkg) && h('span', { class: 'bd-chip-hrs' }, hoursText(pkg))];
  const cls = `bd-chip${moved ? ' is-moved' : ''}`;
  if (ctx.readOnly) return h('span', { class: cls }, label);
  return h('button', { type: 'button', class: cls, 'aria-label': `${pkg.name}: move it`, on: { click: () => moveSheet(ctx, pkg) } }, label);
};

const draftBanner = (ctx) => {
  const { trip } = ctx;
  const changes = draft ? draftChanges(trip, draft) : [];
  if (!changes.length) {
    return h('p', { class: 'bd-hint' }, ctx.readOnly ? 'Each package is a group of nearby places. Here is where they sit.' : 'Tap a package to try it on another day. Moves stay on this phone until you tap Keep.');
  }
  return h('div', { class: 'bd-draft', role: 'status' },
    h('strong', {}, `Trying ${changes.length} ${changes.length === 1 ? 'change' : 'changes'}`),
    h('ul', {}, changes.map((c) => h('li', {}, `${c.pkg.name}: ${c.from ? dayLabel(c.from) : 'not on a day'} → ${c.to ? dayLabel(c.to) : 'off the board'}`))),
    h('div', { class: 'bd-draft-actions' },
      h('button', { type: 'button', class: 'btn', on: { click: () => { draft = null; saveDraft(); redraw(); } } }, 'Discard'),
      h('button', {
        type: 'button',
        class: 'btn primary',
        on: {
          click: async () => {
            const days = Object.fromEntries(changes.map((c) => [c.pkg.id, c.to]));
            draft = null;
            saveDraft();
            await ctx.commit({ type: 'setPackageDays', days });
          },
        },
      }, 'Keep for both of us')));
};

const board = (ctx) => {
  const { trip } = ctx;
  const assign = assignNow(trip);
  const saved = assignmentOf(trip);
  const tray = unplaced(trip, assign);
  return h('section', { class: 'bd', id: 'board', 'aria-label': 'Trip board' },
    h('div', { class: 'section-head' },
      h('h3', { class: 'section-title small' }, 'Trip board'),
      h('p', { class: 'section-sub' }, 'Which package is on which day')),
    draftBanner(ctx),
    h('ol', { class: 'bd-days' }, trip.days.map((d) => {
      const pkgs = packagesOn(trip, assign, d.date);
      const fixed = dayFixed(trip, d);
      const load = dayLoad(pkgs);
      const warns = dayWarnings(trip, assign, d.date);
      const stay = d.sleep ? stayFor(trip, d.sleep, d.date) : null;
      const changed = pkgs.some((p) => saved[p.id] !== d.date) || allPackages(trip).some((p) => saved[p.id] === d.date && assign[p.id] !== d.date);
      return h('li', { class: `bd-day${changed ? ' is-changed' : ''}${warns.length ? ' has-warn' : ''}` },
        h('div', { class: 'bd-date' }, h('span', { class: 'bd-wd' }, weekdayShort(d.date)), h('span', { class: 'bd-dm' }, formatShort(d.date))),
        h('div', { class: 'bd-body' },
          h('p', { class: 'bd-where' }, [cityOf(trip, d.city)?.name, stay?.name].filter(Boolean).join(' · ') || d.title),
          fixed.length > 0 && h('ul', { class: 'bd-fixed' }, fixed.map((f) => h('li', {}, f.time && h('span', { class: 'bd-time' }, f.time), f.text))),
          pkgs.length > 0
            ? h('div', { class: 'bd-pkgs' }, pkgs.map((p) => pkgChip(ctx, p, saved[p.id] !== d.date)))
            : h('p', { class: 'bd-free' }, fixed.length ? 'No packages' : 'Free'),
          load && h('p', { class: 'bd-load' }, icon('clock', 13), load.text),
          warns.length > 0 && h('ul', { class: 'bd-warn' }, warns.map((w) => h('li', {}, '⚠ ', w)))));
    })),
    h('div', { class: 'bd-tray' },
      h('span', { class: 'pkg-label' }, 'Not on a day yet'),
      tray.length
        ? h('div', { class: 'bd-pkgs' }, tray.map((p) => pkgChip(ctx, p, saved[p.id] !== null)))
        : h('span', { class: 'bd-free' }, 'Everything is on a day')));
};

/* ---------- package cards ---------- */

const addStopSheet = (ctx, pkg) => {
  const { trip } = ctx;
  const order = (i) => (isFood(i) ? (i.booking === 'walk-in' ? 0 : i.booking === 'booked' ? 2 : 1) : 3);
  const loose = trip.ideas
    .filter((i) => !packageOf(trip, i) && (!pkg.city || !i.city || i.city === pkg.city))
    .sort((a, b) => order(a) - order(b));
  openSheet({
    title: `Add to ${pkg.name}`,
    build: (body, close) => {
      add(body,
        h('p', { class: 'sheet-text' }, loose.length ? 'Ideas and food not in a package yet. Walk-ins first.' : 'Everything here is already in a package. Add a new idea or place to eat first.'),
        loose.length > 0 && h('ul', { class: 'add-stops' }, loose.map((i) => h('li', {},
          h('button', {
            type: 'button',
            class: 'add-stop',
            on: { click: () => { close(); ctx.commit({ type: 'editIdea', id: i.id, fields: { package: pkg.id } }); } },
          },
          icon(isFood(i) ? 'bowl' : KIND_INFO[i.kind]?.icon || 'sparkle', 16),
          h('span', { class: 'add-stop-name' }, i.title || 'Untitled'),
          statusBadge(i) || h('span', { class: 'add-stop-kind' }, KIND_INFO[i.kind]?.label || ''))))));
    },
  });
};

const stopItem = (ctx, idea) => {
  const { trip } = ctx;
  const planned = plannedFor(trip, idea);
  const food = isFood(idea);
  const text = idea.summary || idea.note;
  return h('li', { class: 'stop' },
    h('details', {},
      h('summary', {},
        h('span', { class: 'stop-icon', 'aria-hidden': 'true' }, icon(food ? 'bowl' : KIND_INFO[idea.kind]?.icon || 'sparkle', 16)),
        h('span', { class: 'stop-name' }, idea.title || 'Untitled'),
        statusBadge(idea)),
      h('div', { class: 'stop-more' },
        text && h('p', { class: 'idea-note' }, text),
        food && idea.hours?.trim() && h('p', { class: 'stop-hours' }, icon('clock', 13), idea.hours.trim()),
        h('div', { class: 'food-links' }, food && mapLink(trip, idea), linkChip(idea.url)),
        planned.length > 0 && h('p', { class: 'idea-pinned' }, `In the Days tab: ${planned.join(' and ')}`),
        h('div', { class: 'idea-actions' },
          heartButton(ctx, idea),
          !ctx.readOnly && h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Plan it for a day', on: { click: () => pinSheet(ctx, idea) } }, icon('calendarPin', 20)),
          !ctx.readOnly && h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Edit or delete', on: { click: () => (food ? foodSheet(ctx, idea) : ideaSheet(ctx, idea)) } }, icon('edit', 20)),
          !ctx.readOnly && h('button', { type: 'button', class: 'stop-out', on: { click: () => ctx.commit({ type: 'editIdea', id: idea.id, fields: { package: null } }) } }, 'Take out of package')))));
};

const packageCard = (ctx, pkg, assign) => {
  const { trip } = ctx;
  const saved = assignmentOf(trip)[pkg.id];
  const date = assign[pkg.id];
  const stops = packageIdeas(trip, pkg);
  const also = (Array.isArray(pkg.also) ? pkg.also : []).filter((a) => typeof a === 'string' && a.trim());
  const pairs = pairsFor(trip, pkg);
  const fit = date ? checkPlacement(trip, pkg, date, assign) : { warn: [], good: [] };
  const off = saved && saved === date ? offDayStops(trip, pkg, saved) : [];
  const loosePlans = !date ? offDayStops(trip, pkg, null) : [];
  const dayBtn = h(ctx.readOnly ? 'span' : 'button', {
    type: ctx.readOnly ? null : 'button',
    class: `pkg-day${date ? '' : ' is-unset'}${date !== saved ? ' is-moved' : ''}`,
    on: ctx.readOnly ? null : { click: () => moveSheet(ctx, pkg) },
  }, icon('calendarPin', 15), date ? formatDay(date) : 'Not on a day yet', date !== saved && h('em', {}, ' (trying)'));
  return h('section', { class: 'pkg', id: `pkg-${pkg.id}`, 'aria-label': pkg.name || 'Package' },
    h('div', { class: 'pkg-head' },
      h('h3', { class: 'pkg-name' }, pkg.name || 'Package'),
      pkg.time && h('span', { class: 'pkg-time' }, icon('clock', 14), pkg.time)),
    h('div', { class: 'pkg-when' }, dayBtn, pkg.best && h('span', { class: 'pkg-best' }, pkg.best)),
    pkg.fixed && h('p', { class: 'pkg-fixed' }, pkg.fixed),
    (fit.warn.length > 0 || fit.good.length > 0) && h('ul', { class: 'pkg-fit' },
      fit.good.map((g) => h('li', { class: 'move-good' }, icon('check', 14), g)),
      fit.warn.map((w) => h('li', { class: 'move-warn' }, '⚠ ', w))),
    off.map((o) => h('div', { class: 'pkg-off' },
      h('span', {}, `The Days tab has ${o.items.length === 1 ? '1 of its stops' : `${o.items.length} of its stops`} on ${formatDay(o.date)}.`),
      !ctx.readOnly && h('button', {
        type: 'button',
        class: 'book-add',
        on: { click: () => ctx.commit({ type: 'movePlans', items: o.items.map((i) => ({ date: o.date, id: i.id })), to: saved }) },
      }, `Move ${o.items.length === 1 ? 'it' : 'them'} to ${dayLabel(saved)}`))),
    loosePlans.length > 0 && h('p', { class: 'pkg-off' }, `The Days tab has stops from it on ${loosePlans.map((o) => formatDay(o.date)).join(' and ')}.`),
    h('ul', { class: 'stops' },
      stops.map((i) => stopItem(ctx, i)),
      also.map((a) => h('li', { class: 'stop stop-also' }, h('span', { class: 'stop-icon', 'aria-hidden': 'true' }, icon('pin', 16)), h('span', { class: 'stop-name' }, a)))),
    !ctx.readOnly && h('button', { type: 'button', class: 'book-add pkg-add', on: { click: () => addStopSheet(ctx, pkg) } }, icon('plus', 16), 'Add a stop'),
    (pairs.length > 0 || pkg.pairsNote) && h('div', { class: 'pkg-line' },
      h('span', { class: 'pkg-label' }, 'Pairs with'),
      h('ul', { class: 'pkg-pairs' },
        pairs.map((p) => h('li', {}, h('a', { href: `#pkg-${p.id}`, on: { click: (e) => { e.preventDefault(); jumpTo(`pkg-${p.id}`); } } }, p.name), p.text && ` — ${p.text}`)),
        pkg.pairsNote && h('li', {}, pkg.pairsNote))));
};

export const render = ({ main: root, rail }, ctx, { arg } = {}) => {
  const { trip } = ctx;
  const draw = () => {
    clear(root);
    clear(rail);
    const assign = assignNow(trip);
    const pkgs = allPackages(trip);
    const loose = trip.ideas.filter((i) => !isFood(i) && !packageOf(trip, i)).slice().reverse();
    const cities = trip.cities.filter((c) => pkgs.some((p) => p.city === c.id));
    const sortByDay = (a, b) => (assign[a.id] || '9999').localeCompare(assign[b.id] || '9999');
    add(rail, h('div', { class: 'rail-group', role: 'group', 'aria-label': 'Jump to' },
      h('span', { class: 'rail-label' }, 'Jump to'),
      h('button', { type: 'button', class: 'rail-item rail-filter', on: { click: () => jumpTo('board') } }, h('span', {}, 'Trip board')),
      pkgs.slice().sort(sortByDay).map((p) => h('button', { type: 'button', class: 'rail-item rail-filter', on: { click: () => jumpTo(`pkg-${p.id}`) } },
        h('span', {}, p.name), h('span', { class: 'rail-note' }, assign[p.id] ? formatShort(assign[p.id]) : '–'))),
      loose.length > 0 && h('button', { type: 'button', class: 'rail-item rail-filter', on: { click: () => jumpTo('ideas-other') } }, h('span', {}, 'Other ideas'), h('span', { class: 'rail-note' }, String(loose.length)))));
    add(root,
      h('div', { class: 'section-head' },
        h('h2', { class: 'section-title' }, 'Ideas'),
        h('p', { class: 'section-sub' }, `${pkgs.length} packages · ${trip.ideas.filter((i) => !isFood(i)).length} ideas`)),
      board(ctx),
      cities.map((c) => h('div', { class: 'pkgs' },
        h('div', { class: 'section-head' },
          h('h3', { class: 'section-title small' }, `${c.name} packages`),
          h('p', { class: 'section-sub' }, 'Nearby places to do together')),
        pkgs.filter((p) => p.city === c.id).sort(sortByDay).map((p) => packageCard(ctx, p, assign)))),
      pkgs.some((p) => !p.city) && h('div', { class: 'pkgs' }, pkgs.filter((p) => !p.city).map((p) => packageCard(ctx, p, assign))),
      h('div', { class: 'section-head pkg-rest', id: 'ideas-other' },
        h('h3', { class: 'section-title small' }, 'Other ideas'),
        h('p', { class: 'section-sub' }, 'Not in a package yet')),
      !ctx.readOnly && h('button', { type: 'button', class: 'add-wide', on: { click: () => ideaSheet(ctx) } }, icon('plus'), 'Add an idea'),
      loose.length
        ? trip.cities.concat([{ id: null, name: 'Anywhere' }]).map((c) => {
          const here = loose.filter((i) => (i.city || null) === c.id);
          return here.length > 0 && h('div', { class: 'ideas-city' },
            h('h4', { class: 'ideas-city-name' }, c.name),
            h('ul', { class: 'idea-list' }, here.map((i) => ideaItem(ctx, i))));
        })
        : h('div', { class: 'empty' }, h('strong', {}, 'Everything is in a package'), 'New ideas land here until you add them to one.'),
    );
  };
  redraw = draw;
  draw();
  // Opened from a day's package link: go straight to that package.
  if (arg && document.getElementById(`pkg-${arg}`)) requestAnimationFrame(() => document.getElementById(`pkg-${arg}`)?.scrollIntoView({ block: 'start' }));
};

// The "By city" filter, shared with the Food tab.
export const cityRail = (trip, pool, current, choose) =>
  h('div', { class: 'rail-group', role: 'group', 'aria-label': 'Filter by city' },
    h('span', { class: 'rail-label' }, 'By city'),
    ...ideaFilters(trip, pool).map((f) => h('button', {
      type: 'button',
      class: 'rail-item rail-filter',
      dataset: { filter: f.value },
      'aria-pressed': String(current === f.value),
      on: { click: () => choose(f.value) },
    }, h('span', {}, f.label), h('span', { class: 'rail-note' }, String(f.count)))));
