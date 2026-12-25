// Food on the day view: meal cards that sit in the Morning, Afternoon and Evening slots next to the plans.
import { h, add } from '../dom.js';
import { icon } from '../icons.js';
import { openSheet, field, confirmSheet } from '../sheet.js';
import { formatDay, todayIso } from '../dates.js';
import { MEAL_SLOT } from '../model.js';
import { safeUrl, linkKind, newId } from '../safe.js';
import { linkChip } from './days.js';
import { detailsList } from './stays.js';
import { mealChoices, foodMapUrl, planMapUrl, bookWhen, cityName } from '../journal.js';

const listOf = (x) => (Array.isArray(x) ? x : []);

const BADGE = { overdue: 'overdue', soon: 'tbc', done: 'booked', todo: '', set: '' };

// The booking pill a food place shows: Booked, Book 5 Dec, Book now. Nothing for walk-ins or unknowns.
export const whenBadge = (idea, today = todayIso()) => {
  const when = bookWhen(idea, today);
  if (!when.text || when.tone === 'none') return null;
  return h('span', { class: `badge ${BADGE[when.tone]}`.trim() }, when.text);
};

export const mapLink = (trip, idea, compact = false) => {
  const map = foodMapUrl(trip, idea);
  if (!map) return null;
  return h('a', {
    class: 'food-map',
    href: map.href,
    target: '_blank',
    rel: 'noopener noreferrer',
    'aria-label': `${map.search ? 'Search Google Maps for' : 'Open in Google Maps:'} ${idea.title}`,
  }, icon('pin', 16), compact ? 'Maps' : map.search ? 'Search' : 'Open');
};

export const mealSheet = (ctx, day, meal, label) => {
  const { trip } = ctx;
  openSheet({
    title: `${label}, ${formatDay(day.date)}`,
    build: (body, close) => {
      let done = false;
      const planId = newId('plan');
      const ideaId = newId('idea');
      const plan = (idea) => {
        if (done) return;
        done = true;
        close();
        ctx.commit({ type: 'addPlan', date: day.date, item: { id: planId, slot: MEAL_SLOT[meal], meal, text: idea.title || 'Food', time: null, url: safeUrl(idea.url) || safeUrl(idea.maps), ideaId: idea.id } });
      };
      const chips = (list) => h('div', { class: 'chips' }, ...list.map((idea) =>
        h('button', { type: 'button', class: 'chip', on: { click: () => plan(idea) } }, idea.title || 'Untitled')));
      const { suggested, city, elsewhere } = mealChoices(trip, day, meal);
      const here = cityName(trip, day.city);

      // Or a new place: it goes into the Food tab too, so it gets a booking status and Maps link.
      const name = h('input', { class: 'input', maxLength: 120, placeholder: 'Name of the place', autocomplete: 'off' });
      const maps = h('input', { class: 'input', type: 'url', inputMode: 'url', placeholder: 'https://maps.app.goo.gl/… (optional)', autocomplete: 'off' });
      const error = h('p', { class: 'lock-error', role: 'alert' });
      const addNew = async () => {
        if (!name.value.trim()) return (error.textContent = 'Write the name of the place first.');
        if (maps.value.trim() && !safeUrl(maps.value)) return (error.textContent = 'Maps links need to start with https://');
        if (done) return;
        const idea = { id: ideaId, kind: 'food', title: name.value.trim(), url: null, maps: safeUrl(maps.value), note: '', hours: '', city: day.city || null, booking: null, bookOn: null, meals: [meal] };
        await ctx.commit({ type: 'addIdea', idea });
        plan(idea);
      };
      name.addEventListener('keydown', (e) => e.key === 'Enter' && addNew());

      add(body,
        suggested.length > 0 && h('div', { class: 'field' }, h('span', { class: 'field-label' }, `${label} in ${here}`), chips(suggested)),
        city.length > 0 && h('div', { class: 'field' }, h('span', { class: 'field-label' }, `More food in ${here}`), chips(city)),
        elsewhere.length > 0 && h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Food in other cities'), chips(elsewhere)),
        !suggested.length && !city.length && !elsewhere.length && h('p', { class: 'sheet-text' }, 'No places in the Food tab yet. Add one here.'),
        h('div', { class: 'field meal-new' }, h('span', { class: 'field-label' }, 'Or a new place'), name, maps),
        error,
        h('div', { class: 'sheet-actions' }, h('button', { class: 'btn primary', type: 'button', on: { click: addNew } }, 'Add new place')),
      );
    },
  });
};

// Cards opened on this page load stay open when the day redraws after a save.
const openCards = new Set();

// The Maps chip on a day's card.
const mapChip = (map, name) => map && h('a', {
  class: 'food-map',
  href: map.href,
  target: '_blank',
  rel: 'noopener noreferrer',
  'aria-label': `${map.search ? 'Search Google Maps for' : 'Open in Google Maps:'} ${name}`,
}, icon('pin', 16), 'Maps');

// The Maps chip for a stop on its own, for the Now and next strip.
export const stopMap = (trip, day, plan, idea) => mapChip(planMapUrl(trip, { ...plan, city: day.city }, idea), plan.text);

