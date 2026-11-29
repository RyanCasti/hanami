import { h, add, clear } from '../dom.js';
import { icon } from '../icons.js';
import { openSheet, field, choiceChips, confirmSheet } from '../sheet.js';
import { formatDay, todayIso } from '../dates.js';
import { cityOf, personName, KINDS, SLOTS } from '../model.js';
import { safeUrl, hostLabel, linkKind, newId } from '../safe.js';
import { linkChip, SLOT_INFO } from './days.js';
import { ideaFilters } from '../journal.js';

const KIND_INFO = {
  food: { label: 'Food', icon: 'bowl' },
  see: { label: 'See', icon: 'torii' },
  shop: { label: 'Shop', icon: 'bag' },
  night: { label: 'Night', icon: 'moon' },
  stay: { label: 'Stay', icon: 'stays' },
  other: { label: 'Other', icon: 'sparkle' },
};
const LINK_ICON = { instagram: 'instagram', maps: 'pin' };

// Each list keeps its own city filter: the Ideas tab and the Food tab.
const filters = {};
let bloomId = null;

const IDEAS = {
  id: 'ideas',
  title: 'Ideas',
  count: (n) => `${n} saved`,
  addLabel: 'Add an idea',
  emptyAll: 'No ideas yet',
  emptyCity: (name) => `No ${name} ideas yet`,
  emptyText: 'Paste an Instagram post, a Maps pin or any link you want to try.',
};

export const FOOD = {
  id: 'food',
  kind: 'food',
  title: 'Food',
  count: (n) => `${n} suggestion${n === 1 ? '' : 's'}`,
  addLabel: 'Suggest somewhere to eat',
  sheetTitle: 'Suggest somewhere to eat',
  saveLabel: 'Add suggestion',
  namePlaceholder: 'Fuunji, Shinjuku',
  notePlaceholder: 'What to order, when to go, who suggested it',
  emptyAll: 'No food suggestions yet',
  emptyCity: (name) => `Nothing to eat in ${name} yet`,
  emptyText: 'Add a ramen shop, a sushi counter, a cafe or a snack to try. Paste a link if you have one.',
};

const tileIcon = (idea) => {
  const href = safeUrl(idea.url);
  const kind = href ? linkKind(href) : null;
  return LINK_ICON[kind] || KIND_INFO[idea.kind]?.icon || 'sparkle';
};

const ideaSheet = (ctx, idea = null, mode = IDEAS) => {
  const { trip } = ctx;
  openSheet({
    title: idea ? 'Edit idea' : mode.sheetTitle || 'Add an idea',
    build: (body, close) => {
      const newIdeaId = newId('idea');
      let done = false;
      const link = h('input', { class: 'input', type: 'url', inputMode: 'url', value: idea?.url || '', placeholder: 'https://www.instagram.com/p/…', autocomplete: 'off', autofocus: !idea });
      const title = h('input', { class: 'input', value: idea?.title || '', maxLength: 120, placeholder: mode.namePlaceholder || 'Ichiran, Shibuya', autocomplete: 'off' });
      const note = h('textarea', { class: 'input', maxLength: 600, placeholder: mode.notePlaceholder || 'Why it looks good, when to go, who found it' });
      note.value = idea?.note || '';
      const city = choiceChips({ label: 'City', value: idea?.city ?? null, allowNone: true, options: trip.cities.map((c) => ({ value: c.id, label: c.name })) });
      const kind = choiceChips({ label: 'Kind', value: idea?.kind ?? mode.kind ?? 'food', options: KINDS.map((k) => ({ value: k, label: KIND_INFO[k].label })) });
      const error = h('p', { class: 'lock-error', role: 'alert' });
      const save = async () => {
        const url = link.value.trim();
        if (url && !safeUrl(url)) return (error.textContent = 'Links need to start with https://');
        if (!url && !title.value.trim()) return (error.textContent = 'Add a link or a name first.');
        const fields = { title: title.value.trim() || hostLabel(safeUrl(url)), url: safeUrl(url), note: note.value.trim(), city: city.value, kind: kind.value };
        if (done) return;
        done = true;
        close();
        if (idea) await ctx.commit({ type: 'editIdea', id: idea.id, fields });
        else {
          filters[mode.id] = 'all';
          await ctx.commit({ type: 'addIdea', idea: { id: newIdeaId, ...fields } });
        }
      };
      add(body,
        field('Link', link, 'Instagram, Google Maps, Tabelog, anything'),
        field('Name', title),
        field('Note', note),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'City'), city),
        // A new food suggestion is always food, so the Kind choice only shows when editing.
        (idea || !mode.kind) && h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Kind'), kind),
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
          h('button', { class: 'btn primary', type: 'button', on: { click: save } }, idea ? 'Save' : mode.saveLabel || 'Add idea')),
      );
    },
  });
};

