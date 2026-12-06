import { h, add, reducedMotion } from '../dom.js';
import { icon } from '../icons.js';
import { openSheet, field, confirmSheet } from '../sheet.js';
import { formatDay, formatFull, todayIso } from '../dates.js';
import { stayFor, cityOf, personName, SLOTS, MEALS, MEAL_SLOT } from '../model.js';
import { safeUrl, hostLabel, linkKind, newId, safeStorage } from '../safe.js';
import { dayGroups, daySubtitle, isFood, MEAL_LABELS } from '../journal.js';
import { foodCard, mealGap, mealSheet } from './meals.js';
import { detailsList } from './stays.js';
import { assignmentOf, packagesOn, hoursText } from '../packages.js';

export const SLOT_INFO = {
  morning: { label: 'Morning' },
  afternoon: { label: 'Afternoon' },
  evening: { label: 'Evening' },
};
const LINK_ICON = { instagram: 'instagram', maps: 'pin', web: 'globe' };

let currentDate = null;
let keyHandler = null;
let layoutQuery = null;
let layoutHandler = null;

export const resetDay = () => {
  currentDate = null;
};

const pickDate = (trip, arg) => {
  const dates = trip.days.map((d) => d.date);
  if (arg && dates.includes(arg)) return arg;
  if (currentDate && dates.includes(currentDate)) return currentDate;
  const today = todayIso();
  if (dates.includes(today)) return today;
  const last = safeStorage.get('hanami:lastDay');
  if (last && dates.includes(last)) return last;
  return dates[0];
};

export const linkChip = (url) => {
  const href = safeUrl(url);
  if (!href) return null;
  return h('a', { class: 'link-chip', href, target: '_blank', rel: 'noopener noreferrer' }, icon(LINK_ICON[linkKind(href)], 15), h('span', { class: 'link-chip-text' }, hostLabel(href)));
};

// The meal that belongs in each slot: breakfast in the morning, lunch in the afternoon, dinner in the evening.
const SLOT_MEAL = Object.fromEntries(MEALS.map((m) => [MEAL_SLOT[m], m]));
const slotOf = (p) => (p.meal && MEAL_SLOT[p.meal]) || p.slot;

// By time. Untimed meals go first in their slot, untimed plans last.
const sortKey = (p) => p.time || (p.meal ? '00:00' : '99:99');
const sortPlan = (a, b) => sortKey(a).localeCompare(sortKey(b));

const addPlanSheet = (ctx, day, slot) => {
  const { trip } = ctx;
  openSheet({
    title: `${SLOT_INFO[slot].label}, ${formatDay(day.date)}`,
    build: (body, close) => {
      const id = newId('plan');
      let done = false;
      const text = h('input', { class: 'input', maxLength: 140, placeholder: 'Walk around Asakusa', autocomplete: 'off', autofocus: true });
      const time = h('input', { class: 'input', type: 'time' });
      const link = h('input', { class: 'input', type: 'url', inputMode: 'url', placeholder: 'https://', autocomplete: 'off' });
      const error = h('p', { class: 'lock-error', role: 'alert' });
      const submit = (item) => {
        if (done) return;
        done = true;
        close();
        ctx.commit({ type: 'addPlan', date: day.date, item: { id, slot, time: null, url: null, ...item } });
      };
      const save = () => {
        const url = link.value.trim();
        if (!text.value.trim()) return (error.textContent = 'Write what the plan is first.');
        if (url && !safeUrl(url)) return (error.textContent = 'Links need to start with https://');
        submit({ text: text.value.trim(), time: time.value || null, url: safeUrl(url) });
      };
      const pinned = new Set(trip.days.flatMap((d) => d.plan.map((p) => p.ideaId)).filter(Boolean));
      // Food goes through the meal picker, so it gets a booking status and Maps link: offer it first.
      const meal = SLOT_MEAL[slot];
      const food = meal && h('button', {
        type: 'button',
        class: 'add-food',
        on: { click: () => { done = true; close(); mealSheet(ctx, day, meal, MEAL_LABELS[meal]); } },
      }, icon('bowl', 18), h('span', {}, `Add food for ${MEAL_LABELS[meal].toLowerCase()}`), h('span', { 'aria-hidden': 'true' }, '→'));
      const nearby = trip.ideas.filter((i) => i.city === day.city && !pinned.has(i.id) && !isFood(i));
      add(body,
        food,
        field('What', text),
        field('Time (optional)', time),
        field('Link (optional)', link),
        error,
        h('div', { class: 'sheet-actions' }, h('button', { class: 'btn primary', type: 'button', on: { click: save } }, 'Add to the day')),
        nearby.length > 0 && h('div', { class: 'field' },
          h('span', { class: 'field-label' }, `Or pick one of your ${cityOf(trip, day.city)?.name || ''} ideas`),
          h('div', { class: 'chips' },
            ...nearby.map((idea) =>
              h('button', {
                type: 'button',
                class: 'chip',
                on: { click: () => submit({ text: idea.title || 'Idea', url: safeUrl(idea.url), ideaId: idea.id }) },
              }, idea.title || 'Idea')))),
      );
      text.addEventListener('keydown', (e) => e.key === 'Enter' && save());
    },
  });
};

