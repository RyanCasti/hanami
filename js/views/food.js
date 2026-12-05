// The Food tab: places to eat, each with a Maps link, whether it needs booking, and when to book.
import { h, add, clear } from '../dom.js';
import { icon } from '../icons.js';
import { openSheet, field, choiceChips, toggleChips, confirmSheet } from '../sheet.js';
import { todayIso, formatDay, formatShort } from '../dates.js';
import { cityOf, MEALS } from '../model.js';
import { safeUrl, hostLabel, newId } from '../safe.js';
import { linkChip } from './days.js';
import { pinSheet, heartButton, plannedFor, cityRail, packageChips, packageField } from './ideas.js';
import { packageOf } from '../packages.js';
import { isFood, bookWhen, foodOrder, foodSummary, bookingQueue, reorder, targetsOf, mustGoList, bookedDates, mealsOf, mealsText, MEAL_LABELS, notesFor } from '../journal.js';
import { noteCard } from './stays.js';
import { whenBadge, mapLink } from './meals.js';

// The order the booking choice offers. '' stands for "not sure" (stored as null).
const BOOKING_INFO = [
  { value: '', label: 'Not sure' },
  { value: 'to-book', label: 'To book' },
  { value: 'booked', label: 'Booked' },
  { value: 'walk-in', label: 'No booking needed' },
];

let filter = 'all';

