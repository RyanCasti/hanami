import { h, add, jumpTo } from '../dom.js';
import { icon } from '../icons.js';
import { openSheet, field } from '../sheet.js';
import { formatDay, formatShort, addDays } from '../dates.js';
import { safeUrl, newId } from '../safe.js';
import { linkChip, frame } from './days.js';
import { stayGroupLabel, stayGroupsShown, stayIndex, stayMapUrl, stayTimeline, notesFor } from '../journal.js';
import { linkKind } from '../safe.js';
import { taxiButton } from './taxi.js';

const STATUS_LABEL = { option: 'Option', picked: 'Picked', 'ruled-out': 'Ruled out', booked: 'Booked' };
const NOTE_ICON = { weather: 'weather', bag: 'bag', onsen: 'onsen', torii: 'torii' };
const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;
const PHONE = /^\+?[\d\s()-]{6,}$/;

const nightsFor = (trip, group) => {
  const dates = trip.days.filter((d) => d.sleep === group).map((d) => d.date);
  if (!dates.length) return '';
  const n = dates.length;
  return `${formatShort(dates[0])} to ${formatShort(addDays(dates[n - 1], 1))}, ${n} night${n === 1 ? '' : 's'}`;
};

const copyButton = (ctx, label, value) =>
  h('button', {
    type: 'button',
    class: 'icon-btn small',
    'aria-label': `Copy ${label}`,
    on: {
      click: async () => {
        try {
          await navigator.clipboard.writeText(value);
          ctx.notify(`Copied ${label.toLowerCase()}`);
        } catch {
          ctx.notify("Couldn't copy. Press and hold the text instead", 'warn');
        }
      },
    },
  }, icon('copy', 18));

const flightCard = (ctx, f) =>
  h('article', { class: 'flight' },
    h('div', { class: 'flight-top' },
      h('span', {}, `${f.leg === 'home' ? 'Home' : 'Out'}: ${[f.airline, f.flight].filter(Boolean).join(' ')}`),
      h('span', {}, f.date ? formatDay(f.date) : '')),
    h('div', { class: 'flight-route' },
      h('div', { class: 'flight-end' }, h('span', { class: 'flight-time' }, f.dep || ''), h('span', { class: 'flight-place' }, f.from || '')),
      h('span', { class: 'flight-line', 'aria-hidden': 'true' }, icon('plane', 22)),
      h('div', { class: 'flight-end' }, h('span', { class: 'flight-time' }, f.arr || ''), h('span', { class: 'flight-place' }, f.to || ''))),
    f.ref && h('div', { class: 'flight-ref' },
      h('span', { class: 'muted' }, 'Booking ref'),
      h('span', {}, h('strong', {}, f.ref), copyButton(ctx, 'Booking ref', f.ref))));

const detailValue = (ctx, d) => {
  const value = String(d.value ?? '');
  if (d.type === 'link') return linkChip(safeUrl(value)) || h('span', {}, value);
  if (d.type === 'email' && EMAIL.test(value)) return h('a', { href: `mailto:${value}` }, value);
  if (d.type === 'tel' && PHONE.test(value)) return h('a', { href: `tel:${value.replace(/[^\d+]/g, '')}` }, value);
  return h('span', {}, value);
};

// A row about one place (a shop on a shopping day, say) can carry its own Maps link, shown beside the text.
const detailMap = (d) => {
  const href = safeUrl(d.maps);
  return href && h('a', { class: 'food-map detail-map', href, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `${d.label} on Google Maps` }, icon('pin', 15), 'Maps');
};

const mapChip = (ctx, stay) => {
  const href = stayMapUrl(ctx.trip, stay);
  if (!href || (stay.url && linkKind(stay.url) === 'maps')) return null;
  return h('a', { class: 'link-chip', href, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `${stay.name} on Google Maps` }, icon('pin', 15), h('span', { class: 'link-chip-text' }, 'Map'));
};

const stayLinks = (ctx, stay) => {
  const map = mapChip(ctx, stay);
  const link = linkChip(stay.url);
  return (map || link) && h('div', { class: 'stay-link' }, map, link);
};

const cardId = (id) => `stay-card-${id}`;