const listOf = (x) => (Array.isArray(x) ? x : []);
const ideaOf = (ctx, p) => (p.ideaId && ctx.trip.ideas.find((i) => i.id === p.ideaId)) || null;

// The linked idea's details (tickets, tours), then the plan's own, folded away so the day stays short.
const planDetails = (ctx, p) => {
  const idea = ideaOf(ctx, p);
  const list = detailsList(ctx, [...listOf(idea?.details), ...listOf(p.details)]);
  const label = idea?.booking === 'booked' ? 'Booking details' : 'Details';
  return list && h('details', { class: 'fold plan-details' }, h('summary', {}, label), list);
};

const planItem = (ctx, day, p) =>
  h('div', { class: 'plan-item' },
    h('span', { class: 'plan-time' }, p.time || ''),
    h('div', { class: 'plan-body' },
      h('p', { class: 'plan-text' }, p.text),
      ideaOf(ctx, p)?.summary?.trim() && h('p', { class: 'plan-summary' }, ideaOf(ctx, p).summary.trim()),
      h('div', { class: 'plan-meta' },
        linkChip(p.url),
        p.ideaId && h('span', {}, icon('leaf', 14), ' From ideas'),
        h('span', {}, personName(ctx.trip, p.by))),
      planDetails(ctx, p)),
    !ctx.readOnly && h('button', {
      type: 'button',
      class: 'icon-btn small',
      'aria-label': `Remove ${p.text}`,
      on: {
        click: async () => {
          const ok = await confirmSheet({ title: 'Remove this plan?', text: `"${p.text}" will come off ${formatDay(day.date)}.`, confirmLabel: 'Remove' });
          if (ok) await ctx.commit({ type: 'deletePlan', date: day.date, id: p.id });
        },
      },
    }, icon('close')));

const sleepLine = (ctx, day, isLast) => {
  if (!day.sleep) {
    return isLast
      ? h('div', { class: 'day-sleep' }, icon('plane', 18), h('span', { class: 'day-sleep-name' }, 'Flying home tonight'))
      : h('div', { class: 'day-sleep' }, icon('stays', 18), h('span', { class: 'day-sleep-name' }, "Tonight's stay isn't set in the trip file"));
  }
  const stay = stayFor(ctx.trip, day.sleep, day.date);
  const options = ctx.trip.stays.filter((s) => s.group === day.sleep && s.status === 'option').length;
  return h('button', { type: 'button', class: 'day-sleep', on: { click: () => ctx.go('stays') } },
    icon('stays', 18),
    h('span', { class: 'day-sleep-name' }, stay ? stay.name : 'Hotel not chosen yet'),
    stay
      ? h('span', { class: `badge ${stay.status}` }, stay.status === 'booked' ? 'Booked' : 'Picked')
      : h('span', { class: 'badge tbc' }, options ? `${options} option${options === 1 ? '' : 's'}` : 'To find'));
};

