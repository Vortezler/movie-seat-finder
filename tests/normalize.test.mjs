import test from 'node:test';
import assert from 'node:assert/strict';
import {
  utcToLocalIso, mapFormat, parseRuntime, normRating, parseLongDate, parseRobots, isAllowed, looksBlocked,
  canonicalMovieId, filterValidShowtimes, todayIn,
} from '../scripts/scrape/normalize.mjs';

test('utcToLocalIso writes the theatre clock with the right DST offset', () => {
  assert.equal(utcToLocalIso('2026-12-17T03:15:00.000Z', 'America/New_York'), '2026-12-16T22:15:00-05:00');
  assert.equal(utcToLocalIso('2026-07-04T23:30:00Z', 'America/New_York'), '2026-07-04T19:30:00-04:00');
  assert.equal(utcToLocalIso('2026-12-17T03:15:00Z', 'America/Los_Angeles'), '2026-12-16T19:15:00-08:00');
});

test('mapFormat covers the chains\' labels and defaults to Standard', () => {
  assert.equal(mapFormat('IMAX with Laser at AMC'), 'IMAX');
  assert.equal(mapFormat('Dolby Cinema at AMC'), 'Dolby');
  assert.equal(mapFormat('RealD 3D'), '3D');
  assert.equal(mapFormat('XD XD Luxury Lounger D-Box', ['Cinemark XD']), 'PLF');
  assert.equal(mapFormat('Prime at AMC'), 'PLF');
  assert.equal(mapFormat('Laser at AMC', ['Reserved Seating']), 'Standard');
  assert.equal(mapFormat('Standard Format Luxury Lounger'), 'Standard');
  assert.equal(mapFormat(), 'Standard');
});

test('runtime, rating and long-date parsing', () => {
  assert.equal(parseRuntime('1 HR 45 MIN'), 105);
  assert.equal(parseRuntime('2 hr 5 min'), 125);
  assert.equal(parseRuntime('nonsense'), undefined);
  assert.equal(normRating('PG13'), 'PG-13');
  assert.equal(normRating('R'), 'R');
  assert.equal(parseLongDate('Released December 11, 2026'), '2026-12-11');
  assert.equal(parseLongDate('soon'), null);
});

test('robots parsing honours groups, longest match and crawl delay', () => {
  const rules = parseRobots(`User-agent: *\nDisallow: /tickets/\nUser-agent: *\nDisallow: /TicketSeatMap\nUser-agent: *\nCrawl-delay: 10\n`);
  assert.equal(rules.crawlDelay, 10);
  assert.equal(isAllowed('/theatres/ga-x/y', rules), true);
  assert.equal(isAllowed('/TicketSeatMap/?a=1', rules), false);
  assert.equal(isAllowed('/ticketseatmap/', rules), false);
  const withAllow = parseRobots('User-agent: *\nDisallow: /a/\nAllow: /a/b');
  assert.equal(isAllowed('/a/b/c', withAllow), true);
  assert.equal(isAllowed('/a/x', withAllow), false);
  const other = parseRobots('User-agent: somebot\nDisallow: /');
  assert.equal(isAllowed('/anything', other), true);
});

test('block detection recognises walls and queues but not normal pages', () => {
  assert.equal(looksBlocked('Sorry, you have been blocked'), true);
  assert.equal(looksBlocked('Attention Required! | Cloudflare'), true);
  assert.equal(looksBlocked('ok', 'https://queue.example.com/?c=x'), true);
  assert.equal(looksBlocked('Showtimes for Orbit Heist at AMC Phipps Plaza 14'), false);
});

test('canonical ids are stable across chains and showtime filtering drops bad rows', () => {
  assert.equal(canonicalMovieId('Focker In-Law', '2026-11-25'), canonicalMovieId('FOCKER IN LAW', '2026-11-25'));
  const good = { id: 'a', movieId: 'm', startsAt: '2026-12-18T19:30:00-05:00', format: 'Standard', bookingUrl: 'https://example.com/x', seatMap: null };
  const { showtimes, rejected } = filterValidShowtimes([good, { ...good, id: 'b', bookingUrl: 'http://nope' }, { ...good }]);
  assert.equal(showtimes.length, 1);
  assert.equal(rejected.length, 1);
});

test('todayIn returns a calendar date in the zone', () => {
  assert.equal(todayIn('America/New_York', new Date('2026-12-17T03:00:00Z')), '2026-12-16');
});