const pinSheet = (ctx, idea) => {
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
      const slot = choiceChips({ label: 'When', value: 'evening', options: SLOTS.map((s) => ({ value: s, label: SLOT_INFO[s].label })) });
      add(body,
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Day'), day),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'When'), slot),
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
                ctx.commit({ type: 'addPlan', date, item: { id: planId, slot: slot.value, text: idea.title || 'Idea', time: null, url: safeUrl(idea.url), ideaId: idea.id } });
                ctx.go('days', date);
              },
            },
          }, 'Add to the day')),
      );
    },
  });
};

const ideaItem = (ctx, idea, mode) => {
  const { trip, me } = ctx;
  const city = cityOf(trip, idea.city);
  const loved = idea.hearts.includes(me);
  const planned = trip.days.flatMap((d) => d.plan.filter((p) => p.ideaId === idea.id).map((p) => `${formatDay(d.date)}, ${SLOT_INFO[p.slot].label.toLowerCase()}`));
  const heartBtn = h('button', {
    type: 'button',
    class: `icon-btn heart${bloomId === idea.id ? ' bloom' : ''}`,
    'aria-pressed': String(loved),
    'aria-label': loved ? 'Remove your heart' : 'Heart this idea',
    disabled: ctx.readOnly,
    on: {
      click: () => {
        bloomId = loved ? null : idea.id;
        ctx.commit({ type: 'setHeart', id: idea.id, on: !loved });
      },
    },
  }, icon('heart', 20));
  if (bloomId === idea.id) bloomId = null;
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
        heartBtn,
        idea.hearts.length > 0 && h('span', { class: 'heart-count' }, idea.hearts.map((id) => personName(trip, id)).join(' and ')),
        !ctx.readOnly && h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Plan it for a day', on: { click: () => pinSheet(ctx, idea) } }, icon('calendarPin', 20)),
        !ctx.readOnly && h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Edit or delete', on: { click: () => ideaSheet(ctx, idea, mode) } }, icon('edit', 20)))));
};

export const renderList = ({ main: root, rail }, ctx, mode) => {
  const { trip } = ctx;
  const pool = mode.kind ? trip.ideas.filter((i) => i.kind === mode.kind) : trip.ideas;
  let filter = filters[mode.id] || 'all';
  if (filter !== 'all' && !trip.cities.some((c) => c.id === filter)) filter = 'all';
  const draw = () => {
    filters[mode.id] = filter;
    clear(root);
    clear(rail);
    const shown = pool.filter((i) => filter === 'all' || i.city === filter).slice().reverse();
    add(rail, h('div', { class: 'rail-group', role: 'group', 'aria-label': 'Filter by city' },
      h('span', { class: 'rail-label' }, 'By city'),
      ...ideaFilters(trip, mode.kind).map((f) => h('button', {
        type: 'button',
        class: 'rail-item rail-filter',
        dataset: { filter: f.value },
        'aria-pressed': String(filter === f.value),
        on: {
          click: () => {
            filter = f.value;
            draw();
            [...rail.querySelectorAll('.rail-filter')].find((b) => b.dataset.filter === f.value)?.focus();
          },
        },
      }, h('span', {}, f.label), h('span', { class: 'rail-note' }, String(f.count))))));
    add(root,
      h('div', { class: 'section-head' },
        h('h2', { class: 'section-title' }, mode.title),
        h('p', { class: 'section-sub' }, mode.count(pool.length))),
      !ctx.readOnly && h('button', { type: 'button', class: 'add-wide', on: { click: () => ideaSheet(ctx, null, mode) } }, icon('plus'), mode.addLabel),
      shown.length
        ? h('ul', { class: 'idea-list' }, shown.map((i) => ideaItem(ctx, i, mode)))
        : h('div', { class: 'empty' },
          h('strong', {}, filter === 'all' ? mode.emptyAll : mode.emptyCity(cityOf(trip, filter)?.name || '')),
          mode.emptyText),
    );
  };
  draw();
};

export const render = (els, ctx) => renderList(els, ctx, IDEAS);