export const foodSheet = (ctx, idea = null) => {
  const { trip } = ctx;
  openSheet({
    title: idea ? 'Edit place' : 'Add a place to eat',
    build: (body, close) => {
      const newFoodId = newId('idea');
      let done = false;
      const title = h('input', { class: 'input', value: idea?.title || '', maxLength: 120, placeholder: 'Fuunji, Shinjuku', autocomplete: 'off', autofocus: !idea });
      const maps = h('input', { class: 'input', type: 'url', inputMode: 'url', value: idea?.maps || '', placeholder: 'https://maps.app.goo.gl/…', autocomplete: 'off' });
      const link = h('input', { class: 'input', type: 'url', inputMode: 'url', value: idea?.url || '', placeholder: 'https://www.instagram.com/p/…', autocomplete: 'off' });
      const note = h('textarea', { class: 'input', maxLength: 600, placeholder: 'What to order, opening hours, how bookings work' });
      note.value = idea?.note || '';
      const hours = h('input', { class: 'input', value: idea?.hours || '', maxLength: 160, placeholder: '11:30–14:00, 17:30–21:00; closed Wed', autocomplete: 'off' });
      const city = choiceChips({ label: 'City', value: idea?.city ?? null, allowNone: true, options: trip.cities.map((c) => ({ value: c.id, label: c.name })) });
      const meals = toggleChips({ label: 'Good for', values: mealsOf(idea), options: MEALS.map((m) => ({ value: m, label: MEAL_LABELS[m] })) });
      const booking = choiceChips({ label: 'Booking', value: idea?.booking ?? '', options: BOOKING_INFO });
      const bookOn = h('input', { class: 'input', type: 'date', value: idea?.bookOn || '' });
      const whenField = field('When to book', bookOn, 'The day to book: when bookings open, or your own deadline');
      const opens = h('input', { class: 'input', value: idea?.bookOpens || '', maxLength: 160, placeholder: 'Sat 16 Jan, 9:00 JST (11:00 Sydney) on TableCheck', autocomplete: 'off' });
      const opensField = field('Bookings open', opens, 'One line for the Booked & must-go list: when and where seats open');
      const pkg = packageChips(trip, idea);
      const mustGo = toggleChips({ label: 'Must-go', values: idea?.mustGo ? ['must'] : [], options: [{ value: 'must', label: 'Must-go' }] });
      const plan = h('textarea', { class: 'input', maxLength: 600, placeholder: 'Opens Tue 1 Dec, 4:00pm Sydney on omakase.in. Lunch or dinner, main counter' });
      plan.value = idea?.bookPlan || '';
      // Target dates: one row each, first choice first.
      const targetRows = h('div', { class: 'target-rows' });
      const targetRow = (t = {}) => {
        const date = h('input', { class: 'input', type: 'date', value: t.date || '', 'aria-label': 'Date' });
        const meal = h('select', { class: 'input', 'aria-label': 'Meal' },
          h('option', { value: '' }, 'Any meal'),
          MEALS.map((m) => h('option', { value: m, selected: t.meal === m }, MEAL_LABELS[m])));
        const time = h('input', { class: 'input', value: t.time || '', maxLength: 40, placeholder: 'Time (optional)', 'aria-label': 'Time', autocomplete: 'off' });
        const tnote = h('input', { class: 'input', value: t.note || '', maxLength: 120, placeholder: 'Note (optional)', 'aria-label': 'Note', autocomplete: 'off' });
        const row = h('div', { class: 'target-row' }, date, meal, time, tnote,
          h('button', { type: 'button', class: 'icon-btn small', 'aria-label': 'Remove this date', on: { click: () => row.remove() } }, icon('close', 18)));
        row.read = () => (date.value ? { date: date.value, meal: meal.value || null, time: time.value.trim(), note: tnote.value.trim() } : null);
        targetRows.append(row);
      };
      targetsOf(idea).forEach(targetRow);
      const targetsField = h('div', { class: 'field' },
        h('span', { class: 'field-label' }, 'Target dates'),
        targetRows,
        h('button', { type: 'button', class: 'book-add', on: { click: () => targetRow() } }, icon('plus', 16), 'Add a date'),
        h('span', { class: 'field-hint' }, 'First choice first, then fallbacks. Rows without a date are dropped.'));
      const planField = field('How to book', plan, 'The details for the To book list: when seats open, where, which seating you want');
      // A date and a plan only matter while the place still needs booking.
      const syncWhen = () => { whenField.hidden = opensField.hidden = planField.hidden = targetsField.hidden = ['booked', 'walk-in'].includes(booking.value); };
      booking.addEventListener('click', syncWhen);
      syncWhen();
      const error = h('p', { class: 'lock-error', role: 'alert' });
      const save = async () => {
        for (const [input, what] of [[maps, 'Maps links'], [link, 'Links']]) {
          if (input.value.trim() && !safeUrl(input.value)) return (error.textContent = `${what} need to start with https://`);
        }
        const url = safeUrl(link.value);
        if (!title.value.trim() && !url) return (error.textContent = 'Add a name first.');
        const fields = {
          title: title.value.trim() || hostLabel(url),
          maps: safeUrl(maps.value),
          url,
          note: note.value.trim(),
          city: city.value,
          meals: meals.value,
          hours: hours.value.trim(),
          booking: booking.value || null,
          bookOn: whenField.hidden ? null : bookOn.value || null,
          bookOpens: opensField.hidden ? (idea?.bookOpens ?? '') : opens.value.trim(),
          mustGo: mustGo.value.includes('must'),
          bookPlan: plan.value.trim(),
          targets: [...targetRows.children].map((r) => r.read()).filter(Boolean),
          ...(pkg && { package: pkg.value }),
        };
        if (done) return;
        done = true;
        close();
        if (idea) await ctx.commit({ type: 'editIdea', id: idea.id, fields });
        else {
          filter = 'all';
          await ctx.commit({ type: 'addIdea', idea: { id: newFoodId, kind: 'food', ...fields } });
        }
      };
      add(body,
        field('Name', title),
        field('Google Maps link', maps, 'In Google Maps: Share, then Copy link. Leave empty to search by name.'),
        field('Other link', link, 'Instagram, Tabelog, the restaurant site'),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'City'), city),
        field('Opening hours', hours, 'As you would write it, with closed days'),
        pkg && packageField(pkg),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Good for'), meals, h('span', { class: 'field-hint' }, 'Pick any that fit')),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Booking'), booking),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Must-go'), mustGo, h('span', { class: 'field-hint' }, 'Shows it in Booked & must-go at the top, even before it is booked')),
        whenField,
        opensField,
        targetsField,
        planField,
        field('Note', note),
        error,
        h('div', { class: 'sheet-actions' },
          idea && h('button', {
            class: 'btn danger',
            type: 'button',
            on: {
              click: async () => {
                close();
                const ok = await confirmSheet({ title: 'Delete this place?', text: `"${idea.title}" will be removed for both of you.`, confirmLabel: 'Delete', danger: true });
                if (ok) await ctx.commit({ type: 'deleteIdea', id: idea.id });
              },
            },
          }, 'Delete'),
          h('button', { class: 'btn primary', type: 'button', on: { click: save } }, idea ? 'Save' : 'Add place')),
      );
    },
  });
};