const bookedCard = (ctx, stay) =>
  h('article', { class: 'booked-card', id: cardId(stay.id) },
    frame(),
    h('div', { class: 'stay-head' },
      h('h3', { class: 'stay-name' }, stay.name),
      h('span', { class: 'badge booked' }, 'Booked')),
    stay.area && h('p', { class: 'stay-area' }, stay.area),
    Array.isArray(stay.nights) && stay.nights.length > 0 && h('p', { class: 'stay-area' },
      `${formatShort(stay.nights[0])} to ${formatShort(addDays(stay.nights[stay.nights.length - 1], 1))}, ${stay.nights.length} night${stay.nights.length === 1 ? '' : 's'}`),
    stay.why && h('p', { class: 'stay-why' }, stay.why),
    stayLinks(ctx, stay),
    taxiButton(ctx, stay),
    detailsList(ctx, stay.details));

// Booking details as label and value rows (stays and booked food): copy buttons, email, phone and link values.
export const detailsList = (ctx, details) => Array.isArray(details) && details.length > 0 && h('dl', { class: 'details' },
  ...details.filter((d) => d && d.label).map((d) =>
    h('div', { class: 'detail' },
      h('dt', {}, d.label),
      h('dd', {}, detailValue(ctx, d), d.copy && copyButton(ctx, d.label, String(d.value)), detailMap(d)))));

const statusSheet = (ctx, stay) => {
  openSheet({
    title: stay.name,
    build: (body, close) => {
      add(body,
        h('p', { class: 'sheet-text' }, 'Picking one marks it as your choice for these nights. Booked stays are set in the trip file.'),
        h('div', { class: 'chips' },
          ...['option', 'picked', 'ruled-out'].map((status) =>
            h('button', {
              type: 'button',
              class: 'chip',
              'aria-pressed': String(stay.status === status),
              on: {
                click: async () => {
                  close();
                  await ctx.commit({ type: 'setStayStatus', id: stay.id, status });
                },
              },
            }, STATUS_LABEL[status]))),
      );
    },
  });
};

const stayRow = (ctx, stay) =>
  h('li', { class: `stay ${stay.status}`, id: cardId(stay.id) },
    h('div', {},
      h('h3', { class: 'stay-name' }, stay.name),
      stay.area && h('p', { class: 'stay-area' }, stay.area),
      (stay.tag || stay.star) && h('div', { class: 'stay-tags' },
        stay.tag && h('span', { class: 'badge' }, stay.tag),
        stay.star && !stay.tag && h('span', { class: 'badge' }, 'Favourite'))),
    h('button', {
      type: 'button',
      class: `stay-status ${stay.status}`,
      disabled: ctx.readOnly,
      'aria-label': `${stay.name}: ${STATUS_LABEL[stay.status]}. Change`,
      on: { click: () => statusSheet(ctx, stay) },
    }, STATUS_LABEL[stay.status]),
    stay.why && h('p', { class: 'stay-why' }, stay.why),
    stayLinks(ctx, stay));

const addStaySheet = (ctx, group) => {
  openSheet({
    title: `Add a hotel: ${stayGroupLabel(ctx.trip, group)}`,
    build: (body, close) => {
      const id = newId('stay');
      let done = false;
      const name = h('input', { class: 'input', maxLength: 100, placeholder: 'Hotel name', autocomplete: 'off', autofocus: true });
      const area = h('input', { class: 'input', maxLength: 80, placeholder: 'Area or style', autocomplete: 'off' });
      const why = h('textarea', { class: 'input', maxLength: 400, placeholder: 'Why it might be the one' });
      const link = h('input', { class: 'input', type: 'url', inputMode: 'url', placeholder: 'https://', autocomplete: 'off' });
      const error = h('p', { class: 'lock-error', role: 'alert' });
      const save = async () => {
        const url = link.value.trim();
        if (!name.value.trim()) return (error.textContent = 'Add the hotel name first.');
        if (url && !safeUrl(url)) return (error.textContent = 'Links need to start with https://');
        if (done) return;
        done = true;
        close();
        await ctx.commit({ type: 'addStay', stay: { id, group, name: name.value.trim(), area: area.value.trim(), why: why.value.trim(), url: safeUrl(url) } });
      };
      add(body, field('Name', name), field('Area', area), field('Why', why), field('Link (optional)', link), error,
        h('div', { class: 'sheet-actions' }, h('button', { class: 'btn primary', type: 'button', on: { click: save } }, 'Add hotel')));
    },
  });
};

