import { h, add, clear } from '../dom.js';
import { icon } from '../icons.js';
import { openSheet, field, choiceChips, confirmSheet } from '../sheet.js';
import { formatDay, todayIso } from '../dates.js';
import { cityOf, personName, KINDS, SLOTS, MEALS, MEAL_SLOT } from '../model.js';
import { safeUrl, hostLabel, linkKind, newId } from '../safe.js';
import { linkChip, SLOT_INFO } from './days.js';
import { ideaFilters, isFood, mealsOf, MEAL_LABELS } from '../journal.js';

const KIND_INFO = {
  food: { label: 'Food', icon: 'bowl' },
  see: { label: 'See', icon: 'torii' },
  shop: { label: 'Shop', icon: 'bag' },
  night: { label: 'Night', icon: 'moon' },
  stay: { label: 'Stay', icon: 'stays' },
  other: { label: 'Other', icon: 'sparkle' },
};
const LINK_ICON = { instagram: 'instagram', maps: 'pin' };

let filter = 'all';
let bloomId = null;



const tileIcon = (idea) => {
  const href = safeUrl(idea.url);
  const kind = href ? linkKind(href) : null;
  return LINK_ICON[kind] || KIND_INFO[idea.kind]?.icon || 'sparkle';
};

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
          filter = 'all';
          await ctx.commit({ type: 'addIdea', idea: { id: newIdeaId, ...fields } });
        }
      };
      add(body,
        field('Link', link, 'Instagram, Google Maps, Tabelog, anything'),
        field('Name', title),
        field('Note', note),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'City'), city),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Kind'), kind),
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
        ctx.commit({ type: 'setHeart', id: idea.id, on: !loved });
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

export const render = ({ main: root, rail }, ctx) => {
  const { trip } = ctx;
  const pool = trip.ideas.filter((i) => !isFood(i));
  if (filter !== 'all' && !trip.cities.some((c) => c.id === filter)) filter = 'all';
  const draw = () => {
    clear(root);
    clear(rail);
    const shown = pool.filter((i) => filter === 'all' || i.city === filter).slice().reverse();
    add(rail, cityRail(trip, pool, filter, (value) => {
      filter = value;
      draw();
      [...rail.querySelectorAll('.rail-filter')].find((b) => b.dataset.filter === value)?.focus();
    }));
    add(root,
      h('div', { class: 'section-head' },
        h('h2', { class: 'section-title' }, 'Ideas'),
        h('p', { class: 'section-sub' }, `${pool.length} saved`)),
      !ctx.readOnly && h('button', { type: 'button', class: 'add-wide', on: { click: () => ideaSheet(ctx) } }, icon('plus'), 'Add an idea'),
      shown.length
        ? h('ul', { class: 'idea-list' }, shown.map((i) => ideaItem(ctx, i)))
        : h('div', { class: 'empty' },
          h('strong', {}, filter === 'all' ? 'No ideas yet' : `No ${cityOf(trip, filter)?.name || ''} ideas yet`),
          'Paste an Instagram post, a Maps pin or any link you want to try. Food goes in the Food tab.'),
    );
  };
  draw();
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