// The tile on a plan that isn't food, by the kind of idea it comes from.
const KIND_ICON = { shop: 'bag', see: 'torii', night: 'moon', stay: 'stays', other: 'sparkle' };

// Every stop on a day, food or not, as one card. Collapsed: name, the one-line summary, time and pills.
// Tap to show hours, the Maps and website links, and the details (the place's, then this day's).
// A food stop shows its place's name; any other plan keeps its own text, which says what you're doing there.
export const stopCard = (ctx, day, { plan, idea }, today) => {
  const { trip } = ctx;
  const food = Boolean(plan.meal);
  const name = (food ? idea?.title : plan.text) || plan.text || idea?.title || (food ? 'Food' : 'Plan');
  const hours = idea?.hours?.trim() && idea.booking !== 'booked' && h('p', { class: 'meal-hours' }, icon('clock', 14), idea.hours.trim());
  const map = planMapUrl(trip, { ...plan, city: day.city }, idea);
  const site = (food ? [idea?.url, plan.url] : [plan.url, idea?.url]).map(safeUrl).find((u) => u && linkKind(u) !== 'maps');
  const links = [mapChip(map, name), linkChip(site)].filter(Boolean);
  // Details show whether or not it's booked: the idea's own, then any for this day's plan.
  const details = detailsList(ctx, [...listOf(idea?.details), ...listOf(plan.details)]);
  const hasMore = Boolean(hours || links.length || details);
  const key = plan.id || name;
  const open = hasMore && openCards.has(key);
  const more = hasMore && h('div', { class: 'meal-more', hidden: !open },
    hours,
    links.length > 0 && h('div', { class: 'meal-meta' }, ...links),
    details);
  // A short reminder pill such as "Get ticket": the plan's own tag, else the place's.
  const tagText = [plan.tag, idea?.tag].find((t) => typeof t === 'string' && t.trim())?.trim();
  const tag = tagText && h('span', { class: 'badge tbc' }, tagText);
  const badge = idea && (food || idea.booking) && whenBadge(idea, today);
  // The plan's own description (what you're doing that day), else its place's.
  const summary = [plan.summary, idea?.summary].find((t) => typeof t === 'string' && t.trim())?.trim();
  const head = [
    h('span', { class: 'meal-name' }, name),
    summary && h('span', { class: 'meal-summary' }, summary),
    (plan.time || badge || tag) && h('span', { class: 'meal-meta' },
      plan.time && h('span', { class: 'meal-time' }, icon('clock', 14), plan.time),
      badge, tag),
  ];
  const toggle = hasMore
    ? h('button', {
      type: 'button',
      class: 'meal-toggle',
      'aria-expanded': String(open),
      on: {
        click: (e) => {
          const now = e.currentTarget.getAttribute('aria-expanded') !== 'true';
          e.currentTarget.setAttribute('aria-expanded', String(now));
          more.hidden = !now;
          if (now) openCards.add(key); else openCards.delete(key);
        },
      },
    }, ...head, h('span', { class: 'meal-chevron', 'aria-hidden': 'true' }, icon('down', 16)))
    : h('div', { class: 'meal-toggle static' }, ...head);
  return h('div', { class: food ? 'meal-card' : 'meal-card plan-card', dataset: { stop: plan.id || '' } },
    h('span', { class: 'meal-tile', 'aria-hidden': 'true' }, icon(food ? 'bowl' : KIND_ICON[idea?.kind] || 'calendarPin', 18)),
    h('div', { class: 'meal-body' }, toggle, more),
    !ctx.readOnly && h('button', {
      type: 'button',
      class: 'icon-btn small',
      'aria-label': `Remove ${plan.text}`,
      on: {
        click: async () => {
          const ok = food
            ? await confirmSheet({ title: 'Take this off the day?', text: `"${plan.text}" comes off ${formatDay(day.date)}. It stays in the Food tab.`, confirmLabel: 'Remove' })
            : await confirmSheet({ title: 'Remove this plan?', text: `"${plan.text}" will come off ${formatDay(day.date)}.`, confirmLabel: 'Remove' });
          if (ok) await ctx.commit({ type: 'deletePlan', date: day.date, id: plan.id });
        },
      },
    }, icon('close')));
};

// An open meal on the day: a dashed row in its slot, so it's clear lunch is still to pick.
export const mealGap = (ctx, day, meal, label) => {
  const inner = [
    h('span', { class: 'meal-gap-icon', 'aria-hidden': 'true' }, icon('bowl', 16)),
    h('span', { class: 'meal-gap-text' }, h('strong', {}, label), ' not picked yet'),
  ];
  return ctx.readOnly
    ? h('div', { class: 'meal-gap' }, ...inner)
    : h('button', { type: 'button', class: 'meal-gap', 'aria-label': `Pick ${label.toLowerCase()}`, on: { click: () => mealSheet(ctx, day, meal, label) } },
      ...inner, h('span', { class: 'meal-gap-add', 'aria-hidden': 'true' }, icon('plus'), 'Add'));
};