const bookingCell = (ctx, idea) => {
  const value = idea.booking ?? '';
  const label = BOOKING_INFO.find((b) => b.value === value)?.label || 'Not sure';
  if (ctx.readOnly) return h('span', { class: `food-status is-${value || 'unsure'}` }, label);
  return h('select', {
    class: `food-status is-${value || 'unsure'}`,
    'aria-label': `Booking for ${idea.title || 'this place'}`,
    on: { change: (e) => ctx.commit({ type: 'editIdea', id: idea.id, fields: { booking: e.target.value || null } }) },
  }, BOOKING_INFO.map((b) => h('option', { value: b.value, selected: b.value === value }, b.label)));
};

const foodRow = (ctx, idea, today) => {
  const { trip } = ctx;
  const map = mapLink(trip, idea);
  const when = bookWhen(idea, today);
  const planned = plannedFor(trip, idea);
  return h('tr', { class: 'food-row' },
    h('td', { class: 'food-place' },
      h('h3', { class: 'idea-title' }, idea.title || 'Untitled', idea.mustGo === true && h('span', { class: 'must-tag' }, 'Must-go')),
      packageOf(trip, idea) && h('p', { class: 'food-pkg' }, `${packageOf(trip, idea).name} package`),
      idea.note && h('p', { class: 'idea-note food-note' }, idea.note),
      h('div', { class: 'food-links' }, map, linkChip(idea.url)),
      planned.length > 0 && h('p', { class: 'idea-pinned' }, `Planned for ${planned.join(' and ')}`)),
    h('td', { class: 'food-cell', dataset: { label: 'City' } }, cityOf(trip, idea.city)?.name || h('span', { class: 'food-none' }, 'Anywhere')),
    h('td', { class: 'food-cell food-hours', dataset: { label: 'Hours' } },
      idea.hours?.trim() ? h('span', {}, idea.hours.trim()) : h('span', { class: 'food-none' }, 'Not added'),
      mealsText(idea) && h('span', { class: 'food-meals' }, `Good for ${mealsText(idea).toLowerCase()}`)),
    h('td', { class: 'food-cell', dataset: { label: 'Booking' } }, bookingCell(ctx, idea)),
    h('td', { class: 'food-cell', dataset: { label: 'When to book' } },
      when.tone === 'none' ? h('span', { class: 'food-none' }, when.text || 'Not set') : whenBadge(idea, today)),
    h('td', { class: 'food-actions' },
      heartButton(ctx, idea),
      !ctx.readOnly && h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Plan it for a day', on: { click: () => pinSheet(ctx, idea) } }, icon('calendarPin', 20)),
      !ctx.readOnly && h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Edit or delete', on: { click: () => foodSheet(ctx, idea) } }, icon('edit', 20))),
  );
};

// One place in the To book list: its rank, when to book, the detailed plan, and buttons to change the order.
const queueItem = (ctx, idea, n, ids, today) => {
  const move = (dir) => ctx.commit({ type: 'setBookOrder', ids: reorder(ids, idea.id, dir), moved: idea.id });
  const when = bookWhen(idea, today);
  const btn = (name, label, dir, disabled = false) => h('button', { type: 'button', class: 'icon-btn small', 'aria-label': label, disabled, on: { click: () => move(dir) } }, icon(name, 18));
  const plan = idea.bookPlan?.trim();
  const targets = targetsOf(idea);
  return h('li', { class: `book-item${n ? '' : ' unranked'}` },
    h('span', { class: 'book-rank', 'aria-label': n ? `Choice ${n}` : 'Not ranked' }, n ? String(n) : '–'),
    h('div', { class: 'book-body' },
      h('div', { class: 'book-head' },
        h('h4', { class: 'book-title' }, idea.title || 'Untitled'),
        when.tone === 'none' ? null : whenBadge(idea, today)),
      targets.length > 0 && h('div', { class: 'book-targets' },
        h('span', { class: 'book-label' }, 'Target dates'),
        h('ol', {}, targets.map((t, k) => h('li', { class: k ? 'fallback' : 'first' },
          h('span', { class: 'target-tag' }, k ? 'Fallback' : 'Target'),
          h('strong', {}, formatDay(t.date)),
          t.meal && h('span', {}, MEAL_LABELS[t.meal]),
          t.time && h('span', {}, t.time),
          t.note && h('em', {}, t.note))))),
      plan ? h('p', { class: 'book-plan' }, plan) : h('p', { class: 'book-plan food-none' }, 'No booking details yet. Edit the place to add when and how to book.'),
      h('div', { class: 'food-links' }, linkChip(idea.url), mapLink(ctx.trip, idea))),
    !ctx.readOnly && h('div', { class: 'book-moves' },
      n
        ? [btn('up', `Move ${idea.title} up`, 'up', n === 1), btn('down', `Move ${idea.title} down`, 'down', n === ids.length),
          btn('close', `Take ${idea.title} out of the order`, 'remove')]
        : h('button', { type: 'button', class: 'book-add', on: { click: () => move('add') } }, icon('plus', 16), 'Rank'),
      h('button', { type: 'button', class: 'icon-btn small', 'aria-label': `Edit ${idea.title}`, on: { click: () => foodSheet(ctx, idea) } }, icon('edit', 18))));
};

// One place in Booked & must-go: booked ones show the booked dates; the rest show target dates and
// when bookings open (or that it is walk-in).
const MUST_STATUS = { booked: 'Booked', 'walk-in': 'Walk-in', 'to-book': 'To book' };
const dateLine = (t, k, tag) => h('li', { class: k ? 'fallback' : 'first' },
  h('span', { class: 'target-tag' }, tag),
  h('strong', {}, formatDay(t.date)),
  t.meal && h('span', {}, MEAL_LABELS[t.meal]),
  t.time && h('span', {}, t.time),
  t.note && h('em', {}, t.note.replace(/^booked\s*[—–-]\s*/i, '')));
const mustItem = (ctx, idea, today) => {
  const booking = idea.booking ?? null;
  const booked = booking === 'booked';
  const dates = booked ? bookedDates(idea) : targetsOf(idea);
  const opens = idea.bookOpens?.trim();
  const on = typeof idea.bookOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(idea.bookOn) ? idea.bookOn : null;
  let howLine = null;
  if (booking === 'walk-in') howLine = opens || 'Walk-in, no booking. Queue on the day.';
  else if (!booked) howLine = opens || (on ? `Book from ${formatShort(on)}` : 'Not known yet');
  return h('li', { class: `must-item is-${booking || 'unsure'}` },
    h('div', { class: 'book-head' },
      h('h4', { class: 'book-title' }, idea.title || 'Untitled'),
      h('span', { class: `must-status is-${booking || 'unsure'}` }, MUST_STATUS[booking] || 'Not sure'),
      !booked && whenBadge(idea, today),
      !ctx.readOnly && h('button', { type: 'button', class: 'icon-btn small must-edit', 'aria-label': `Edit ${idea.title}`, on: { click: () => foodSheet(ctx, idea) } }, icon('edit', 18))),
    dates.length > 0
      ? h('div', { class: 'book-targets' },
        h('ol', {}, dates.map((t, k) => dateLine(t, booked ? 0 : k, booked ? 'Booked' : (k ? 'Fallback' : 'Target')))))
      : h('p', { class: 'book-plan food-none' }, booked ? 'Booked date not added yet' : 'No target date yet'),
    howLine && h('p', { class: 'must-how' }, h('span', { class: 'book-label' }, booking === 'walk-in' ? 'No booking' : 'Bookings open'), ' ', howLine),
    idea.hours?.trim() && h('p', { class: 'must-hours' }, idea.hours.trim()),
    h('div', { class: 'food-links' }, mapLink(ctx.trip, idea), linkChip(idea.url)));
};

const mustGoSection = (ctx, pool, today) => {
  const list = mustGoList(pool);
  if (!list.length) return null;
  return h('section', { class: 'book-queue must-go', 'aria-label': 'Booked and must-go' },
    h('div', { class: 'section-head' },
      h('h3', { class: 'section-title small' }, 'Booked & must-go'),
      h('p', { class: 'section-sub' }, 'Must-gos by date, booked ones at the bottom')),
    h('ul', { class: 'book-list' }, list.map((i) => mustItem(ctx, i, today))));
};

const bookingSection = (ctx, pool, today) => {
  const { ranked, unranked } = bookingQueue(pool);
  if (!ranked.length && !unranked.length) return null;
  const ids = ranked.map((i) => i.id);
  return h('section', { class: 'book-queue', 'aria-label': 'To book' },
    h('div', { class: 'section-head' },
      h('h3', { class: 'section-title small' }, 'To book'),
      h('p', { class: 'section-sub' }, ranked.length ? 'In order of preference' : 'Tap Rank to set your order')),
    ranked.length > 0 && h('ol', { class: 'book-list' }, ranked.map((i, k) => queueItem(ctx, i, k + 1, ids, today))),
    unranked.length > 0 && h('p', { class: 'book-sub' }, ranked.length ? 'Not ranked yet' : 'Still to book'),
    unranked.length > 0 && h('ul', { class: 'book-list' }, unranked.map((i) => queueItem(ctx, i, 0, ids, today))));
};

export const render = ({ main: root, rail }, ctx) => {
  const { trip } = ctx;
  const pool = trip.ideas.filter(isFood);
  if (filter !== 'all' && !trip.cities.some((c) => c.id === filter)) filter = 'all';
  const draw = () => {
    clear(root);
    clear(rail);
    const today = todayIso();
    const shown = foodOrder(pool.filter((i) => filter === 'all' || i.city === filter));
    add(rail, cityRail(trip, pool, filter, (value) => {
      filter = value;
      draw();
      [...rail.querySelectorAll('.rail-filter')].find((b) => b.dataset.filter === value)?.focus();
    }));
    add(root,
      h('div', { class: 'section-head' },
        h('h2', { class: 'section-title' }, 'Food'),
        h('p', { class: 'section-sub' }, foodSummary(pool))),
      notesFor(trip, 'food').length > 0 && h('div', { class: 'notes food-notes' }, notesFor(trip, 'food').map(noteCard)),
      mustGoSection(ctx, pool, today),
      bookingSection(ctx, pool, today),
      h('h3', { class: 'section-title small food-all' }, 'All places'),
      !ctx.readOnly && h('button', { type: 'button', class: 'add-wide', on: { click: () => foodSheet(ctx) } }, icon('plus'), 'Add a place to eat'),
      shown.length
        ? h('table', { class: 'food-table' },
          h('thead', {}, h('tr', {},
            ...['Place', 'City', 'Hours', 'Booking', 'When to book'].map((t) => h('th', { scope: 'col' }, t)),
            h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, 'Actions')))),
          h('tbody', {}, shown.map((i) => foodRow(ctx, i, today))))
        : h('div', { class: 'empty' },
          h('strong', {}, filter === 'all' ? 'No places to eat yet' : `Nothing to eat in ${cityOf(trip, filter)?.name || ''} yet`),
          'Add a ramen shop, a sushi counter or a cafe, with its Maps link, the meals it suits and when to book.'),
    );
  };
  draw();
};
