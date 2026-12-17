// Validation for the data contract shared by scraper, mock generator and UI.
// Each validator returns { ok, errors[] } and never throws.

export const FORMATS = ['Standard', 'IMAX', 'Dolby', '3D', 'PLF'];
export const SEAT_STATUSES = ['available', 'taken', 'wheelchair', 'companion', 'gap'];

const ISO_OFFSET_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const isStr = (v) => typeof v === 'string' && v.length > 0;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export function isHttpsUrl(value) {
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
}

export function validateSeatMap(seatMap, path = 'seatMap') {
  const errors = [];
  if (!seatMap || !Array.isArray(seatMap.rows) || seatMap.rows.length === 0) {
    return [`${path}.rows must be a non-empty array`];
  }
  seatMap.rows.forEach((row, i) => {
    if (!isStr(row.label)) errors.push(`${path}.rows[${i}].label missing`);
    if (!Array.isArray(row.seats)) { errors.push(`${path}.rows[${i}].seats must be an array`); return; }
    row.seats.forEach((s, j) => {
      if (!isStr(s.id)) errors.push(`${path}.rows[${i}].seats[${j}].id missing`);
      if (!Number.isInteger(s.col)) errors.push(`${path}.rows[${i}].seats[${j}].col must be an integer`);
      if (!SEAT_STATUSES.includes(s.status)) errors.push(`${path}.rows[${i}].seats[${j}].status invalid: ${s.status}`);
    });
  });
  return errors;
}

export function validateShowtime(s, path = 'showtime') {
  const errors = [];
  if (!isStr(s?.id)) errors.push(`${path}.id missing`);
  if (!isStr(s?.movieId)) errors.push(`${path}.movieId missing`);
  if (!isStr(s?.startsAt) || !ISO_OFFSET_RE.test(s.startsAt) || Number.isNaN(Date.parse(s.startsAt))) {
    errors.push(`${path}.startsAt must be ISO-8601 with a UTC offset`);
  }
  if (!FORMATS.includes(s?.format)) errors.push(`${path}.format must be one of ${FORMATS.join('|')}`);
  if (!isHttpsUrl(s?.bookingUrl)) errors.push(`${path}.bookingUrl must be an https URL`);
  if (s?.seatMap) errors.push(...validateSeatMap(s.seatMap, `${path}.seatMap`));
  if (s?.seatsTotal !== undefined || s?.seatsAvailable !== undefined) {
    const okCount = Number.isInteger(s.seatsTotal) && s.seatsTotal > 0 && Number.isInteger(s.seatsAvailable)
      && s.seatsAvailable >= 0 && s.seatsAvailable <= s.seatsTotal;
    if (!okCount) errors.push(`${path}.seatsAvailable/seatsTotal must be integers with 0 <= available <= total`);
  }
  return errors;
}

export function validateTheatreFile(file) {
  const errors = [];
  if (!file || typeof file !== 'object') return { ok: false, errors: ['file must be an object'] };
  if (!isStr(file.theatreId)) errors.push('theatreId missing');
  if (!isStr(file.fetchedAt) || Number.isNaN(Date.parse(file.fetchedAt))) errors.push('fetchedAt must be an ISO timestamp');
  if (!Array.isArray(file.showtimes)) errors.push('showtimes must be an array');
  else file.showtimes.forEach((s, i) => errors.push(...validateShowtime(s, `showtimes[${i}]`)));
  return { ok: errors.length === 0, errors };
}

export function validateManifest(m) {
  const errors = [];
  if (!m || typeof m !== 'object') return { ok: false, errors: ['manifest must be an object'] };
  if (!isStr(m.generatedAt) || Number.isNaN(Date.parse(m.generatedAt))) errors.push('generatedAt must be an ISO timestamp');
  if (!Array.isArray(m.movies)) errors.push('movies must be an array');
  else m.movies.forEach((mv, i) => {
    if (!isStr(mv.id)) errors.push(`movies[${i}].id missing`);
    if (!isStr(mv.title)) errors.push(`movies[${i}].title missing`);
    if (!isStr(mv.releaseDate) || !DATE_RE.test(mv.releaseDate)) errors.push(`movies[${i}].releaseDate must be YYYY-MM-DD`);
    if (mv.hype !== undefined && !(isNum(mv.hype) && mv.hype > 0)) errors.push(`movies[${i}].hype must be a positive number`);
  });
  if (!Array.isArray(m.theatres)) errors.push('theatres must be an array');
  else m.theatres.forEach((t, i) => {
    if (!isStr(t.id)) errors.push(`theatres[${i}].id missing`);
    if (!isStr(t.name)) errors.push(`theatres[${i}].name missing`);
    if (!isStr(t.chain)) errors.push(`theatres[${i}].chain missing`);
    if (!isNum(t.lat) || !isNum(t.lng)) errors.push(`theatres[${i}] needs numeric lat/lng`);
    if (t.linkOnly === true) {
      // Listed for completeness but never fetched: the chain does not allow automated access.
      if (!isHttpsUrl(t.url)) errors.push(`theatres[${i}].url must be an https URL for a link-only theatre`);
    } else if (!isStr(t.file)) errors.push(`theatres[${i}].file missing`);
  });
  return { ok: errors.length === 0, errors };
}
