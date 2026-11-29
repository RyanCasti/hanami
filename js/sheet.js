import { h, add, reducedMotion } from './dom.js';
import { icon } from './icons.js';

export const openSheet = ({ title, build, dismissible = true, onClose }) => {
  const body = h('div', { class: 'sheet-body' });
  const dlg = h('dialog', { class: 'sheet', 'aria-label': title });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    const done = () => {
      dlg.close();
      dlg.remove();
      onClose?.();
    };
    if (reducedMotion()) return done();
    dlg.classList.add('closing');
    setTimeout(done, 180);
  };
  dlg.append(
    h('div', { class: 'sheet-grip', 'aria-hidden': 'true' }),
    h('div', { class: 'sheet-head' },
      h('h2', { class: 'sheet-title' }, title),
      dismissible && h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', on: { click: close } }, icon('close'))),
    body,
  );
  dlg.addEventListener('cancel', (e) => {
    e.preventDefault();
    if (dismissible) close();
  });
  dlg.addEventListener('click', (e) => {
    if (e.target !== dlg || !dismissible) return;
    const r = dlg.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) close(); // only a tap on the dimmed backdrop closes; the sheet's own padding doesn't
  });
  build(body, close);
  document.body.append(dlg);
  dlg.showModal();
  return { close };
};

export const confirmSheet = ({ title, text, confirmLabel, danger = false }) =>
  new Promise((resolve) => {
    const answer = (v, close) => {
      resolve(v);
      close();
    };
    openSheet({
      title,
      onClose: () => resolve(false),
      build: (body, close) => {
        add(body,
          text && h('p', { class: 'sheet-text' }, text),
          h('div', { class: 'sheet-actions' },
            h('button', { class: 'btn ghost', type: 'button', on: { click: () => answer(false, close) } }, 'Cancel'),
            h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, type: 'button', on: { click: () => answer(true, close) } }, confirmLabel)),
        );
      },
    });
  });

export const field = (label, control, hint) =>
  h('label', { class: 'field' },
    h('span', { class: 'field-label' }, label),
    control,
    hint && h('span', { class: 'field-hint' }, hint));

export const choiceChips = ({ options, value = null, label, allowNone = false }) => {
  let current = value;
  const group = h('div', { class: 'chips', role: 'radiogroup', 'aria-label': label });
  const buttons = options.map((opt) => {
    const b = h('button', {
      type: 'button',
      class: 'chip',
      role: 'radio',
      'aria-checked': String(opt.value === current),
      on: {
        click: () => {
          current = allowNone && current === opt.value ? null : opt.value;
          for (const [i, other] of buttons.entries()) other.setAttribute('aria-checked', String(options[i].value === current));
        },
      },
    }, opt.label);
    return b;
  });
  group.append(...buttons);
  Object.defineProperty(group, 'value', { get: () => current });
  return group;
};

// Like choiceChips, but any number can be on. `value` is the list of chosen values, in option order.
export const toggleChips = ({ options, values = [], label }) => {
  const on = new Set(values);
  const group = h('div', { class: 'chips', role: 'group', 'aria-label': label });
  group.append(...options.map((opt) => h('button', {
    type: 'button',
    class: 'chip',
    'aria-pressed': String(on.has(opt.value)),
    on: {
      click: (e) => {
        if (on.has(opt.value)) on.delete(opt.value);
        else on.add(opt.value);
        e.currentTarget.setAttribute('aria-pressed', String(on.has(opt.value)));
      },
    },
  }, opt.label)));
  Object.defineProperty(group, 'value', { get: () => options.map((o) => o.value).filter((v) => on.has(v)) });
  return group;
};