// The one ornament: a hairline frame with diamond corners (day card and booked stay only).
export const frame = () => h('div', { class: 'frame', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'));

// The packages pencilled in for this day (from the Ideas tab's Trip board): one line each, linking to the package.
const dayPackages = (ctx, day) => {
  const pkgs = packagesOn(ctx.trip, assignmentOf(ctx.trip), day.date);
  if (!pkgs.length) return null;
  return h('ul', { class: 'day-pkgs', 'aria-label': 'Packages for this day' }, pkgs.map((p) => h('li', {},
    h('button', { type: 'button', class: 'day-pkg', on: { click: () => ctx.go('ideas', p.id) } },
      h('span', { class: 'day-pkg-text' }, h('strong', {}, p.name), p.summary && ` — ${p.summary}`),
      hoursText(p) && h('span', { class: 'day-pkg-hrs' }, hoursText(p)),
      h('span', { class: 'day-pkg-go', 'aria-hidden': 'true' }, '→')))));
};

const dayCard = (ctx, day, n) => {
  const { trip } = ctx;
  const today = todayIso();
  const cityName = cityOf(trip, day.city)?.name || day.city || '';
  const subtitle = daySubtitle(trip, day);
  return h('article', { class: 'day-card', dataset: { date: day.date }, 'aria-label': `Day ${n}, ${formatDay(day.date)}` },
    frame(),
    h('p', { class: 'day-eyebrow' }, [`Day ${n}`, cityName].filter(Boolean).join(' · ')),
    h('h2', { class: 'day-date' }, formatFull(day.date)),
    subtitle && h('p', { class: 'day-sub' }, subtitle),
    sleepLine(ctx, day, n === trip.days.length),
    dayPackages(ctx, day),
    day.travel.length > 0 && h('ol', { class: 'timeline' },
      ...day.travel.map((t) => h('li', {},
        h('span', { class: 'timeline-time' }, t.time || ''),
        h('span', { class: 'timeline-mark', 'aria-hidden': 'true' }),
        h('span', { class: 'timeline-text' }, t.text)))),
    h('div', { class: 'slots' },
      ...SLOTS.map((slot) => {
        const meal = SLOT_MEAL[slot];
        const items = day.plan.filter((p) => slotOf(p) === slot).sort(sortPlan);
        const hasMeal = items.some((p) => p.meal === meal);
        return h('section', { class: 'slot' },
          h('div', { class: 'slot-head' },
            h('h3', { class: 'slot-name' }, SLOT_INFO[slot].label),
            !ctx.readOnly && h('button', { type: 'button', class: 'slot-add', 'aria-label': `Add to ${SLOT_INFO[slot].label.toLowerCase()}`, on: { click: () => addPlanSheet(ctx, day, slot) } }, icon('plus'), 'Add')),
          meal && !hasMeal && mealGap(ctx, day, meal, MEAL_LABELS[meal]),
          items.map((p) => (p.meal
            ? foodCard(ctx, day, { plan: p, idea: ctx.trip.ideas.find((i) => i.id === p.ideaId) || null }, today)
            : planItem(ctx, day, p))));
      })));
};

const typing = (el) => el instanceof Element && el.closest('input, textarea, select, [contenteditable="true"]') !== null;

export const render = ({ main: root, rail }, ctx, { arg } = {}) => {
  const { trip } = ctx;
  if (!trip.days.length) {
    add(root, h('div', { class: 'empty' }, h('strong', {}, 'No days yet'), 'Add days to trip.json to see them here.'));
    return;
  }
  const today = todayIso();
  const start = pickDate(trip, arg);
  const cards = trip.days.map((d, i) => dayCard(ctx, d, i + 1));
  const track = h('div', { class: 'day-track' }, cards);

  // The rail is the route: days grouped under each stop, in order.
  const items = [];
  const labels = [];
  for (const g of dayGroups(trip)) {
    const label = h('span', { class: 'rail-label' }, g.name);
    labels.push({ label, first: g.days[0].n - 1, last: g.days[g.days.length - 1].n - 1 });
    add(rail, h('div', { class: 'rail-group', style: { '--n': String(g.days.length) } },
      label,
      ...g.days.map((dd) => {
        const item = h('button', {
          type: 'button',
          class: `rail-item rail-day${dd.date === today ? ' today' : ''}`,
          'aria-label': `Day ${dd.n}, ${formatDay(dd.date)}${dd.date === today ? ', today' : ''}`,
          on: { click: () => scrollToCard(dd.n - 1, true) },
        },
        h('span', { class: 'rail-day-date' }, h('b', {}, String(dd.dom)), h('span', {}, dd.weekday)),
        h('span', { class: 'rail-note' }, `Day ${dd.n}`));
        items.push(item);
        return item;
      })));
  }

  const step = () => (cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : track.clientWidth);
  const behavior = (smooth) => (smooth && !reducedMotion() ? 'smooth' : 'auto');
  let active = -1;
  let target = null; // the day a programmatic scroll is heading to; days passed on the way are not selected
  const setActive = (i, smooth) => {
    active = i;
    items.forEach((it, j) => it.setAttribute('aria-current', String(i === j)));
    cards.forEach((c, j) => c.classList.toggle('is-current', i === j));
    for (const { label, first, last } of labels) label.classList.toggle('here', i >= first && i <= last);
    currentDate = trip.days[i].date;
    safeStorage.set('hanami:lastDay', currentDate);
    const item = items[i];
    const ir = item.getBoundingClientRect();
    const rr = rail.getBoundingClientRect();
    if (rail.scrollWidth > rail.clientWidth + 1) {
      // Phone strip: centre the selected day.
      rail.scrollTo({ left: ir.left - rr.left + rail.scrollLeft - rail.clientWidth / 2 + item.clientWidth / 2, behavior: behavior(smooth) });
    } else if (rail.scrollHeight > rail.clientHeight + 1 && (ir.top < rr.top || ir.bottom > rr.bottom)) {
      // Desktop rail on a short screen: bring the selected day into view without scrolling the page.
      const delta = ir.top < rr.top ? ir.top - rr.top - 12 : ir.bottom - rr.bottom + 12;
      rail.scrollTo({ top: rail.scrollTop + delta, behavior: behavior(smooth) });
    }
  };
  function scrollToCard(i, smooth) {
    setActive(i, smooth);
    const s = step();
    if (s <= 0) return;
    target = Math.round(track.scrollLeft / s) === i ? null : i;
    track.scrollTo({ left: s * i, behavior: behavior(smooth) });
  }

  let frameId = 0;
  track.addEventListener('scroll', () => {
    cancelAnimationFrame(frameId);
    frameId = requestAnimationFrame(() => {
      const s = step();
      if (s <= 0) return; // desktop shows one card; the rail and arrow keys move between days
      const i = Math.max(0, Math.min(cards.length - 1, Math.round(track.scrollLeft / s)));
      if (target !== null) {
        if (i === target) target = null;
        return;
      }
      if (i !== active) setActive(i, true);
    });
  });
  // A finger or wheel on the track takes over from any programmatic scroll.
  for (const ev of ['pointerdown', 'wheel', 'touchstart']) track.addEventListener(ev, () => { target = null; }, { passive: true });

  // Crossing the desktop/phone breakpoint (an iPad rotating): line the carousel up with the selected day again.
  if (layoutQuery && layoutHandler) layoutQuery.removeEventListener?.('change', layoutHandler);
  layoutQuery = globalThis.matchMedia?.('(min-width: 960px)') || null;
  layoutHandler = () => {
    if (!track.isConnected) {
      layoutQuery?.removeEventListener?.('change', layoutHandler);
      layoutHandler = null;
      return;
    }
    requestAnimationFrame(() => scrollToCard(active, false));
  };
  layoutQuery?.addEventListener?.('change', layoutHandler);

  // Left and right arrows step through days, unless someone is typing or a sheet is open.
  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = (e) => {
    if (!track.isConnected) {
      document.removeEventListener('keydown', keyHandler);
      keyHandler = null;
      return;
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
    if (document.querySelector('dialog[open]') || typing(e.target)) return;
    const next = active + (e.key === 'ArrowRight' ? 1 : -1);
    if (next < 0 || next >= cards.length) return;
    e.preventDefault();
    scrollToCard(next, true);
  };
  document.addEventListener('keydown', keyHandler);

  add(root, track);
  scrollToCard(trip.days.findIndex((d) => d.date === start), false);
};