const groupSection = (ctx, group) => {
  const { trip } = ctx;
  const all = trip.stays.filter((s) => s.group === group);
  const booked = all.filter((s) => s.status === 'booked');
  const active = all.filter((s) => s.status === 'picked' || s.status === 'option').sort((a, b) => (a.status === 'picked' ? -1 : 0) - (b.status === 'picked' ? -1 : 0));
  const ruledOut = all.filter((s) => s.status === 'ruled-out');
  return h('section', { class: 'stay-group', id: `stay-${group}` },
    h('div', { class: 'section-head' },
      h('h2', { class: 'section-title small' }, stayGroupLabel(trip, group)),
      h('p', { class: 'section-sub' }, nightsFor(trip, group))),
    booked.map((s) => bookedCard(ctx, s)),
    active.length > 0 && h('ul', { class: 'stay-list' }, active.map((s) => stayRow(ctx, s))),
    !booked.length && !active.length && h('p', { class: 'slot-empty' }, 'Nothing shortlisted yet'),
    ruledOut.length > 0 && h('details', { class: 'fold' },
      h('summary', {}, `Ruled out (${ruledOut.length})`),
      h('ul', { class: 'stay-list' }, ruledOut.map((s) => stayRow(ctx, s)))),
    !booked.length && !ctx.readOnly && h('button', { type: 'button', class: 'slot-add group-add', on: { click: () => addStaySheet(ctx, group) } }, icon('plus'), 'Add a hotel'));
};

// Where we sleep, night by night: one row per hotel run, tap to jump to that city's section.
const timeline = (ctx) => {
  const runs = stayTimeline(ctx.trip);
  return runs.length > 0 && h('section', { class: 'stay-group timeline-group', id: 'stay-timeline', 'aria-label': 'Where we sleep' },
    h('ol', { class: 'stay-line' }, ...runs.map((r) =>
      h('li', {},
        h('button', {
          type: 'button',
          class: `tl-row ${r.status}`,
          on: { click: () => jumpTo(`stay-${r.group}`) },
        },
        h('span', { class: 'tl-dot', 'aria-hidden': 'true' }),
        h('span', { class: 'tl-range' }, r.range),
        h('span', { class: 'tl-main' },
          h('span', { class: 'tl-name' }, r.name),
          h('span', { class: 'tl-sub' }, [r.stayId ? r.place : '', `${r.nights} night${r.nights === 1 ? '' : 's'}`].filter(Boolean).join(' · '))),
        h('span', { class: `tl-note ${r.status}` }, r.note))))));
};

export const noteCard = (note) =>
  h('article', { class: 'note' },
    h('div', { class: 'note-head' }, icon(NOTE_ICON[note.icon] || 'sparkle'), h('h3', { class: 'note-title' }, note.title)),
    note.text && h('p', { class: 'note-text' }, note.text),
    Array.isArray(note.items) && h('ul', { class: 'note-items' },
      ...note.items.map((it) => h('li', {}, h('strong', {}, it.name), h('span', {}, it.text)))));

export const render = ({ main: root, rail }, ctx, { arg } = {}) => {
  const { trip } = ctx;
  const index = stayIndex(trip);
  add(rail, index.length > 0 && h('div', { class: 'rail-group' },
    h('span', { class: 'rail-label' }, 'On this page'),
    ...index.map((s) => h('button', {
      type: 'button',
      class: 'rail-item',
      on: { click: () => jumpTo(`stay-${s.id}`) },
    }, h('span', {}, s.label), s.note && h('span', { class: `rail-note${s.note === 'Booked' ? ' booked' : ''}` }, s.note)))));
  add(root,
    h('div', { class: 'section-head' },
      h('h2', { class: 'section-title' }, 'Stays'),
      h('p', { class: 'section-sub' }, trip.trip.nights ? `${trip.trip.nights} nights` : '')),
    timeline(ctx),
    trip.flights.length > 0 && h('section', { class: 'stay-group flights-group', id: 'stay-flights', 'aria-label': 'Flights' }, h('div', { class: 'flights' }, trip.flights.map((f) => flightCard(ctx, f)))),
    ...stayGroupsShown(trip).map((g) => groupSection(ctx, g)),
    notesFor(trip, 'stays').length > 0 && h('section', { class: 'stay-group', id: 'stay-notes' },
      h('div', { class: 'section-head' }, h('h2', { class: 'section-title small' }, 'Good to know')),
      h('div', { class: 'notes' }, notesFor(trip, 'stays').map(noteCard))),
  );
  // Opened from a day's hotel tile: go straight to that hotel, or to the city's section when none is chosen yet.
  const target = arg && [cardId(arg), `stay-${arg}`].find((id) => document.getElementById(id));
  if (target) requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView({ behavior: 'instant', block: 'start' }));
};
