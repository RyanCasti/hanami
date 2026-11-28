import { h, add, jumpTo } from '../dom.js';
import { icon } from '../icons.js';
import { openSheet, field, choiceChips, confirmSheet } from '../sheet.js';
import { formatShort, todayIso, addDays } from '../dates.js';
import { personName, TODO_GROUPS } from '../model.js';
import { newId } from '../safe.js';
import { TODO_LABELS, todoSummary } from '../journal.js';
import { petalBurst } from '../fx.js';

const dueBadge = (todo) => {
  if (!todo.due) return null;
  const today = todayIso();
  if (!todo.done && todo.due < today) return h('span', { class: 'badge overdue' }, `Overdue, was due ${formatShort(todo.due)}`);
  const soon = !todo.done && todo.due <= addDays(today, 14);
  return h('span', { class: `badge${soon ? ' tbc' : ''}` }, `Due ${formatShort(todo.due)}`);
};

const order = (a, b) => Number(a.done) - Number(b.done) || (a.due || '9999').localeCompare(b.due || '9999');

const addSheet = (ctx) => {
  openSheet({
    title: 'Add a to-do',
    build: (body, close) => {
      const id = newId('todo');
      let done = false;
      const text = h('input', { class: 'input', maxLength: 160, placeholder: 'Book teamLab tickets', autocomplete: 'off', autofocus: true });
      const group = choiceChips({ label: 'Group', value: 'book', options: TODO_GROUPS.map((g) => ({ value: g, label: TODO_LABELS[g] })) });
      const due = h('input', { class: 'input', type: 'date' });
      const error = h('p', { class: 'lock-error', role: 'alert' });
      const save = async () => {
        if (!text.value.trim()) return (error.textContent = 'Write the to-do first.');
        if (done) return;
        done = true;
        close();
        await ctx.commit({ type: 'addTodo', todo: { id, text: text.value.trim(), group: group.value, due: due.value || null } });
      };
      add(body,
        field('To-do', text),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Group'), group),
        field('Due (optional)', due),
        error,
        h('div', { class: 'sheet-actions' }, h('button', { class: 'btn primary', type: 'button', on: { click: save } }, 'Add to-do')),
      );
      text.addEventListener('keydown', (e) => e.key === 'Enter' && save());
    },
  });
};

const todoRow = (ctx, todo) =>
  h('li', { class: `todo${todo.done ? ' done' : ''}` },
    h('button', {
      type: 'button',
      class: 'check',
      role: 'checkbox',
      'aria-checked': String(Boolean(todo.done)),
      'aria-label': todo.text,
      disabled: ctx.readOnly,
      on: {
        click: (e) => {
          if (!todo.done) {
            const r = e.currentTarget.getBoundingClientRect();
            petalBurst(r.left + r.width / 2, r.top + r.height / 2);
          }
          ctx.commit({ type: 'setTodoDone', id: todo.id, done: !todo.done });
        },
      },
    }, h('span', { class: 'check-box' }, icon('check'))),
    h('div', { class: 'todo-body' },
      h('p', { class: 'todo-text' }, todo.text),
      (todo.due || todo.doneBy) && h('div', { class: 'todo-meta' },
        dueBadge(todo),
        todo.done && todo.doneBy && h('span', {}, `Ticked by ${personName(ctx.trip, todo.doneBy)}`))),
    !ctx.readOnly && h('button', {
      type: 'button',
      class: 'icon-btn small',
      'aria-label': `Delete ${todo.text}`,
      on: {
        click: async () => {
          const ok = await confirmSheet({ title: 'Delete this to-do?', text: `"${todo.text}" will be removed for both of you.`, confirmLabel: 'Delete', danger: true });
          if (ok) await ctx.commit({ type: 'deleteTodo', id: todo.id });
        },
      },
    }, icon('trash')));

export const render = ({ main: root, rail }, ctx) => {
  const { trip } = ctx;
  const done = trip.todos.filter((t) => t.done).length;
  const summary = todoSummary(trip);
  add(rail,
    h('p', { class: 'rail-head' }, `${summary.done} of ${summary.total}`, h('small', {}, 'done')),
    summary.groups.length > 0 && h('div', { class: 'rail-group' },
      h('span', { class: 'rail-label' }, 'Groups'),
      ...summary.groups.map((g) => h('button', {
        type: 'button',
        class: 'rail-item',
        on: { click: () => jumpTo(`todo-${g.id}`) },
      }, h('span', {}, g.label), h('span', { class: 'rail-note' }, `${g.done} / ${g.total}`)))),
  );
  add(root,
    h('div', { class: 'section-head' },
      h('h2', { class: 'section-title' }, 'To-do'),
      h('p', { class: 'section-sub' }, `${done} of ${trip.todos.length} done`)),
    !ctx.readOnly && h('button', { type: 'button', class: 'add-wide', on: { click: () => addSheet(ctx) } }, icon('plus'), 'Add a to-do'),
    ...TODO_GROUPS.map((g) => {
      const items = trip.todos.filter((t) => t.group === g).sort(order);
      if (!items.length) return null;
      return h('section', { class: 'todo-group', id: `todo-${g}` },
        h('div', { class: 'section-head' },
          h('h3', { class: 'section-title small' }, TODO_LABELS[g]),
          h('p', { class: 'section-sub' }, `${items.filter((t) => t.done).length} of ${items.length}`)),
        h('ul', { class: 'todo-list' }, items.map((t) => todoRow(ctx, t))));
    }),
    !trip.todos.length && h('div', { class: 'empty' }, h('strong', {}, 'Nothing to do'), 'Add the next thing to book or decide.'),
  );
};
