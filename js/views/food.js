// The Food tab: Booked places on their own, then one ranked list of everywhere else, dragged into order.
// Each place is a small card (photo, area, ratings, status); tap it for the rest.
import { h, add, clear } from '../dom.js';
import { icon } from '../icons.js';
import { openSheet, field, choiceChips, toggleChips, confirmSheet } from '../sheet.js';
import { todayIso, formatDay } from '../dates.js';
import { cityOf, MEALS, CUISINES, cuisineOf } from '../model.js';
import { safeUrl, hostLabel, newId } from '../safe.js';
import { linkChip } from './days.js';
import { pinSheet, heartButton, plannedFor, cityRail, packageChips, packageField } from './ideas.js';
import { packageOf } from '../packages.js';
import {
  isFood, isHidden, bookWhen, foodSummary, targetsOf, bookedDates, mealsOf, mealsText, MEAL_LABELS, notesFor,
  bookedFood, foodRanking, mergeOrder, reorder, moveToRank, bookSoon, ratingOf, ratingText,
  FOOD_SORTS, sortByRating, districtKey, districtGroups,
} from '../journal.js';
import { noteCard, detailsList } from './stays.js';
import { whenBadge, mapLink } from './meals.js';
import { photoKind, shrinkPhoto } from '../photos.js';

// The booking choices, in the order the pickers show them. '' stands for "not sure" (stored as null).
const BOOKING_INFO = [
  { value: 'to-book', label: 'To book' },
  { value: 'walk-in', label: 'Walk-in' },
  { value: 'booked', label: 'Booked' },
  { value: '', label: 'Not sure' },
];
const STATUS_FILTERS = [{ value: 'all', label: 'All' }, ...BOOKING_INFO.filter((b) => b.value !== 'booked')];

// The emoji is decoration: screen readers read the label.
const cuisineEmoji = (c) => h('span', { class: 'cuisine-emoji', 'aria-hidden': 'true' }, c.emoji);
const inCuisine = (i) => cuisine === 'all' || (cuisine === 'none' ? !cuisineOf(i) : i.cuisine === cuisine);

let filter = 'all'; // city
let status = 'all'; // booking status in the ranking
let cuisine = 'all'; // food type: a CUISINES id, 'none' (no type yet) or 'all'
let sortBy = 'ours'; // the ranking's order: ours, or highest Tabelog / Google first
let rankCity = null; // whose ranking shows: a city id, or 'other' (null: the first city with places)
let district = 'all'; // the ranking's neighbourhood: a districtKey ('' for places with none) or 'all'
const open = new Set(); // cards showing their details
let refocus = null; // after a keyboard move, the grip to focus again
let refocusTimer = 0;

/* ---------- add and edit ---------- */

const RATING_ERROR = 'Ratings are numbers up to 5, like 4.4 or 3.65.';
const readRating = (input) => {
  const v = input.value.trim().replace(',', '.');
  if (!v) return { value: null };
  const n = ratingOf(Number(v));
  return n === null ? { error: RATING_ERROR } : { value: n };
};

