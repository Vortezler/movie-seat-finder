// Date helpers. Showtimes carry the theatre's UTC offset in the ISO string, and the
// app always shows the clock time written in that string (theatre-local), never the
// viewer's timezone. So we parse fields out of the string instead of using Date.

const MS_DAY = 86400000;
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/;
const pad = (n) => String(n).padStart(2, '0');

/** Break an ISO string into its written (theatre-local) calendar and clock fields. */
export function parseLocal(iso) {
  const m = ISO_RE.exec(String(iso));
  if (!m) throw new Error(`Unparseable time: ${iso}`);
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const utc = Date.UTC(y, mo - 1, d);
  return {
    date: `${m[1]}-${m[2]}-${m[3]}`,
    y, mo, d, h, mi,
    hour: h + mi / 60,
    dow: new Date(utc).getUTCDay(), // 0 = Sunday
    dayNum: Math.floor(utc / MS_DAY),
  };
}

export function dayNumber(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / MS_DAY);
}

export function dateFromDayNumber(n) {
  return new Date(n * MS_DAY).toISOString().slice(0, 10);
}

export function addDays(dateStr, n) {
  return dateFromDayNumber(dayNumber(dateStr) + n);
}

/** YYYY-MM-DD for a Date using the runtime's local calendar. */
export function localDateString(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function weekdayOf(dateStr) {
  return new Date(dayNumber(dateStr) * MS_DAY).getUTCDay();
}

function nthSunday(year, monthIdx, n) {
  const firstDow = new Date(Date.UTC(year, monthIdx, 1)).getUTCDay();
  return 1 + ((7 - firstDow) % 7) + (n - 1) * 7;
}

/** US Eastern UTC offset ("-04:00" in DST, else "-05:00") for a calendar date. */
export function easternOffset(dateStr) {
  const y = Number(dateStr.slice(0, 4));
  const start = dayNumber(`${y}-03-${pad(nthSunday(y, 2, 2))}`);
  const end = dayNumber(`${y}-11-${pad(nthSunday(y, 10, 1))}`);
  const dn = dayNumber(dateStr);
  return dn >= start && dn < end ? '-04:00' : '-05:00';
}

/** "7:30 PM" from the written clock time. */
export function formatClock(iso) {
  const { h, mi } = parseLocal(iso);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad(mi)} ${suffix}`;
}

/** "Fri, Dec 18" from a YYYY-MM-DD string. */
export function formatDate(dateStr) {
  return new Date(dayNumber(dateStr) * MS_DAY).toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC',
  });
}

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Epoch ms of a showtime (uses the offset in the string). */
export function epochOf(iso) {
  return Date.parse(iso);
}

/** Floating local timestamp for .ics files, e.g. 20261218T193000. */
export function toIcsLocal(iso) {
  const { y, mo, d, h, mi } = parseLocal(iso);
  return `${y}${pad(mo)}${pad(d)}T${pad(h)}${pad(mi)}00`;
}

/** "HH:MM" from a time input -> minutes after midnight, or null when blank or malformed. */
export function minutesOf(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Is a showing's theatre-local clock time (from parseLocal) inside [from, to]? Blank ends are open; from > to means overnight. */
export function inTimeRange(local, from, to) {
  const a = minutesOf(from), b = minutesOf(to);
  if (a == null && b == null) return true;
  const t = local.h * 60 + local.mi;
  if (a != null && b != null) return a <= b ? t >= a && t <= b : t >= a || t <= b;
  return a != null ? t >= a : t <= b;
}
