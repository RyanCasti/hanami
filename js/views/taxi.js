// The taxi card: a hotel's name and address in large Japanese, to hold up to the driver. The Japanese itself
// comes from the trip file, so it works offline with the saved copy.
import { h, add } from '../dom.js';
import { icon } from '../icons.js';
import { openSheet } from '../sheet.js';
import { taxiInfo } from '../journal.js';

const openTaxi = (stay, info) => openSheet({
  title: 'For the driver',
  build: (body) => add(body,
    h('div', { class: 'taxi', lang: 'ja' },
      info.ask && h('p', { class: 'taxi-ask' }, info.ask),
      h('p', { class: 'taxi-name' }, info.name),
      h('p', { class: 'taxi-address' }, info.address),
      info.phone && h('p', { class: 'taxi-phone' }, 'TEL ', h('a', { href: `tel:${info.phone.replace(/[^\d+]/g, '')}` }, info.phone)),
      info.note && h('p', { class: 'taxi-note' }, info.note)),
    h('p', { class: 'taxi-english' },
      info.ask ? `Says: please take us to ${stay.name}.` : stay.name,
      info.note && info.noteEnglish && ` ${info.noteEnglish}`)),
});

export const taxiButton = (ctx, stay) => {
  const info = taxiInfo(ctx.trip, stay);
  return info && h('button', {
    type: 'button',
    class: 'taxi-btn',
    'aria-label': `Taxi card for ${stay.name}`,
    on: { click: () => openTaxi(stay, info) },
  }, icon('taxi', 18), 'Taxi card');
};
