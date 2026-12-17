import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateShowing, rankShowings } from '../src/core/scoring.js';
import { generateMockData } from '../src/core/mock.js';
import { parseLocal } from '../src/core/time.js';

const NOW = Date.parse('2026-12-16T12:00:00-05:00');
const movie = { id: 'm1', releaseDate: '2026-12-18', hype: 1 };
const theatre = { id: 't1' };
const show = (id, startsAt, format = 'Standard', extra = {}) => ({
  id, movieId: 'm1', startsAt, format, bookingUrl: 'https://example.com/x', seatMap: null, ...extra,
});
const base = { partySize: 1, windowDays: 7, slider: 0.5, minFit: 0, now: NOW };

const early = show('early', '2026-12-18T14:00:00-05:00'); // busy but early
const late = show('late', '2026-12-22T14:00:00-05:00'); // quiet but later
const pool = (...s) => s.map((showtime) => ({ showtime, movie, theatre, distance: 0 }));

test('slider 0 prefers the earlier showing, slider 1 the better seats', () => {
  const soon = rankShowings(pool(early, late), { ...base, slider: 0 }).main;
  assert.equal(soon[0].showtime.id, 'early');
  const seats = rankShowings(pool(early, late), { ...base, slider: 1 }).main;
  assert.equal(seats[0].showtime.id, 'late');
});

test('showings under minFit move to lowerOdds', () => {
  const party = { ...base, partySize: 10, minFit: 0.5 };
  const packed = show('packed', '2026-12-18T20:00:00-05:00', 'IMAX');
  const { main, lowerOdds } = rankShowings(pool(packed), party);
  assert.equal(main.length, 0);
  assert.equal(lowerOdds.length, 1);
  assert.ok(lowerOdds[0].eval.pFit < 0.5);
});

test('verified path uses the seat map; estimate path does not', () => {
  const seatMap = {
    rows: Array.from({ length: 8 }, (_, r) => ({
      label: String.fromCharCode(65 + r),
      seats: Array.from({ length: 10 }, (_, c) => ({ id: `${String.fromCharCode(65 + r)}${c + 1}`, col: c + 1, status: 'available' })),
    })),
  };
  const verified = evaluateShowing(show('v', '2026-12-19T19:00:00-05:00', 'Standard', { seatMap }), movie, theatre, { ...base, partySize: 4 });
  assert.equal(verified.confidence, 'verified');
  assert.equal(verified.pFit, 1);
  assert.equal(verified.block.seatIds.length, 4);
  const full = structuredClone(seatMap);
  full.rows.forEach((r) => r.seats.forEach((s) => { s.status = 'taken'; }));
  const none = evaluateShowing(show('n', '2026-12-19T19:00:00-05:00', 'Standard', { seatMap: full }), movie, theatre, { ...base, partySize: 4 });
  assert.equal(none.pFit, 0);
  assert.equal(none.block, undefined);
  const est = evaluateShowing(early, movie, theatre, base);
  assert.equal(est.confidence, 'estimate');
  assert.ok(est.pFit > 0 && est.pFit < 1);
});

test('real seat counts give a "counted" evaluation', () => {
  const counted = evaluateShowing(show('c', '2026-12-19T19:00:00-05:00', 'Standard', { seatsAvailable: 20, seatsTotal: 100 }), movie, theatre, { ...base, partySize: 2 });
  assert.equal(counted.confidence, 'counted');
  assert.ok(Math.abs(counted.occ - 0.8) < 1e-9);
  assert.ok(counted.pFit > 0 && counted.pFit < 1);
  const soldOut = evaluateShowing(show('s', '2026-12-19T19:00:00-05:00', 'Standard', { seatsAvailable: 0, seatsTotal: 100 }), movie, theatre, base);
  assert.equal(soldOut.pFit, 0);
});

test('previews get E=1; showings after the window get E=0', () => {
  const preview = evaluateShowing(show('p', '2026-12-17T19:30:00-05:00'), movie, theatre, base);
  assert.equal(preview.E, 1);
  const after = evaluateShowing(show('a', '2026-12-30T12:00:00-05:00'), movie, theatre, { ...base, windowDays: 3 });
  assert.equal(after.E, 0);
});

test('ties break on earlier start, then shorter distance; started showings drop out', () => {
  const mapFor = (n) => ({
    rows: Array.from({ length: 6 }, (_, r) => ({
      label: String.fromCharCode(65 + r),
      seats: Array.from({ length: n }, (_, c) => ({ id: `${String.fromCharCode(65 + r)}${c + 1}`, col: c + 1, status: 'available' })),
    })),
  });
  const mk = (id, startsAt) => show(id, startsAt, 'Standard', { seatMap: mapFor(8) });
  const p = { ...base, partySize: 2, slider: 1 }; // seat quality only, so identical maps tie
  const items = [
    { showtime: mk('b', '2026-12-19T19:00:00-05:00'), movie, theatre, distance: 9 },
    { showtime: mk('a-far', '2026-12-19T15:00:00-05:00'), movie, theatre, distance: 9 },
    { showtime: mk('a-near', '2026-12-19T15:00:00-05:00'), movie, theatre, distance: 2 },
    { showtime: mk('gone', '2026-12-16T09:00:00-05:00'), movie, theatre, distance: 0 },
  ];
  const ids = rankShowings(items, p).main.map((x) => x.showtime.id);
  assert.deepEqual(ids, ['a-near', 'a-far', 'b']);
});

test('sanity: party of 8 does not top out on a first-weekend prime-time slot', () => {
  const { manifest, theatreFiles } = generateMockData(new Date(2026, 11, 16, 12));
  const orbit = manifest.movies.find((m) => m.id === 'm_orbit_heist');
  const items = theatreFiles.mock_athens_12.showtimes
    .filter((s) => s.movieId === orbit.id)
    .map((showtime) => ({ showtime, movie: orbit, theatre: {}, distance: 0 }));
  const { main } = rankShowings(items, {
    partySize: 8, windowDays: 7, slider: 0.5, minFit: 0.5, demandMult: 1.0, now: NOW,
  });
  assert.ok(main.length > 0);
  const top = parseLocal(main[0].showtime.startsAt);
  const firstWeekend = top.dow === 5 || top.dow === 6 || top.dow === 0;
  const primeTime = top.hour >= 19 && top.hour < 22;
  assert.ok(!(firstWeekend && primeTime), `top result was ${main[0].showtime.startsAt}`);
  assert.ok(main[0].eval.pFit >= 0.5);
});