export const foodSheet = (ctx, idea = null) => {
  const { trip } = ctx;
  openSheet({
    title: idea ? 'Edit place' : 'Add a place to eat',
    build: (body, close) => {
      const foodId = idea?.id || newId('idea');
      let done = false;
      const input = (value, props = {}) => h('input', { class: 'input', value: value ?? '', autocomplete: 'off', ...props });
      const title = input(idea?.title, { maxLength: 120, placeholder: 'Fuunji', autofocus: !idea });
      const area = input(idea?.area, { maxLength: 60, placeholder: 'Shinjuku' });
      // The neighbourhood it's filed under in the ranking's area filter, picked from the ones already in use.
      const districtInput = input(idea?.district, { maxLength: 40, placeholder: 'Shinjuku' });
      const districtNames = [...new Set(trip.ideas.filter((i) => isFood(i) && i.district?.trim()).map((i) => i.district.trim()))].sort();
      districtInput.setAttribute('list', 'district-options');
      const districtOptions = h('datalist', { id: 'district-options' }, districtNames.map((d) => h('option', { value: d })));
      const city = choiceChips({ label: 'City', value: idea?.city ?? null, allowNone: true, options: trip.cities.map((c) => ({ value: c.id, label: c.name })) });
      const type = choiceChips({
        label: 'Type',
        value: cuisineOf(idea)?.id ?? null,
        allowNone: true,
        options: CUISINES.map((c) => ({ value: c.id, label: [cuisineEmoji(c), c.label] })),
      });
      const summary = h('textarea', { class: 'input short', maxLength: 300, placeholder: 'Dipping ramen (tsukemen) by the south exit. Get the special.' });
      summary.value = idea?.summary || '';

      // Photo: pick one from the phone (it's shrunk and saved with the plan), or paste an image link.
      let saved = idea?.photo ?? null;
      let picked = null;
      const preview = h('div', { class: 'food-photo sheet-photo' });
      const showPreview = () => {
        clear(preview).append(icon('bowl', 28));
        const src = picked ? Promise.resolve(URL.createObjectURL(picked)) : ctx.photoSrc(photoLink.value.trim() || saved);
        src.then((s) => s && preview.append(h('img', { src: s, alt: '', referrerPolicy: 'no-referrer', on: { error: (e) => e.target.remove() } })));
      };
      const photoLink = input(photoKind(saved) === 'link' ? saved : '', { type: 'url', inputMode: 'url', placeholder: 'or paste an image link: https://…', 'aria-label': 'Image link' });
      photoLink.addEventListener('change', () => {
        picked = null;
        showPreview();
      });
      const file = h('input', {
        type: 'file',
        accept: 'image/*',
        hidden: true,
        on: {
          change: async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              picked = await shrinkPhoto(f);
              photoLink.value = '';
              error.textContent = '';
              showPreview();
            } catch (err) {
              error.textContent = `${err.message}. Try another one.`;
            }
          },
        },
      });
      const photoField = h('div', { class: 'field' },
        h('span', { class: 'field-label' }, 'Photo'),
        h('div', { class: 'photo-pick' },
          preview,
          h('div', { class: 'photo-buttons' },
            h('button', { type: 'button', class: 'btn', on: { click: () => file.click() } }, 'Choose a photo'),
            h('button', {
              type: 'button',
              class: 'btn ghost',
              on: {
                click: () => {
                  picked = null;
                  saved = null;
                  photoLink.value = '';
                  showPreview();
                },
              },
            }, 'Remove'))),
        file,
        photoLink);
      showPreview();

      const google = input(ratingText(idea?.google, 1), { inputMode: 'decimal', maxLength: 4, placeholder: '4.4', 'aria-label': 'Google rating' });
      const tabelog = input(ratingText(idea?.tabelog, 2), { inputMode: 'decimal', maxLength: 4, placeholder: '3.65', 'aria-label': 'Tabelog rating' });

      const booking = choiceChips({ label: 'Status', value: idea?.booking ?? '', options: BOOKING_INFO });
      const opens = input(idea?.bookOpens, { maxLength: 160 });
      const opensLabel = h('span', { class: 'field-label' });
      const opensHint = h('span', { class: 'field-hint' });
      const opensField = h('label', { class: 'field' }, opensLabel, opens, opensHint);
      const bookOn = input(idea?.bookOn, { type: 'date' });
      const whenField = field('Day to book', bookOn, 'When bookings open, or your own deadline. The tab flags it once the day comes.');
      const plan = h('textarea', { class: 'input', maxLength: 600, placeholder: 'Opens Tue 1 Dec, 4:00pm Sydney on omakase.in. Lunch or dinner, main counter' });
      plan.value = idea?.bookPlan || '';
      const planField = field('How to book', plan, 'When seats open, where, which seating you want');

      // Dates: one row each, first choice first. For a booked place, start the note with "Booked".
      const targetRows = h('div', { class: 'target-rows' });
      const targetRow = (t = {}) => {
        const date = input(t.date, { type: 'date', 'aria-label': 'Date' });
        const meal = h('select', { class: 'input', 'aria-label': 'Meal' },
          h('option', { value: '' }, 'Any meal'),
          MEALS.map((m) => h('option', { value: m, selected: t.meal === m }, MEAL_LABELS[m])));
        const time = input(t.time, { maxLength: 40, placeholder: 'Time (optional)', 'aria-label': 'Time' });
        const tnote = input(t.note, { maxLength: 120, placeholder: 'Note (optional)', 'aria-label': 'Note' });
        const row = h('div', { class: 'target-row' }, date, meal, time, tnote,
          h('button', { type: 'button', class: 'icon-btn small', 'aria-label': 'Remove this date', on: { click: () => row.remove() } }, icon('close', 18)));
        row.read = () => (date.value ? { date: date.value, meal: meal.value || null, time: time.value.trim(), note: tnote.value.trim() } : null);
        targetRows.append(row);
      };
      targetsOf(idea).forEach(targetRow);
      const targetsHint = h('span', { class: 'field-hint' });
      const targetsField = h('div', { class: 'field' },
        h('span', { class: 'field-label' }, 'Dates'),
        targetRows,
        h('button', { type: 'button', class: 'book-add', on: { click: () => targetRow() } }, icon('plus', 16), 'Add a date'),
        targetsHint);

      // Only show what matters for the status picked.
      const syncStatus = () => {
        const b = booking.value;
        whenField.hidden = planField.hidden = b !== 'to-book';
        opensField.hidden = b !== 'to-book' && b !== 'walk-in';
        targetsField.hidden = b === '';
        opensLabel.textContent = b === 'walk-in' ? 'Queue or ticket' : 'Bookings open';
        opens.placeholder = b === 'walk-in' ? 'Ticket machine from 8:00, about 45 min wait' : 'Sat 16 Jan, 9:00 JST (11:00 Sydney) on TableCheck';
        opensHint.textContent = b === 'walk-in' ? 'How the line works: tickets, wait times, best time to go' : 'One line: when and where seats open';
        targetsHint.textContent = b === 'booked' ? 'The booked date, with "Booked" at the start of its note, e.g. "Booked — 18:00, counter"' : 'First choice first, then fallbacks. Rows without a date are dropped.';
      };
      booking.addEventListener('click', syncStatus);
      syncStatus();

      const hours = input(idea?.hours, { maxLength: 160, placeholder: '11:30–14:00, 17:30–21:00; closed Wed' });
      const meals = toggleChips({ label: 'Good for', values: mealsOf(idea), options: MEALS.map((m) => ({ value: m, label: MEAL_LABELS[m] })) });
      const maps = input(idea?.maps, { type: 'url', inputMode: 'url', placeholder: 'https://maps.app.goo.gl/…' });
      const link = input(idea?.url, { type: 'url', inputMode: 'url', placeholder: 'https://tabelog.com/…' });
      const note = h('textarea', { class: 'input', maxLength: 600, placeholder: 'What to order, anything else to remember' });
      note.value = idea?.note || '';
      const pkg = packageChips(trip, idea);

      const error = h('p', { class: 'lock-error', role: 'alert' });
      const save = async () => {
        error.textContent = '';
        for (const [el, what] of [[maps, 'Maps links'], [link, 'Links'], [photoLink, 'Image links']]) {
          if (el.value.trim() && !safeUrl(el.value)) return (error.textContent = `${what} need to start with https://`);
        }
        const g = readRating(google);
        const t = readRating(tabelog);
        if (g.error || t.error) return (error.textContent = RATING_ERROR);
        const url = safeUrl(link.value);
        if (!title.value.trim() && !url) return (error.textContent = 'Add a name first.');
        const b = booking.value || null;
        const photo = safeUrl(photoLink.value) || (photoKind(saved) === 'file' ? saved : null);
        const fields = {
          title: title.value.trim() || hostLabel(url),
          area: area.value.trim(),
          district: districtInput.value.trim() || null,
          city: city.value,
          cuisine: type.value,
          summary: summary.value.trim(),
          photo,
          google: g.value,
          tabelog: t.value,
          booking: b,
          bookOn: b === 'to-book' ? bookOn.value || null : null,
          bookOpens: opensField.hidden ? (idea?.bookOpens ?? '') : opens.value.trim(),
          bookPlan: plan.value.trim(),
          targets: [...targetRows.children].map((r) => r.read()).filter(Boolean),
          hours: hours.value.trim(),
          meals: meals.value,
          maps: safeUrl(maps.value),
          url,
          note: note.value.trim(),
          ...(pkg && { package: pkg.value }),
        };
        if (done) return;
        done = true;
        close();
        if (idea) await ctx.commit({ type: 'editIdea', id: idea.id, fields });
        else {
          filter = 'all';
          status = 'all';
          cuisine = 'all';
          district = 'all';
          await ctx.commit({ type: 'addIdea', idea: { id: foodId, kind: 'food', ...fields } });
        }
        if (picked) {
          ctx.notify('Adding the photo…');
          try {
            const path = await ctx.uploadPhoto(foodId, picked, fields.title);
            await ctx.commit({ type: 'editIdea', id: foodId, fields: { photo: path } });
          } catch (err) {
            ctx.notify(`Couldn't add the photo: ${err.message}`, 'warn');
          }
        }
      };
      const heading = (text) => h('h3', { class: 'sheet-sub' }, text);
      add(body,
        field('Name', title),
        h('div', { class: 'field-pair' },
          field('Area', area, 'Neighbourhood: Ginza, Shinjuku, Gion'),
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'City'), city)),
        field('Area filter', districtInput, 'The neighbourhood to file it under: Shinjuku covers Nishi-Shinjuku. Blank uses the area'),
        districtOptions,
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Type'), h('div', { class: 'cuisine-pick' }, type)),
        field('Description', summary, 'A line or two: what it is, what to order'),
        photoField,
        h('div', { class: 'field-pair ratings-pair' },
          field('Google', google, 'Out of 5'),
          field('Tabelog', tabelog, 'Out of 5. 3.5+ is very good')),
        heading('Booking'),
        h('div', { class: 'field' }, booking),
        opensField,
        whenField,
        targetsField,
        planField,
        heading('More'),
        field('Opening hours', hours, 'With closed days'),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Good for'), meals),
        field('Google Maps link', maps, 'In Google Maps: Share, then Copy link. Leave empty to search by name.'),
        field('Other link', link, 'Tabelog, Instagram, the restaurant site'),
        pkg && packageField(pkg),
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

/* ---------- one place ---------- */

// The number on the photo. In the ranking, tap it and type a new number: the place moves there
// and the ones from that number down shift one down.
const rankBadge = (ctx, idea, n, opts) => {
  if (!(n > 0)) return null;
  if (!opts.rankable || ctx.readOnly) return h('span', { class: 'fcard-rank', 'aria-label': `Number ${n}` }, String(n));
  const badge = h('button', {
    type: 'button',
    class: 'fcard-rank',
    'aria-label': `Number ${n}. Tap to type a new number`,
    on: {
      click: () => {
        let done = false;
        const input = h('input', {
          class: 'fcard-rank-input',
          type: 'number',
          inputMode: 'numeric',
          min: 1,
          max: opts.ids.length,
          value: n,
          'aria-label': `New number for ${idea.title} (1 to ${opts.ids.length})`,
        });
        const finish = (save) => {
          if (done) return;
          done = true;
          const to = Math.round(Number(input.value));
          if (save && to >= 1 && to !== n) {
            ctx.commit({ type: 'setFoodRank', ids: moveToRank(opts.ids, idea.id, to), moved: idea.id, city: opts.city });
          } else input.replaceWith(badge);
        };
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') finish(true);
          if (e.key === 'Escape') finish(false);
        });
        input.addEventListener('blur', () => finish(true));
        badge.replaceWith(input);
        input.focus();
        input.select();
      },
    },
  }, String(n));
  return badge;
};

