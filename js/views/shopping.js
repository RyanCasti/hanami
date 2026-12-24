import { h, add } from '../dom.js';
import { icon } from '../icons.js';
import { openSheet, field, confirmSheet } from '../sheet.js';
import { formatDay, dayNumber, todayIso } from '../dates.js';
import { personName } from '../model.js';
import { newId, safeUrl } from '../safe.js';
import { petalBurst } from '../fx.js';
import { packageOf } from '../packages.js';
import { ideaById, shopName, shopArea, shopStops, shopHeadline, shopVisit, otherShops } from '../shoplist.js';
import { linkChip } from './days.js';
import { mapLink } from './meals.js';

let focus = null; // the one stop being shown (its key), or null for the whole route
let lineScroll = 0; // how far along the route strip has been swiped, kept across redraws
const openItems = new Set();
const openStops = new Map(); // finished stops fold away; this remembers any opened or closed by hand
const openAlso = new Map();

/* ---------- add and edit ---------- */

// Every shop, filed by neighbourhood, plus any other place this item already points at.
const shopGroups = (trip, item) => {
  const linked = new Set([item?.ideaId, ...(item?.alsoAt || [])]);
  const groups = new Map();
  for (const idea of trip.ideas.filter((i) => i.kind === 'shop' || linked.has(i.id))) {
    const label = shopArea(trip, idea);
    groups.set(label, [...(groups.get(label) || []), idea]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b))
    .map(([label, ideas]) => ({ label, ideas: ideas.sort((a, b) => shopName(a).localeCompare(shopName(b))) }));
};
const shopSelect = (groups, first, props) => h('select', { class: 'input', ...props },
  h('option', { value: '' }, first),
  groups.map((g) => h('optgroup', { label: g.label }, g.ideas.map((i) => h('option', { value: i.id }, shopName(i))))));

