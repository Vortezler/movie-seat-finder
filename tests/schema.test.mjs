import test from 'node:test';
import assert from 'node:assert/strict';
import { validateManifest, validateTheatreFile, validateShowtime } from '../src/core/schema.js';
import { generateMockData } from '../src/core/mock.js';

test('mock output validates, with and without seat maps', () => {
  for (const seatMaps of [false, true]) {
    const { manifest, theatreFiles } = generateMockData(new Date(2026, 11, 16, 12), { seatMaps });
    const m = validateManifest(manifest);
    assert.ok(m.ok, m.errors.join('; '));
    for (const f of Object.values(theatreFiles)) {
      const r = validateTheatreFile(f);
      assert.ok(r.ok, r.errors.slice(0, 3).join('; '));
    }
  }
});

test('rejects bad showtimes', () => {
  const good = {
    id: 'x', movieId: 'm', startsAt: '2026-12-18T19:30:00-05:00', format: 'Standard',
    bookingUrl: 'https://example.com/a', seatMap: null,
  };
  assert.deepEqual(validateShowtime(good), []);
  assert.ok(validateShowtime({ ...good, bookingUrl: 'http://example.com' }).length > 0);
  assert.ok(validateShowtime({ ...good, startsAt: '2026-12-18 19:30' }).length > 0);
  assert.ok(validateShowtime({ ...good, format: 'Hologram' }).length > 0);
  assert.deepEqual(validateShowtime({ ...good, seatsAvailable: 5, seatsTotal: 80 }), []);
  assert.ok(validateShowtime({ ...good, seatsAvailable: 90, seatsTotal: 80 }).length > 0);
  assert.ok(validateShowtime({ ...good, seatMap: { rows: [{ label: 'A', seats: [{ id: 'A1', col: 1, status: 'nope' }] }] } }).length > 0);
});

test('rejects bad manifests', () => {
  assert.equal(validateManifest(null).ok, false);
  assert.equal(validateManifest({ generatedAt: 'nope', movies: [], theatres: [] }).ok, false);
  const r = validateManifest({
    generatedAt: '2026-12-16T00:00:00Z',
    movies: [{ id: 'm', title: 'T', releaseDate: '12/18/2026' }],
    theatres: [{ id: 't', name: 'N', chain: 'C', lat: 1, lng: 2 }],
  });
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 2);
});

test('link-only theatres need an https url instead of a file', () => {
  const base = { generatedAt: '2026-12-16T00:00:00Z', movies: [] };
  const t = { id: 'r', name: 'Regal X', chain: 'Regal', lat: 1, lng: 2, linkOnly: true };
  assert.equal(validateManifest({ ...base, theatres: [{ ...t, url: 'https://example.com/x' }] }).ok, true);
  assert.equal(validateManifest({ ...base, theatres: [{ ...t, url: 'http://example.com/x' }] }).ok, false);
  assert.equal(validateManifest({ ...base, theatres: [t] }).ok, false);
});