const photoTile = (ctx, idea, n, opts) => {
  const c = cuisineOf(idea);
  const tile = h('div', { class: 'food-photo' }, c ? h('span', { class: 'food-photo-emoji', 'aria-hidden': 'true' }, c.emoji) : icon('bowl', 24), rankBadge(ctx, idea, n, opts));
  if (idea.photo) {
    ctx.photoSrc(idea.photo).then((src) => {
      if (!src) return;
      tile.prepend(h('img', { src, alt: '', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer', on: { error: (e) => e.target.remove() } }));
    });
  }
  return tile;
};

// Always shown on the card: both ratings ('–' when not added yet) and a Google Maps link.
const ratings = (ctx, idea) => {
  const g = ratingOf(idea.google);
  const t = ratingOf(idea.tabelog);
  return h('p', { class: 'food-ratings' },
    h('span', { class: `rating${g !== null && g >= 4.3 ? ' high' : ''}${g === null ? ' none' : ''}`, title: 'Google rating' }, h('b', {}, `★ ${g === null ? '–' : g.toFixed(1)}`), ' Google'),
    h('span', { class: `rating${t !== null && t >= 3.5 ? ' high' : ''}${t === null ? ' none' : ''}`, title: 'Tabelog rating' }, h('b', {}, t === null ? '–' : t.toFixed(2)), ' Tabelog'),
    mapLink(ctx.trip, idea, true));
};

const statusControl = (ctx, idea) => {
  const value = idea.booking ?? '';
  const label = BOOKING_INFO.find((b) => b.value === value)?.label || 'Not sure';
  if (ctx.readOnly) return h('span', { class: `food-status is-${value || 'unsure'}` }, label);
  return h('select', {
    class: `food-status is-${value || 'unsure'}`,
    'aria-label': `Status of ${idea.title || 'this place'}`,
    on: { change: (e) => ctx.commit({ type: 'editIdea', id: idea.id, fields: { booking: e.target.value || null } }) },
  }, BOOKING_INFO.map((b) => h('option', { value: b.value, selected: b.value === value }, b.label)));
};

const dateText = (t) => [formatDay(t.date), t.meal && MEAL_LABELS[t.meal], t.time].filter(Boolean).join(' · ');

// The one line under the status: when to book, how the queue works, or when it's booked for.
const statusNote = (idea, today) => {
  const b = idea.booking ?? null;
  const opens = idea.bookOpens?.trim();
  if (b === 'booked') {
    const d = bookedDates(idea)[0];
    return h('span', { class: 'fcard-when' }, d ? dateText(d) : 'Date not added yet');
  }
  if (b === 'walk-in') return opens ? h('span', { class: 'fcard-when' }, icon('clock', 14), opens) : null;
  if (b === 'to-book') {
    return [whenBadge(idea, today), opens && h('span', { class: 'fcard-when' }, opens)];
  }
  return null;
};

const more = (ctx, idea, today, { rankable, ids, city }) => {
  const { trip } = ctx;
  const booked = idea.booking === 'booked';
  const dates = booked ? bookedDates(idea) : targetsOf(idea);
  const planned = plannedFor(trip, idea);
  const pkg = packageOf(trip, idea);
  const at = ids.indexOf(idea.id);
  return h('div', { class: 'fcard-more' },
    idea.summary?.trim() && h('p', { class: 'fcard-summary' }, idea.summary.trim()),
    (idea.hours?.trim() || mealsText(idea)) && h('p', { class: 'fcard-hours' },
      icon('clock', 15),
      h('span', {}, [idea.hours?.trim(), mealsText(idea) && `Good for ${mealsText(idea).toLowerCase()}`].filter(Boolean).join('. '))),
    dates.length > 0 && h('div', { class: 'book-targets' },
      h('span', { class: 'book-label' }, booked ? 'Booked' : 'Target dates'),
      h('ol', {}, dates.map((t, k) => h('li', { class: k && !booked ? 'fallback' : 'first' },
        !booked && h('span', { class: 'target-tag' }, k ? 'Fallback' : 'Target'),
        h('strong', {}, formatDay(t.date)),
        t.meal && h('span', {}, MEAL_LABELS[t.meal]),
        t.time && h('span', {}, t.time),
        t.note && h('em', {}, t.note.replace(/^booked\s*[—–-]?\s*/i, '')))))),
    booked && detailsList(ctx, idea.details),
    !booked && idea.bookPlan?.trim() && h('div', { class: 'fcard-block' }, h('span', { class: 'book-label' }, 'How to book'), h('p', { class: 'book-plan' }, idea.bookPlan.trim())),
    idea.note?.trim() && h('p', { class: 'fcard-note' }, idea.note.trim()),
    pkg && h('p', { class: 'food-pkg' }, `${pkg.name} package`),
    planned.length > 0 && h('p', { class: 'idea-pinned' }, `Planned for ${planned.join(' and ')}`),
    idea.url && h('div', { class: 'food-links' }, linkChip(idea.url)),
    h('div', { class: 'fcard-actions' },
      heartButton(ctx, idea),
      !ctx.readOnly && h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Plan it for a day', on: { click: () => pinSheet(ctx, idea) } }, icon('calendarPin', 20)),
      !ctx.readOnly && h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Edit ${idea.title}`, on: { click: () => foodSheet(ctx, idea) } }, icon('edit', 20)),
      !ctx.readOnly && h('button', {
        type: 'button',
        class: 'icon-btn',
        'aria-label': `Delete ${idea.title}`,
        on: {
          click: async () => {
            const ok = await confirmSheet({ title: 'Delete this place?', text: `"${idea.title}" will be removed for both of you.`, confirmLabel: 'Delete', danger: true });
            if (ok) await ctx.commit({ type: 'deleteIdea', id: idea.id });
          },
        },
      }, icon('trash', 20)),
      !ctx.readOnly && h('button', {
        type: 'button',
        class: 'book-add',
        'aria-label': `${isHidden(idea) ? 'Unhide' : 'Hide'} ${idea.title || 'this place'}`,
        on: {
          click: () => {
            open.delete(idea.id);
            ctx.commit({ type: 'setFoodHidden', id: idea.id, hidden: !isHidden(idea) });
          },
        },
      }, icon(isHidden(idea) ? 'eye' : 'eyeOff', 16), isHidden(idea) ? 'Unhide' : 'Hide'),
      rankable && !ctx.readOnly && at > 0 && h('button', {
        type: 'button',
        class: 'book-add',
        on: { click: () => ctx.commit({ type: 'setFoodRank', ids: reorder(ids, idea.id, 'top'), moved: idea.id, city }) },
      }, icon('up', 16), 'Move to #1')));
};

// opts: n (its number in the ranking, 0 for none), sortable (drag it), rankable (type its number, Move to #1),
// ids (the whole ranking), shown (ids on screen).
const foodCard = (ctx, idea, today, opts) => {
  const { trip } = ctx;
  const isOpen = open.has(idea.id);
  const where = [idea.area?.trim(), cityOf(trip, idea.city)?.name].filter(Boolean).join(', ');
  const type = cuisineOf(idea);
  const grip = opts.sortable && !ctx.readOnly && h('button', {
    type: 'button',
    class: 'fcard-grip',
    dataset: { grip: idea.id },
    'aria-label': `Move ${idea.title}: drag, or use the up and down arrow keys`,
    on: {
      pointerdown: (e) => startDrag(e, card, opts.onDrop),
      keydown: (e) => {
        const dir = { ArrowUp: 'up', ArrowDown: 'down' }[e.key];
        if (!dir) return;
        e.preventDefault();
        const next = reorder(opts.shown, idea.id, dir);
        if (next.join() === opts.shown.join()) return;
        refocus = idea.id;
        clearTimeout(refocusTimer);
        refocusTimer = setTimeout(() => { refocus = null; }, 4000);
        opts.onDrop(next, idea.id);
      },
    },
  }, h('span', { class: 'grip-dots', 'aria-hidden': 'true' }));
  const toggle = () => {
    if (open.has(idea.id)) open.delete(idea.id);
    else open.add(idea.id);
    card.replaceWith(foodCard(ctx, idea, today, opts));
  };
  const card = h('li', {
    class: `fcard is-${idea.booking || 'unsure'}${isOpen ? ' open' : ''}`,
    dataset: { id: idea.id },
    on: {
      click: (e) => {
        if (e.target.closest('a, select, input, button:not(.fcard-toggle), .fcard-more')) return;
        if (!e.target.closest('.fcard-toggle')) toggle();
      },
    },
  },
  h('div', { class: 'fcard-row' },
    grip,
    photoTile(ctx, idea, opts.n, opts),
    h('div', { class: 'fcard-main' },
      h('h3', { class: 'fcard-title' },
        h('button', { type: 'button', class: 'fcard-toggle', 'aria-expanded': String(isOpen), on: { click: toggle } }, idea.title || 'Untitled')),
      (where || type) && h('p', { class: 'fcard-where' },
        type && h('span', { class: 'fcard-type' }, cuisineEmoji(type), type.label),
        where && h('span', { class: 'fcard-place' }, icon('pin', 13), where)),
      ratings(ctx, idea),
      !isOpen && idea.summary?.trim() && h('p', { class: 'fcard-desc' }, idea.summary.trim()),
      h('div', { class: 'fcard-status' }, statusControl(ctx, idea), statusNote(idea, today)))),
  isOpen && more(ctx, idea, today, opts));
  return card;
};

/* ---------- drag to reorder ---------- */

const idsIn = (list) => [...list.children].map((c) => c.dataset.id);
// The page scrolls inside an element (body), not always the window: find the one that scrolls.
const scrollerOf = (el) => {
  for (let n = el.parentElement; n; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n;
  }
  return document.scrollingElement || document.documentElement;
};

// Press the grip and drag: the card follows the finger, the others make room, and the page scrolls near the edges.
function startDrag(e, card, onDrop) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const list = card.parentElement;
  const grip = e.currentTarget;
  if (!list) return;
  e.preventDefault();
  grip.setPointerCapture?.(e.pointerId);
  const before = idsIn(list);
  const grab = e.clientY - card.getBoundingClientRect().top;
  let y = e.clientY;
  let frame = 0;
  const scroller = scrollerOf(list);
  card.classList.add('dragging');
  list.classList.add('sorting');
  const follow = () => {
    card.style.transform = '';
    card.style.transform = `translateY(${y - grab - card.getBoundingClientRect().top}px)`;
  };
  const place = () => {
    const others = [...list.children].filter((c) => c !== card);
    const next = others.find((c) => {
      const r = c.getBoundingClientRect();
      return y < r.top + r.height / 2;
    }) || null;
    if (card.nextElementSibling !== next) list.insertBefore(card, next);
    follow();
  };
  const tick = () => {
    const top = 90;
    const bottom = window.innerHeight - 120;
    const dy = y < top ? -Math.ceil((top - y) / 5) : y > bottom ? Math.ceil((y - bottom) / 5) : 0;
    if (dy) {
      scroller.scrollBy(0, dy);
      place();
    }
    frame = requestAnimationFrame(tick);
  };
  const move = (ev) => {
    y = ev.clientY;
    place();
  };
  const end = (ev) => {
    cancelAnimationFrame(frame);
    grip.removeEventListener('pointermove', move);
    grip.removeEventListener('pointerup', end);
    grip.removeEventListener('pointercancel', end);
    card.style.transform = '';
    card.classList.remove('dragging');
    list.classList.remove('sorting');
    if (ev.type === 'pointercancel') {
      for (const id of before) list.append([...list.children].find((c) => c.dataset.id === id));
      return;
    }
    const after = idsIn(list);
    if (after.join() !== before.join()) onDrop(after, card.dataset.id);
  };
  grip.addEventListener('pointermove', move);
  grip.addEventListener('pointerup', end);
  grip.addEventListener('pointercancel', end);
  frame = requestAnimationFrame(tick);
}

/* ---------- sections ---------- */

const soonSection = (ctx, pool, today) => {
  const list = bookSoon(pool, today).filter(inCuisine);
  if (!list.length) return null;
  return h('section', { class: 'food-soon', 'aria-label': 'Book soon' },
    h('h3', { class: 'food-soon-title' }, icon('clock', 16), 'Book soon'),
    h('ul', {}, list.map((i) => h('li', {},
      h('strong', {}, i.title || 'Untitled'),
      whenBadge(i, today),
      i.bookOpens?.trim() && h('span', { class: 'fcard-when' }, i.bookOpens.trim())))));
};

const bookedSection = (ctx, pool, today) => {
  const list = bookedFood(pool).filter(inCuisine);
  if (!list.length) return null;
  return h('section', { class: 'food-section', 'aria-label': 'Booked' },
    h('div', { class: 'section-head' },
      h('h3', { class: 'section-title small' }, `Booked · ${list.length}`),
      h('p', { class: 'section-sub' }, 'By date. Tap one for the booking details')),
    h('ul', { class: 'fcard-list' }, list.map((i) => foodCard(ctx, i, today, { n: 0, sortable: false, rankable: false, ids: [], shown: [] }))));
};

// Places you've gone off, folded away at the bottom. Open one to bring it back.
const hiddenSection = (ctx, hidden, today) => {
  if (!hidden.length) return null;
  return h('details', { class: 'food-tips food-hidden' },
    h('summary', {}, icon('eyeOff', 16), `Hidden · ${hidden.length}`),
    h('p', { class: 'section-sub' }, ctx.readOnly ? 'Places you hid from the list' : 'Places you hid from the list. Tap one, then Unhide to bring it back'),
    h('ul', { class: 'fcard-list' }, hidden.map((i) => foodCard(ctx, i, today, { n: 0, sortable: false, rankable: false, ids: [], shown: [] }))));
};

// Each city has its own ranking, numbered from 1, with a switch between them. Places in no known city
// (a day trip to Osaka, say) share an 'Other' ranking.
const OTHER = 'other';
const rankGroups = (trip, pool) => {
  const known = new Set(trip.cities.map((c) => c.id));
  const ranking = foodRanking(pool);
  return [...trip.cities.map((c) => ({ key: c.id, name: c.name })), { key: OTHER, name: 'Other' }]
    .map((g) => ({ ...g, list: ranking.filter((i) => (known.has(i.city) ? i.city : OTHER) === g.key) }))
    .filter((g) => g.list.length);
};

const rankingSection = (ctx, pool, today) => {
  const groups = rankGroups(ctx.trip, pool);
  const group = groups.find((g) => g.key === rankCity) || groups[0] || { key: OTHER, name: 'Other', list: [] };
  const ranking = group.list;
  const city = group.key === OTHER ? null : group.key;
  const ids = ranking.map((i) => i.id);
  // Neighbourhoods in this city's ranking. One you picked that has nothing left here falls back to all.
  const districts = districtGroups(ranking);
  if (district !== 'all' && !districts.some((d) => d.key === district)) district = 'all';
  const inDistrict = (i) => district === 'all' || districtKey(i) === district;
  const inStatus = (i) => inCuisine(i) && inDistrict(i) && (status === 'all' || (i.booking ?? '') === status);
  const ours = sortBy === 'ours';
  const shownList = sortByRating(ranking.filter(inStatus), sortBy);
  const shown = shownList.map((i) => i.id);
  const byName = FOOD_SORTS.find((x) => x.value === sortBy)?.label;
  const onDrop = (newShown, moved) => ctx.commit({ type: 'setFoodRank', ids: mergeOrder(ids, newShown), moved, city });
  const count = (v) => ranking.filter((i) => inCuisine(i) && inDistrict(i) && (v === 'all' || (i.booking ?? '') === v)).length;
  const cities = groups.length > 1 && h('div', { class: 'food-cities', role: 'group', 'aria-label': 'Which city' },
    groups.map((g) => h('button', {
      type: 'button',
      class: 'food-city',
      'aria-pressed': String(g.key === group.key),
      on: {
        click: () => {
          if (g.key === group.key) return;
          rankCity = g.key;
          district = 'all';
          ctx.go('food');
        },
      },
    }, g.name, h('span', { class: 'food-city-n' }, String(g.list.length)))));
  const chips = h('div', { class: 'chips food-filters', role: 'group', 'aria-label': 'Show' },
    STATUS_FILTERS.filter((f) => f.value === 'all' || count(f.value) > 0).map((f) => h('button', {
      type: 'button',
      class: 'chip',
      'aria-pressed': String(status === f.value),
      on: {
        click: () => {
          status = f.value;
          ctx.go('food');
        },
      },
    }, `${f.label} ${count(f.value)}`)));
  // All Tokyo | Shinjuku 7 | Ginza 20 …: narrows the ranking to one neighbourhood. Tap again for the whole city.
  const areaChip = (value, label, n) => h('button', {
    type: 'button',
    class: 'chip cuisine-chip',
    'aria-pressed': String(district === value),
    on: {
      click: () => {
        district = district === value && value !== 'all' ? 'all' : value;
        ctx.go('food');
      },
    },
  }, label, h('span', { class: 'cuisine-n' }, String(n)));
  const areas = districts.length > 1 && h('div', { class: 'cuisine-filters food-areas', role: 'group', 'aria-label': `Area in ${group.name}` },
    areaChip('all', group.key === OTHER ? 'Everywhere' : `All ${group.name}`, ranking.length),
    districts.map((d) => areaChip(d.key, d.label, d.n)));
  const areaName = districts.find((d) => d.key === district)?.label;
  const sorts = h('div', { class: 'food-sort', role: 'group', 'aria-label': 'Sort by' },
    h('span', { class: 'food-sort-label' }, 'Sort'),
    FOOD_SORTS.map((x) => h('button', {
      type: 'button',
      class: 'food-city food-sort-btn',
      'aria-pressed': String(sortBy === x.value),
      on: {
        click: () => {
          if (sortBy === x.value) return;
          sortBy = x.value;
          ctx.go('food');
        },
      },
    }, x.label)));
  const how = sortBy === 'hybrid' ? 'Tabelog and Google positions averaged, best first. A missing rating counts as last'
    : `Highest ${byName} rating first, unrated last`;
  const sub = !ours ? ctx.readOnly ? `${how}. The numbers are your ranking.`
    : `${how}. The numbers are your ranking: tap one to change it.`
    : ctx.readOnly ? 'Favourites first' : 'Favourites first. Drag the dots, or tap a number and type where it should go';
  return h('section', { class: 'food-section', 'aria-label': 'Our ranking' },
    h('div', { class: 'section-head' },
      h('h3', { class: 'section-title small' }, groups.length > 1 || group.key === OTHER ? 'Our ranking' : `Our ${group.name} ranking`),
      h('p', { class: 'section-sub' }, sub)),
    cities,
    areas,
    ranking.length > 1 && sorts,
    ranking.some((i) => inCuisine(i) && inDistrict(i)) && chips,
    shownList.length
      ? h('ol', { class: 'fcard-list' }, shownList.map((i) => foodCard(ctx, i, today, { n: ids.indexOf(i.id) + 1, sortable: ours, rankable: true, ids, shown, onDrop, city })))
      : h('div', { class: 'empty' }, h('strong', {}, !ranking.length ? 'Nothing left to rank'
        : ranking.some((i) => inCuisine(i) && inDistrict(i)) ? 'Nothing here with that status'
          : `No ${cuisineLabel().toLowerCase()} left to rank in ${district === 'all' ? group.name : areaName}`), 'Add a place, or pick another filter.'));
};

const cuisineLabel = () => (cuisine === 'none' ? 'Places with no type' : CUISINES.find((c) => c.id === cuisine)?.label || 'Places');

// One chip per food type that has places in this city, with how many. Tap again to show everything.
const cuisineFilter = (ctx, pool) => {
  const n = (id) => pool.filter((i) => (id === 'none' ? !cuisineOf(i) : i.cuisine === id)).length;
  const types = CUISINES.filter((c) => n(c.id) > 0);
  if (!types.length) return null;
  const chip = (value, label, count, emoji) => h('button', {
    type: 'button',
    class: 'chip cuisine-chip',
    'aria-pressed': String(cuisine === value),
    on: {
      click: () => {
        cuisine = cuisine === value && value !== 'all' ? 'all' : value;
        ctx.go('food');
      },
    },
  }, emoji, label, h('span', { class: 'cuisine-n' }, String(count)));
  return h('div', { class: 'cuisine-filters', role: 'group', 'aria-label': 'Food type' },
    chip('all', 'All', pool.length, null),
    types.map((c) => chip(c.id, c.label, n(c.id), cuisineEmoji(c))),
    n('none') > 0 && chip('none', 'No type', n('none'), null));
};

export const render = ({ main: root, rail }, ctx) => {
  const { trip } = ctx;
  const food = trip.ideas.filter(isFood);
  const all = food.filter((i) => !isHidden(i));
  if (filter !== 'all' && !trip.cities.some((c) => c.id === filter)) filter = 'all';
  const draw = () => {
    clear(root);
    clear(rail);
    const today = todayIso();
    const pool = all.filter((i) => filter === 'all' || i.city === filter);
    const hidden = food.filter((i) => isHidden(i) && (filter === 'all' || i.city === filter));
    // A type with nothing in this city (after switching city, say) falls back to everything.
    if (cuisine !== 'all' && !pool.some(inCuisine)) cuisine = 'all';
    add(rail, cityRail(trip, all, filter, (value) => {
      filter = value;
      draw();
      [...rail.querySelectorAll('.rail-filter')].find((b) => b.dataset.filter === value)?.focus();
    }));
    add(root,
      h('div', { class: 'section-head food-head' },
        h('div', {},
          h('h2', { class: 'section-title' }, 'Food'),
          h('p', { class: 'section-sub' }, [foodSummary(pool), hidden.length && `${hidden.length} hidden`].filter(Boolean).join(' · '))),
        !ctx.readOnly && h('button', { type: 'button', class: 'btn primary food-add', on: { click: () => foodSheet(ctx) } }, icon('plus', 18), 'Add')),
      notesFor(trip, 'food').length > 0 && h('details', { class: 'food-tips' },
        h('summary', {}, icon('sparkle', 16), `Booking tips · ${notesFor(trip, 'food').length}`),
        h('div', { class: 'notes food-notes' }, notesFor(trip, 'food').map(noteCard))),
      cuisineFilter(ctx, pool),
      soonSection(ctx, pool, today),
      pool.length
        ? [bookedSection(ctx, pool, today), rankingSection(ctx, pool, today)]
        : h('div', { class: 'empty' },
          h('strong', {}, filter === 'all' ? 'No places to eat yet' : `Nothing to eat in ${cityOf(trip, filter)?.name || ''} yet`),
          'Add a ramen shop, a sushi counter or a cafe, with a photo, its ratings and whether it needs booking.'),
      hiddenSection(ctx, hidden, today),
    );
    // The tab draws twice after a move (at once, then once saved): keep the grip focused both times.
    if (refocus) root.querySelector(`[data-grip="${CSS.escape(refocus)}"]`)?.focus({ preventScroll: true });
  };
  draw();
};