// Any number of second-choice shops: pick one to add it, tap it to take it off.
const alsoPicker = (trip, groups, item) => {
  const chosen = otherShops(trip, item || {}).map((i) => i.id);
  const chips = h('div', { class: 'chips' });
  const draw = () => {
    chips.replaceChildren(...chosen.map((id) => h('button', {
      type: 'button',
      class: 'chip shop-also-chip',
      'aria-label': `Remove ${shopName(ideaById(trip, id))}`,
      on: { click: () => { chosen.splice(chosen.indexOf(id), 1); draw(); } },
    }, shopName(ideaById(trip, id)), icon('close', 14))));
    chips.hidden = !chosen.length;
  };
  const select = shopSelect(groups, 'Add another shop…', {
    'aria-label': 'Also sold at',
    on: {
      change: (e) => {
        const id = e.currentTarget.value;
        if (id && !chosen.includes(id)) chosen.push(id);
        e.currentTarget.value = '';
        draw();
      },
    },
  });
  draw();
  return { el: h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Also sold at (optional)'), chips, select), values: () => chosen };
};

const itemSheet = (ctx, item = null) => {
  openSheet({
    title: item ? 'Edit item' : 'Add to the shopping list',
    build: (body, close) => {
      const id = item?.id || newId('shop');
      let done = false;
      const text = h('input', { class: 'input', maxLength: 160, placeholder: 'Onitsuka Tiger MEXICO 66', autocomplete: 'off', autofocus: !item, value: item?.text || '' });
      const price = h('input', { class: 'input', maxLength: 60, placeholder: '¥4,990', autocomplete: 'off', value: item?.price || '' });
      const link = h('input', { class: 'input', type: 'url', inputMode: 'url', placeholder: 'https://…', autocomplete: 'off', value: item?.url || '' });
      const note = h('textarea', { class: 'input', rows: 3, maxLength: 1500, placeholder: 'Size, colour, who it’s for…' });
      note.value = item?.note || '';
      const groups = shopGroups(ctx.trip, item);
      const where = shopSelect(groups, 'Anywhere');
      where.value = ideaById(ctx.trip, item?.ideaId)?.id || '';
      const also = alsoPicker(ctx.trip, groups, item);
      const error = h('p', { class: 'lock-error', role: 'alert' });
      const save = async () => {
        if (!text.value.trim()) return (error.textContent = 'Write what to buy first.');
        if (link.value.trim() && !safeUrl(link.value)) return (error.textContent = 'Links need to start with https://');
        if (done) return;
        done = true;
        close();
        const fields = {
          text: text.value.trim(), note: note.value.trim(), price: price.value.trim(), url: safeUrl(link.value),
          ideaId: where.value || null, alsoAt: also.values().filter((x) => x !== where.value),
        };
        if (item) await ctx.commit({ type: 'editShop', id, fields });
        else await ctx.commit({ type: 'addShop', item: { id, ...fields } });
      };
      add(body,
        field('What to buy', text),
        groups.length > 0 && field('Where', where, 'Not listed? Add it in Ideas as a Shop, with its area'),
        groups.length > 0 && also.el,
        field('Price (optional)', price),
        field('Notes (optional)', note),
        field('Link (optional)', link),
        error,
        h('div', { class: 'sheet-actions' }, h('button', { class: 'btn primary', type: 'button', on: { click: save } }, item ? 'Save' : 'Add to list')),
      );
      text.addEventListener('keydown', (e) => e.key === 'Enter' && save());
    },
  });
};

const deleteItem = async (ctx, item) => {
  const ok = await confirmSheet({ title: 'Delete this item?', text: `"${item.text}" will be removed for both of you.`, confirmLabel: 'Delete', danger: true });
  if (ok) await ctx.commit({ type: 'deleteShop', id: item.id });
};

/* ---------- one thing to buy ---------- */

const burstOn = (el, count) => {
  if (!el) return;
  const r = el.getBoundingClientRect();
  petalBurst(r.left + r.width / 2, r.top + r.height / 2, count);
};

const stopId = (stop) => `shop-stop-${stop.key.replace(/[^a-z0-9]+/g, '-') || 'anywhere'}`;

const tick = (ctx, item, stop, finishes) => h('button', {
  type: 'button',
  class: 'check',
  role: 'checkbox',
  'aria-checked': String(item.done),
  'aria-label': item.text,
  disabled: ctx.readOnly,
  on: {
    click: (e) => {
      if (!item.done) burstOn(e.currentTarget);
      ctx.commit({ type: 'setShopDone', id: item.id, done: !item.done });
      // The last thing at a stop: the page has just redrawn with it folded, so its blossom gets the big burst.
      if (finishes) burstOn(document.querySelector(`#${stopId(stop)} .shop-bloom`), 22);
    },
  },
}, h('span', { class: 'check-box' }, icon('check')));

// A button that shows and hides the panel after it, remembering which are open.
const toggler = (props, panel, isOpen, onToggle, ...children) => {
  panel.hidden = !isOpen;
  return h('button', {
    type: 'button',
    ...props,
    'aria-expanded': String(isOpen),
    on: {
      click: (e) => {
        const open = panel.hidden;
        panel.hidden = !open;
        e.currentTarget.setAttribute('aria-expanded', String(open));
        onToggle(open);
      },
    },
  }, ...children, h('span', { class: 'shop-chevron', 'aria-hidden': 'true' }, icon('chevron', 16)));
};

const itemRow = (ctx, item, stop) => {
  const { trip } = ctx;
  const today = todayIso();
  const others = otherShops(trip, item);
  const more = h('div', { class: 'shop-more' },
    item.note && h('p', { class: 'shop-note' }, item.note),
    others.length > 0 && h('div', { class: 'shop-others' },
      h('span', { class: 'shop-label' }, 'Also at'),
      h('ul', {}, others.map((i) => {
        const visit = shopVisit(trip, i, today);
        return h('li', {}, h('span', {}, shopName(i)), h('small', {}, [shopArea(trip, i), visit && formatDay(visit.date)].filter(Boolean).join(', ')));
      }))),
    h('div', { class: 'shop-actions' },
      linkChip(item.url),
      !ctx.readOnly && h('button', { type: 'button', class: 'shop-act', 'aria-label': `Edit ${item.text}`, on: { click: () => itemSheet(ctx, item) } }, icon('edit', 15), 'Edit'),
      !ctx.readOnly && h('button', { type: 'button', class: 'shop-act danger', 'aria-label': `Delete ${item.text}`, on: { click: () => deleteItem(ctx, item) } }, icon('trash', 15), 'Delete')));
  const bought = item.done && item.doneBy && `Bought by ${personName(trip, item.doneBy)}`;
  const toggle = toggler({ class: 'shop-toggle' }, more, openItems.has(item.id), (open) => (open ? openItems.add(item.id) : openItems.delete(item.id)),
    h('span', { class: 'shop-text' }, item.text),
    item.price && !item.done && h('span', { class: 'shop-price' }, item.price),
    (bought || (item.note && !item.price)) && h('span', { class: 'shop-peek' }, bought || item.note));
  return h('li', { class: `shop-item${item.done ? ' done' : ''}` },
    tick(ctx, item, stop, !item.done && stop.left === 1),
    h('div', { class: 'shop-item-body' }, toggle, more));
};

// Something whose first-choice shop is elsewhere, but which can be bought here too.
const alsoRow = (ctx, { item, idea }, stop) => h('li', { class: 'shop-item' },
  tick(ctx, item, stop, false),
  h('div', { class: 'shop-item-body' },
    h('p', { class: 'shop-text' }, item.text),
    h('p', { class: 'shop-peek' }, `At ${shopName(idea)}`)));

/* ---------- one stop ---------- */

const place = (ctx, stop, { idea, visit, items }) => {
  const pkg = packageOf(ctx.trip, idea);
  const meta = idea && [visit && visit.date !== stop.date && formatDay(visit.date), idea.hours?.trim()].filter(Boolean).join(' · ');
  return h('div', { class: 'shop-place' },
    idea && h('div', { class: 'shop-place-head' },
      h('div', {},
        h('h4', { class: 'shop-place-name' }, pkg
          ? h('button', { type: 'button', on: { click: () => ctx.go('ideas', pkg.id) } }, shopName(idea))
          : shopName(idea)),
        meta && h('p', { class: 'shop-hours' }, icon('clock', 13), meta)),
      mapLink(ctx.trip, idea, true)),
    h('ul', { class: 'shop-items' }, items.map((x) => itemRow(ctx, x, stop))));
};

const stopWhen = (trip, stop) => {
  if (!stop.key) return 'Wherever you spot it';
  if (stop.when === 'someday') return 'No day yet';
  if (stop.when === 'past') return `Was ${formatDay(stop.date)}`;
  const n = dayNumber(trip, stop.date);
  return `${formatDay(stop.date)}${n ? ` · Day ${n}` : ''}`;
};

const stopCard = (ctx, stop) => {
  const finished = stop.total > 0 && stop.left === 0;
  const body = h('div', { class: 'shop-stop-body' }, stop.shops.map((s) => place(ctx, stop, s)));
  if (stop.also.length) {
    const list = h('ul', { class: 'shop-items' }, stop.also.map((a) => alsoRow(ctx, a, stop)));
    const open = openAlso.get(stop.key) ?? (stop.when === 'today' || focus === stop.key || !stop.total);
    add(body, h('div', { class: 'shop-also' },
      toggler({ class: 'shop-also-toggle' }, list, open, (now) => openAlso.set(stop.key, now), `${stop.also.length} more you could find here`),
      list));
  }
  const title = [
    h('span', { class: 'shop-when' }, stop.when === 'today' && h('span', { class: 'badge picked' }, 'Today'), stopWhen(ctx.trip, stop)),
    h('span', { class: 'shop-stop-name' }, stop.label),
  ];
  const head = finished
    ? toggler({ class: 'shop-stop-head' }, body, openStops.get(stop.key) ?? focus === stop.key, (open) => openStops.set(stop.key, open),
      h('span', { class: 'shop-stop-title' }, title),
      h('span', { class: 'shop-count' }, h('span', { class: 'shop-bloom' }, icon('ideas', 20)), 'All bought'))
    : h('div', { class: 'shop-stop-head' },
      h('div', { class: 'shop-stop-title' }, title),
      stop.total > 0 && h('span', { class: 'shop-count' }, stop.left < stop.total ? `${stop.total - stop.left} of ${stop.total}` : `${stop.total} to buy`));
  return h('section', { class: `shop-stop ${stop.when}${finished ? ' finished' : ''}`, id: stopId(stop), 'aria-label': stop.label },
    finished ? h('h3', {}, head) : head, body);
};

/* ---------- the route: a little train line of stops ---------- */

const leftText = (stop) => (stop.left ? `${stop.left} to buy` : stop.total ? 'Done' : `${stop.also.length} maybe`);

const station = (stop, choose) => h('button', {
  type: 'button',
  class: `shop-station ${stop.when}${stop.total && !stop.left ? ' finished' : ''}`,
  'aria-pressed': String(focus === stop.key),
  on: { click: () => choose(focus === stop.key ? null : stop.key) },
},
h('span', { class: 'shop-station-day' }, stop.when === 'today' ? 'Today' : stop.date ? formatDay(stop.date).split(' ').slice(0, 2).join(' ') : 'Any day'),
h('span', { class: 'shop-dot', 'aria-hidden': 'true' }, stop.total > 0 && !stop.left && icon('ideas', 18)),
h('span', { class: 'shop-station-name' }, stop.label),
h('span', { class: 'shop-station-left' }, leftText(stop)));

export const render = ({ main: root, rail }, ctx) => {
  const items = ctx.trip.shopping || [];
  const bought = items.filter((x) => x.done).length;
  const stops = shopStops(ctx.trip, todayIso());
  if (!stops.some((s) => s.key === focus)) focus = null;
  const choose = (key) => {
    focus = key;
    ctx.go('shopping');
  };
  const shown = focus === null ? stops : stops.filter((s) => s.key === focus);

  add(rail,
    h('p', { class: 'rail-head' }, `${bought} of ${items.length}`, h('small', {}, 'bought')),
    stops.length > 0 && h('div', { class: 'rail-group' },
      h('span', { class: 'rail-label' }, 'Stops'),
      h('button', { type: 'button', class: 'rail-item', 'aria-pressed': String(focus === null), on: { click: () => choose(null) } },
        h('span', {}, 'All stops'), h('span', { class: 'rail-note' }, String(items.length - bought))),
      ...stops.map((s) => h('button', { type: 'button', class: 'rail-item', 'aria-pressed': String(focus === s.key), on: { click: () => choose(s.key) } },
        h('span', {}, s.label), h('span', { class: 'rail-note' }, [s.date && formatDay(s.date), s.total && !s.left ? 'Done' : s.left].filter((x) => x || x === 0).join(' · '))))),
  );

  const line = stops.length > 1 && h('div', {
    class: 'shop-line',
    role: 'group',
    'aria-label': 'Shopping stops',
    on: { scroll: (e) => { lineScroll = e.currentTarget.scrollLeft; } },
  }, stops.map((s) => station(s, choose)));
  add(root,
    h('div', { class: 'section-head shop-head' },
      h('h2', { class: 'section-title' }, 'Shopping'),
      items.length > 0 && h('p', { class: 'section-sub' }, `${bought} of ${items.length} bought`)),
    items.length > 0 && h('p', { class: 'shop-headline' }, shopHeadline(stops)),
    line,
    focus !== null && h('button', { type: 'button', class: 'shop-all', on: { click: () => choose(null) } }, 'Show every stop'),
    ...shown.map((s) => stopCard(ctx, s)),
    !items.length && h('div', { class: 'empty' }, h('strong', {}, 'Nothing to buy yet'), 'Add the things you want to bring home.'),
    !ctx.readOnly && h('button', { type: 'button', class: 'add-wide', on: { click: () => itemSheet(ctx) } }, icon('plus'), 'Add something to buy'),
  );
  if (line) line.scrollLeft = lineScroll;
};
