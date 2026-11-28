const DAY_MS = 86400000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const pad = (n) => String(n).padStart(2, '0');
const toUtc = (iso) => new Date(`${iso}T00:00:00Z`);
const fromUtc = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

export const todayIso = (now = new Date()) =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

export const addDays = (iso, n) => fromUtc(new Date(toUtc(iso).getTime() + n * DAY_MS));

const diffDays = (a, b) => Math.round((toUtc(b) - toUtc(a)) / DAY_MS);

export const tripDates = (trip) => {
  const { start, end } = trip.trip;
  const out = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
};

export const dayNumber = (trip, iso) => {
  const n = diffDays(trip.trip.start, iso) + 1;
  const total = diffDays(trip.trip.start, trip.trip.end) + 1;
  return n >= 1 && n <= total ? n : null;
};

export const countdown = (trip, today) => {
  const total = diffDays(trip.trip.start, trip.trip.end) + 1;
  if (today < trip.trip.start) return { phase: 'before', days: diffDays(today, trip.trip.start) };
  if (today > trip.trip.end) return { phase: 'after' };
  return { phase: 'during', day: dayNumber(trip, today), total };
};

export const formatDay = (iso) => {
  const d = toUtc(iso);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};

export const formatShort = (iso) => {
  const d = toUtc(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};

export const formatLong = (iso) => {
  const d = toUtc(iso);
  return `${d.getUTCDate()} ${MONTHS_FULL[d.getUTCMonth()]}`;
};

export const formatFull = (iso) => `${WEEKDAYS_FULL[toUtc(iso).getUTCDay()]} ${formatLong(iso)}`;

export const weekdayShort = (iso) => WEEKDAYS[toUtc(iso).getUTCDay()];
