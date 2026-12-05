import { h, add, jumpTo } from '../dom.js';
import { icon } from '../icons.js';
import { openSheet, field, confirmSheet } from '../sheet.js';
import { formatShort } from '../dates.js';
import { personName } from '../model.js';
import { newId } from '../safe.js';
import { petalBurst } from '../fx.js';

// Where to buy it: a linked idea (usually a shop), and the day its package is pencilled in for.
const whereOf = (trip, item) => {
  const idea = item.ideaId ? trip.ideas.find((i) => i.id === item.ideaId) : null;
  if (!idea) return null;
  const pkg = idea.package ? (trip.packages || []).find((p) => p.id === idea.package) : null;
  return { idea, pkg, day: pkg?.day || null };
};

const shopIdeas = (trip) =>
  trip.ideas.filter((i) => i.kind === 'shop').sort((a, b) => (a.title || '').localeCompare(b.title || ''));

const itemSheet = (ctx, item = null) => {
  openSheet({
    title: item ? 'Edit item' : 'Add to the shopping list',
    build: (body, close) => {
      const id = item?.id || newId('shop');
      let done = false;
      const text = h('input', { class: 'input', maxLength: 160, placeholder: 'Onitsuka Tiger MEXICO 66', autocomplete: 'off', autofocus: true, value: item?.text || '' });
      const note = h('textarea', { class: 'input', rows: 2, maxLength: 400, placeholder: 'Size, colour, who it’s for…' });
      note.value = item?.note || '';
      const shops = shopIdeas(ctx.trip);
      const where = h('select', { class: 'input' },
        h('option', { value: '' }, 'Anywhere'),
        ...shops.map((i) => h('option', { value: i.id }, i.title || 'Untitled')));
      where.value = item?.ideaId && shops.some((i) => i.id === item.ideaId) ? item.ideaId : '';
      const error = h('p', { class: 'lock-error', role: 'alert' });
      const save = async () => {
        if (!text.value.trim()) return (error.textContent = 'Write what to buy first.');
        if (done) return;
        done = true;
        close();
        const fields = { text: text.value.trim(), note: note.value.trim(), ideaId: where.value || null };
        if (item) await ctx.commit({ type: 'editShop', id, fields });
        else await ctx.commit({ type: 'addShop', item: { id, ...fields } });
      };
      add(body,
        field('What to buy', text),
        field('Notes (optional)', note),
        shops.length > 0 && field('Where (optional)', where, 'Pick a shop from your Ideas.'),
        error,
        h('div', { class: 'sheet-actions' }, h('button', { class: 'btn primary', type: 'button', on: { click: save } }, item ? 'Save' : 'Add to list')),
      );
      text.addEventListener('keydown', (e) => e.key === 'Enter' && save());
    },
  });
};

const itemRow = (ctx, item) => {
  const where = whereOf(ctx.trip, item);
  return h('li', { class: `todo${item.done ? ' done' : ''}` },
    h('button', {
      type: 'button',
      class: 'check',
      role: 'checkbox',
      'aria-checked': String(Boolean(item.done)),
      'aria-label': item.text,
      disabled: ctx.readOnly,
      on: {
        click: (e) => {
          if (!item.done) {
            const r = e.currentTarget.getBoundingClientRect();
            petalBurst(r.left + r.width / 2, r.top + r.height / 2);
          }
          ctx.commit({ type: 'setShopDone', id: item.id, done: !item.done });
        },
      },
    }, h('span', { class: 'check-box' }, icon('check'))),
    h('div', { class: 'todo-body' },
      h('p', { class: 'todo-text' }, item.text),
      item.note && h('p', { class: 'todo-note' }, item.note),
      (where || (item.done && item.doneBy)) && h('div', { class: 'todo-meta' },
        where && (where.pkg
          ? h('button', { type: 'button', class: 'shop-where', on: { click: () => ctx.go('ideas', where.pkg.id) } }, where.idea.title)
          : h('span', {}, where.idea.title)),
        where?.day && h('span', { class: 'badge' }, formatShort(where.day)),
        item.done && item.doneBy && h('span', {}, `Bought by ${personName(ctx.trip, item.doneBy)}`))),
    !ctx.readOnly && h('div', { class: 'todo-actions' },
      h('button', {
        type: 'button',
        class: 'icon-btn small',
        'aria-label': `Edit ${item.text}`,
        on: { click: () => itemSheet(ctx, item) },
      }, icon('edit')),
      h('button', {
        type: 'button',
        class: 'icon-btn small',
        'aria-label': `Delete ${item.text}`,
        on: {
          click: async () => {
            const ok = await confirmSheet({ title: 'Delete this item?', text: `"${item.text}" will be removed for both of you.`, confirmLabel: 'Delete', danger: true });
            if (ok) await ctx.commit({ type: 'deleteShop', id: item.id });
          },
        },
      }, icon('trash'))));
};

export const render = ({ main: root, rail }, ctx) => {
  const items = ctx.trip.shopping || [];
  const toBuy = items.filter((x) => !x.done);
  const bought = items.filter((x) => x.done);
  const sections = [
    { id: 'shop-to-buy', label: 'To buy', list: toBuy },
    { id: 'shop-bought', label: 'Bought', list: bought },
  ].filter((s) => s.list.length);
  add(rail,
    h('p', { class: 'rail-head' }, `${bought.length} of ${items.length}`, h('small', {}, 'bought')),
    sections.length > 0 && h('div', { class: 'rail-group' },
      h('span', { class: 'rail-label' }, 'Lists'),
      ...sections.map((s) => h('button', { type: 'button', class: 'rail-item', on: { click: () => jumpTo(s.id) } },
        h('span', {}, s.label), h('span', { class: 'rail-note' }, String(s.list.length))))),
  );
  add(root,
    h('div', { class: 'section-head' },
      h('h2', { class: 'section-title' }, 'Shopping'),
      h('p', { class: 'section-sub' }, `${bought.length} of ${items.length} bought`)),
    !ctx.readOnly && h('button', { type: 'button', class: 'add-wide', on: { click: () => itemSheet(ctx) } }, icon('plus'), 'Add something to buy'),
    ...sections.map((s) => h('section', { class: 'todo-group', id: s.id },
      h('div', { class: 'section-head' },
        h('h3', { class: 'section-title small' }, s.label),
        h('p', { class: 'section-sub' }, String(s.list.length))),
      h('ul', { class: 'todo-list' }, s.list.map((x) => itemRow(ctx, x))))),
    !items.length && h('div', { class: 'empty' }, h('strong', {}, 'Nothing to buy yet'), 'Add the things you want to bring home.'),
  );
};
