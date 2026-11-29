// Pure helpers for the top band and the left rail. No DOM here, so they are unit-tested.
import { cityOf, GROUPS, TODO_GROUPS } from './model.js';
import { formatLong, weekdayShort } from './dates.js';

const cityName = (trip, id) => cityOf(trip, id)?.name || id || '';
const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

export const titleWords = (trip) => {
  if (!trip) return ['HANAMI'];
  const { title, start } = trip.trip;
  const name = typeof title === 'string' || typeof title === 'number' ? String(title).trim() : '';
  return [...(name || 'Japan').toUpperCase().split(/\s+/), typeof start === 'string' ? start.slice(0, 4) : ''].filter(Boolean);
};

export const datesLine = (trip) => {
  const { start, end } = trip?.trip || {};
  return start && end ? `${formatLong(start)} — ${formatLong(end)}` : '';
};

export const dayGroups = (trip) => {
  const groups = [];
  trip.days.forEach((day, i) => {
    let g = groups[groups.length - 1];
    if (!g || g.city !== day.city) {
      g = { city: day.city, name: cityName(trip, day.city), days: [] };
      groups.push(g);
    }
    g.days.push({ date: day.date, n: i + 1, weekday: weekdayShort(day.date), dom: Number(day.date.slice(8, 10)) });
  });
  return groups;
};

export const daySubtitle = (trip, day) => {
  const city = cityName(trip, day.city);
  const title = typeof day.title === 'string' ? day.title.trim() : '';
  const route = day.from ? `${cityName(trip, day.from)} → ${city}` : '';
  return [title && !same(title, city) ? title : '', route].filter(Boolean).join(' · ');
};

// kind narrows the counts to one kind of idea (the Food tab passes 'food').
export const ideaFilters = (trip, kind = null) => {
  const ideas = kind ? trip.ideas.filter((i) => i.kind === kind) : trip.ideas;
  return [
    { value: 'all', label: 'All', count: ideas.length },
    ...trip.cities.map((c) => ({ value: c.id, label: c.name, count: ideas.filter((i) => i.city === c.id).length })),
  ];
};

export const TODO_LABELS = { decide: 'Decide', book: 'Book', find: 'Find', admin: 'Admin' };

export const todoSummary = (trip) => ({
  done: trip.todos.filter((t) => t.done).length,
  total: trip.todos.length,
  groups: TODO_GROUPS
    .map((g) => {
      const items = trip.todos.filter((t) => t.group === g);
      return { id: g, label: TODO_LABELS[g], done: items.filter((t) => t.done).length, total: items.length };
    })
    .filter((g) => g.total > 0),
});

const GROUP_CITY = { 'tokyo-last': 'tokyo' };

export const stayGroupLabel = (trip, group) => {
  const name = cityName(trip, GROUP_CITY[group] || group);
  return GROUP_CITY[group] ? `Last night, ${name}` : name;
};

export const stayMapUrl = (trip, stay) => {
  const name = String(stay?.name ?? '').trim();
  if (!name) return null;
  const city = cityName(trip, GROUP_CITY[stay.group] || stay.group);
  const area = String(stay.area ?? '').trim();
  const query = [name, name.toLowerCase().includes(area.toLowerCase()) ? '' : area, city, 'Japan'].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
};

const stayNote = (trip, group) => {
  const inGroup = trip.stays.filter((s) => s.group === group);
  if (inGroup.some((s) => s.status === 'booked')) return 'Booked';
  if (inGroup.some((s) => s.status === 'picked')) return 'Picked';
  const options = inGroup.filter((s) => s.status === 'option').length;
  return options ? `${options} option${options === 1 ? '' : 's'}` : 'To find';
};

// Same group filter as the Stays view, so every rail link has a section to land on.
export const stayGroupsShown = (trip) => GROUPS.filter((g) => trip.days.some((d) => d.sleep === g) || trip.stays.some((s) => s.group === g));

export const stayIndex = (trip) => [
  trip.flights.length > 0 && { id: 'flights', label: 'Flights', note: `${trip.flights.length} flight${trip.flights.length === 1 ? '' : 's'}` },
  ...stayGroupsShown(trip).map((g) => ({ id: g, label: stayGroupLabel(trip, g), note: stayNote(trip, g) })),
  trip.notes.length > 0 && { id: 'notes', label: 'Good to know', note: '' },
].filter(Boolean);
