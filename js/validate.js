import { GROUPS, STATUSES, SLOTS, TODO_GROUPS, KINDS, BOOKING, MEALS, CUISINES, DATE_RE } from './model.js';
import { addDays } from './dates.js';
import { PHOTO_PATH } from './store.js';
import { PKG_SLOTS, WEEKDAY_IDS } from './packages.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);

// Returns a list of human-readable problems; an empty list means the file is fine.
export const validateTrip = (raw) => {
  const out = [];
  if (!isObj(raw)) return ['The file must be a JSON object.'];
  if (raw.version !== 1) out.push('version must be 1');

  const trip = isObj(raw.trip) ? raw.trip : {};
  for (const k of ['start', 'end']) if (!DATE_RE.test(trip[k] ?? '')) out.push(`trip.${k} must be YYYY-MM-DD`);

  const people = new Set(arr(raw.people).map((p) => p?.id));
  const cities = new Set(arr(raw.cities).map((c) => c?.id));
  const ids = new Map();
  const seeId = (id, where) => {
    if (typeof id !== 'string' || !id) return out.push(`${where}.id is missing`);
    if (ids.has(id)) out.push(`duplicate id "${id}" at ${where} and ${ids.get(id)}`);
    else ids.set(id, where);
  };
  const need = (cond, msg) => cond || out.push(msg);
  const person = (v, where, nullable = true) => need((nullable && (v === null || v === undefined)) || people.has(v), `${where} must be a person id (${[...people].join(', ')})`);
  const url = (v, where) => need(v === null || v === undefined || v === '' || (typeof v === 'string' && v.startsWith('https://')), `${where} must start with https:// or be null`);
  const enumOf = (v, allowed, where) => need(allowed.includes(v), `${where} must be one of ${allowed.join(', ')} (got ${JSON.stringify(v)})`);

  need(trip.taxiAsk === undefined || trip.taxiAsk === null || typeof trip.taxiAsk === 'string', 'trip.taxiAsk must be text or null');
  const days = arr(raw.days);
  days.forEach((d, i) => {
    const w = `days[${i}]`;
    if (!isObj(d)) return out.push(`${w} must be an object`);
    need(DATE_RE.test(d.date ?? ''), `${w}.date must be YYYY-MM-DD`);
    need(cities.has(d.city), `${w}.city must be a city id`);
    need(d.sleep === null || GROUPS.includes(d.sleep), `${w}.sleep must be one of ${GROUPS.join(', ')} or null`);
    arr(d.plan).forEach((p, j) => {
      seeId(p?.id, `${w}.plan[${j}]`);
      enumOf(p?.slot, SLOTS, `${w}.plan[${j}].slot`);
      person(p?.by, `${w}.plan[${j}].by`);
      url(p?.url, `${w}.plan[${j}].url`);
      url(p?.maps, `${w}.plan[${j}].maps`);
      need(p?.summary === undefined || p?.summary === null || typeof p.summary === 'string', `${w}.plan[${j}].summary must be text or null`);
      need(p?.meal === null || p?.meal === undefined || MEALS.includes(p.meal), `${w}.plan[${j}].meal must be one of ${MEALS.join(', ')} or null`);
      need(p?.details === undefined || (Array.isArray(p.details) && p.details.every((d) => isObj(d) && typeof d.label === 'string')), `${w}.plan[${j}].details must be a list of {label, value}`);
      arr(p?.details).forEach((d, k) => need(d?.type !== 'link' || String(d.value ?? '').startsWith('https://'), `${w}.plan[${j}].details[${k}] is a link, so its value must start with https://`));
      arr(p?.details).forEach((d, k) => url(d?.maps, `${w}.plan[${j}].details[${k}].maps`));
    });
  });
  if (DATE_RE.test(trip.start ?? '')) {
    const expected = days.map((_, i) => addDays(trip.start, i));
    const actual = days.map((d) => d?.date);
    need(JSON.stringify(expected) === JSON.stringify(actual), 'days must run one per date from trip.start, in order, with no gaps');
    need(actual[actual.length - 1] === trip.end, 'the last day must be trip.end');
  }

  need(raw.packages === undefined || Array.isArray(raw.packages), 'packages must be a list');
  const pkgIds = new Set();
  arr(raw.packages).forEach((x, i) => {
    const w = `packages[${i}]`;
    if (!isObj(x)) return out.push(`${w} must be an object`);
    seeId(x.id, w);
    pkgIds.add(x.id);
    need(typeof x.name === 'string' && x.name.trim() !== '', `${w}.name is missing`);
    need(x.city === null || x.city === undefined || cities.has(x.city), `${w}.city must be a city id or null`);
    for (const k of ['time', 'fixed', 'pairsNote']) need(x[k] === undefined || x[k] === null || typeof x[k] === 'string', `${w}.${k} must be text or null`);
    need(x.also === undefined || (Array.isArray(x.also) && x.also.every((a) => typeof a === 'string')), `${w}.also must be a list of text`);
    need(x.pairs === undefined || Array.isArray(x.pairs), `${w}.pairs must be a list`);
    need(x.day === undefined || x.day === null || days.some((d) => d?.date === x.day), `${w}.day must be a trip date or null`);
    need(x.hours === undefined || x.hours === null || (Array.isArray(x.hours) && x.hours.length === 2 && x.hours.every((n) => typeof n === 'number' && n >= 0)), `${w}.hours must be [min, max] in hours`);
    need(x.full === undefined || typeof x.full === 'boolean', `${w}.full must be true or false`);
    need(x.slot === undefined || x.slot === null || PKG_SLOTS.includes(x.slot), `${w}.slot must be one of ${PKG_SLOTS.join(', ')} or null`);
    for (const k of ['best', 'summary']) need(x[k] === undefined || x[k] === null || typeof x[k] === 'string', `${w}.${k} must be text or null`);
    arr(x.closed).forEach((r, j) => need(isObj(r) && Array.isArray(r.days) && r.days.every((d) => WEEKDAY_IDS.includes(d)), `${w}.closed[${j}].days must be a list from ${WEEKDAY_IDS.join(', ')}`));
    arr(x.onlyOn).forEach((r, j) => need(isObj(r) && Array.isArray(r.dates) && r.dates.every((d) => DATE_RE.test(d ?? '')), `${w}.onlyOn[${j}].dates must be a list of YYYY-MM-DD dates`));
  });
  arr(raw.packages).forEach((x, i) => arr(x?.pairs).forEach((pr, j) =>
    need(isObj(pr) && pkgIds.has(pr.with) && pr.with !== x.id, `packages[${i}].pairs[${j}].with must be another package's id`)));

  arr(raw.ideas).forEach((x, i) => {
    seeId(x?.id, `ideas[${i}]`);
    need(x?.package === null || x?.package === undefined || pkgIds.has(x.package), `ideas[${i}].package must be a package id or null`);
    enumOf(x?.kind, KINDS, `ideas[${i}].kind`);
    need(x?.city === null || x?.city === undefined || cities.has(x.city), `ideas[${i}].city must be a city id or null`);
    person(x?.by, `ideas[${i}].by`, false);
    url(x?.url, `ideas[${i}].url`);
    url(x?.maps, `ideas[${i}].maps`);
    need(x?.booking === null || x?.booking === undefined || BOOKING.includes(x.booking), `ideas[${i}].booking must be one of ${BOOKING.join(', ')} or null`);
    need(x?.cuisine === null || x?.cuisine === undefined || CUISINES.some((c) => c.id === x.cuisine), `ideas[${i}].cuisine must be one of ${CUISINES.map((c) => c.id).join(', ')} or null`);
    need(x?.meals === undefined || (Array.isArray(x.meals) && x.meals.every((m) => MEALS.includes(m))), `ideas[${i}].meals must be a list from ${MEALS.join(', ')}`);
    need(x?.hours === undefined || x?.hours === null || typeof x.hours === 'string', `ideas[${i}].hours must be text or null`);
    need(x?.bookOn === null || x?.bookOn === undefined || DATE_RE.test(x.bookOn), `ideas[${i}].bookOn must be YYYY-MM-DD or null`);
    need(x?.hidden === undefined || typeof x.hidden === 'boolean', `ideas[${i}].hidden must be true or false`);
    need(x?.rank === null || x?.rank === undefined || (Number.isInteger(x.rank) && x.rank > 0), `ideas[${i}].rank must be a whole number from 1, or null`);
    for (const k of ['google', 'tabelog']) need(x?.[k] === null || x?.[k] === undefined || (typeof x[k] === 'number' && x[k] > 0 && x[k] <= 5), `ideas[${i}].${k} must be a rating from 0 to 5 (like 4.4), or null`);
    need(x?.area === undefined || x?.area === null || typeof x.area === 'string', `ideas[${i}].area must be text or null`);
    need(x?.district === undefined || x?.district === null || typeof x.district === 'string', `ideas[${i}].district must be text or null`);
    need(x?.photo === undefined || x?.photo === null || x.photo === '' || (typeof x.photo === 'string' && (x.photo.startsWith('https://') || PHOTO_PATH.test(x.photo))), `ideas[${i}].photo must be an https:// image link, a photos/<name>.jpg path, or null`);
    need(x?.bookPlan === undefined || x?.bookPlan === null || typeof x.bookPlan === 'string', `ideas[${i}].bookPlan must be text or null`);
    need(x?.bookOpens === undefined || x?.bookOpens === null || typeof x.bookOpens === 'string', `ideas[${i}].bookOpens must be text or null`);
    need(x?.summary === undefined || x?.summary === null || typeof x.summary === 'string', `ideas[${i}].summary must be text or null`);
    need(x?.details === undefined || (Array.isArray(x.details) && x.details.every((d) => isObj(d) && typeof d.label === 'string')), `ideas[${i}].details must be a list of {label, value}`);
    arr(x?.details).forEach((d, j) => need(d?.type !== 'link' || String(d.value ?? '').startsWith('https://'), `ideas[${i}].details[${j}] is a link, so its value must start with https://`));
    arr(x?.details).forEach((d, j) => url(d?.maps, `ideas[${i}].details[${j}].maps`));
    need(x?.targets === undefined || Array.isArray(x.targets), `ideas[${i}].targets must be a list`);
    arr(x?.targets).forEach((t, j) => {
      const w = `ideas[${i}].targets[${j}]`;
      if (!isObj(t)) return out.push(`${w} must be an object`);
      need(DATE_RE.test(t.date ?? ''), `${w}.date must be YYYY-MM-DD`);
      need(t.meal === null || t.meal === undefined || MEALS.includes(t.meal), `${w}.meal must be one of ${MEALS.join(', ')} or null`);
      for (const k of ['time', 'note']) need(t[k] === null || t[k] === undefined || typeof t[k] === 'string', `${w}.${k} must be text or null`);
    });
    arr(x?.hearts).forEach((h, j) => person(h, `ideas[${i}].hearts[${j}]`, false));
  });
  arr(raw.todos).forEach((x, i) => {
    seeId(x?.id, `todos[${i}]`);
    enumOf(x?.group, TODO_GROUPS, `todos[${i}].group`);
    need(x?.due === null || x?.due === undefined || DATE_RE.test(x.due), `todos[${i}].due must be YYYY-MM-DD or null`);
    need(typeof x?.done === 'boolean', `todos[${i}].done must be true or false`);
    person(x?.doneBy, `todos[${i}].doneBy`);
  });
  need(raw.shopping === undefined || Array.isArray(raw.shopping), 'shopping must be a list');
  const ideaIds = new Set(arr(raw.ideas).map((x) => x?.id));
  arr(raw.shopping).forEach((x, i) => {
    const w = `shopping[${i}]`;
    if (!isObj(x)) return out.push(`${w} must be an object`);
    seeId(x.id, w);
    need(typeof x.text === 'string' && x.text.trim() !== '', `${w}.text is missing`);
    need(x.note === undefined || x.note === null || typeof x.note === 'string', `${w}.note must be text or null`);
    need(x.ideaId === undefined || x.ideaId === null || ideaIds.has(x.ideaId), `${w}.ideaId must be an idea id or null`);
    need(x.alsoAt === undefined || x.alsoAt === null || (Array.isArray(x.alsoAt) && x.alsoAt.every((a) => ideaIds.has(a))), `${w}.alsoAt must be a list of idea ids`);
    need(x.price === undefined || x.price === null || typeof x.price === 'string', `${w}.price must be text or null`);
    need(typeof x.done === 'boolean', `${w}.done must be true or false`);
    person(x.doneBy, `${w}.doneBy`);
    person(x.by, `${w}.by`);
    url(x.url, `${w}.url`);
  });
  arr(raw.stays).forEach((x, i) => {
    seeId(x?.id, `stays[${i}]`);
    enumOf(x?.group, GROUPS, `stays[${i}].group`);
    enumOf(x?.status, STATUSES, `stays[${i}].status`);
    url(x?.url, `stays[${i}].url`);
    if (x?.taxi !== undefined && x?.taxi !== null) {
      const t = isObj(x.taxi) ? x.taxi : {};
      for (const k of ['name', 'address']) need(typeof t[k] === 'string' && t[k].trim() !== '', `stays[${i}].taxi.${k} is missing`);
      for (const k of ['phone', 'note', 'noteEnglish']) need(t[k] === undefined || t[k] === null || typeof t[k] === 'string', `stays[${i}].taxi.${k} must be text or null`);
    }
    if (x?.nights !== undefined) {
      need(Array.isArray(x.nights) && x.nights.length > 0 && x.nights.every((n) => DATE_RE.test(n ?? '')), `stays[${i}].nights must be a list of YYYY-MM-DD dates`);
      if (Array.isArray(x.nights)) x.nights.forEach((n) => need(days.some((d) => d.date === n && d.sleep === x.group), `stays[${i}].nights has ${JSON.stringify(n)}, which is not a night in ${x.group}`));
    }
  });
  arr(raw.flights).forEach((x, i) => seeId(x?.id, `flights[${i}]`));
  arr(raw.notes).forEach((x, i) => seeId(x?.id, `notes[${i}]`));
  return out;
};
