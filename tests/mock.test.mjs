import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMockData } from '../src/core/mock.js';
import { localDateString, addDays, dayNumber } from '../src/core/time.js';

const DAY = new Date(2026, 11, 16, 12);

test('same day gives identical output', () => {
  const a = generateMockData(DAY);
  const b = generateMockData(new Date(2026, 11, 16, 20));
  const shows = (d) => Object.fromEntries(Object.entries(d.theatreFiles).map(([k, f]) => [k, f.showtimes]));
  assert.deepEqual(shows(a), shows(b)); // fetchedAt is a real timestamp, so it is excluded
  assert.deepEqual(a.manifest.movies, b.manifest.movies);
});

test('a different day changes the showtimes', () => {
  const a = generateMockData(DAY).theatreFiles.mock_athens_12.showtimes.map((s) => s.startsAt);
  const b = generateMockData(new Date(2026, 11, 17, 12)).theatreFiles.mock_athens_12.showtimes.map((s) => s.startsAt);
  assert.notDeepEqual(a, b);
});

test('at least two movies release inside the -7..+21 day window; hype values present', () => {
  const { manifest } = generateMockData(DAY);
  const today = dayNumber(localDateString(DAY));
  const inWindow = manifest.movies.filter((m) => {
    const d = dayNumber(m.releaseDate) - today;
    return d >= -7 && d <= 21;
  });
  assert.ok(inWindow.length >= 2);
  assert.ok(manifest.movies.some((m) => m.hype === 1.3));
  assert.ok(manifest.movies.some((m) => m.hype === 0.65));
  assert.equal(manifest.movies.filter((m) => m.releaseDate === '2026-12-18').length, 2);
});

test('showtime shape: five per movie per day, previews evening-only, https links', () => {
  const { manifest, theatreFiles } = generateMockData(DAY);
  const f = theatreFiles.mock_athens_12;
  const m = manifest.movies[0];
  const perDay = f.showtimes.filter((s) => s.movieId === m.id && s.startsAt.startsWith('2026-12-20'));
  assert.equal(perDay.length, 5);
  const previews = f.showtimes.filter((s) => s.movieId === m.id && s.startsAt.startsWith(addDays(m.releaseDate, -1)));
  assert.ok(previews.length > 0);
  assert.ok(previews.every((s) => Number(s.startsAt.slice(11, 13)) >= 19));
  assert.ok(f.showtimes.every((s) => s.bookingUrl.startsWith('https://example.com/mock-booking')));
  assert.equal(new Set(f.showtimes.map((s) => s.id)).size, f.showtimes.length);
});

test('seatMaps option attaches realistic maps to the next few days', () => {
  const { theatreFiles } = generateMockData(DAY, { seatMaps: true });
  const withMaps = theatreFiles.mock_midtown.showtimes.filter((s) => s.seatMap);
  assert.ok(withMaps.length > 0);
  for (const s of withMaps.slice(0, 40)) {
    assert.ok(s.seatMap.rows.length >= 8 && s.seatMap.rows.length <= 16);
    const statuses = new Set(s.seatMap.rows.flatMap((r) => r.seats.map((x) => x.status)));
    assert.ok(statuses.has('available') && statuses.has('taken'));
    assert.ok(statuses.has('gap'));
  }
});
