import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONFIG, predictOccupancy, fitProbability, expectedQuality, qualityLabel, demandKeyForHype,
} from '../src/core/demand.js';

const RELEASE = '2026-12-18'; // a Friday
const at = (date, hhmm) => `${date}T${hhmm}:00-05:00`;

test('opening Saturday 8pm IMAX is busier than a Wednesday 3pm Standard showing (day 12)', () => {
  // The plan says "day 9", but day 9 after a Friday release is a Sunday; Wednesdays are days 5, 12, 19.
  const wedDate = '2026-12-30';
  assert.equal(new Date(`${wedDate}T12:00:00Z`).getUTCDay(), 3);
  const sat = predictOccupancy({ startsAt: at('2026-12-19', '20:00'), releaseDate: RELEASE, format: 'IMAX' });
  const wed = predictOccupancy({ startsAt: at(wedDate, '15:00'), releaseDate: RELEASE, format: 'Standard' });
  assert.ok(sat > wed, `${sat} should exceed ${wed}`);
});

test('occupancy never increases as the same weekday/time/format moves later', () => {
  for (const [hhmm, format] of [['20:00', 'IMAX'], ['15:00', 'Standard'], ['11:00', '3D']]) {
    const w0 = predictOccupancy({ startsAt: at('2026-12-19', hhmm), releaseDate: RELEASE, format });
    const w1 = predictOccupancy({ startsAt: at('2026-12-26', hhmm), releaseDate: RELEASE, format });
    const w2 = predictOccupancy({ startsAt: at('2027-01-02', hhmm), releaseDate: RELEASE, format });
    assert.ok(w0 >= w1 && w1 >= w2, `${hhmm}: ${w0} ${w1} ${w2}`);
  }
});

test('previews ignore day decay and weekday', () => {
  // Thursday before release vs Tuesday earlier: same hour and format, same occupancy.
  const thu = predictOccupancy({ startsAt: at('2026-12-17', '19:30'), releaseDate: RELEASE, format: 'Standard' });
  const tue = predictOccupancy({ startsAt: at('2026-12-15', '19:30'), releaseDate: RELEASE, format: 'Standard' });
  assert.equal(thu, tue);
  assert.ok(Math.abs(thu - 0.95 * 0.9 * 1.0 * 0.9) < 1e-9);
});

test('occupancy stays in 0.05..0.98 and rises with hype', () => {
  const low = predictOccupancy({ startsAt: at('2027-03-02', '11:00'), releaseDate: RELEASE, format: 'Standard', hype: 0.65 });
  assert.equal(low, CONFIG.occupancyMin);
  const high = predictOccupancy({ startsAt: at('2026-12-18', '20:00'), releaseDate: RELEASE, format: 'IMAX', hype: 1.3 });
  assert.equal(high, CONFIG.occupancyMax);
  const sample = { startsAt: at('2026-12-21', '18:00'), releaseDate: RELEASE, format: 'Standard' };
  const o13 = predictOccupancy({ ...sample, hype: 1.3 });
  const o10 = predictOccupancy({ ...sample, hype: 1.0 });
  const o065 = predictOccupancy({ ...sample, hype: 0.65 });
  assert.ok(o13 >= o10 && o10 >= o065 && o13 > o065);
  for (const o of [low, high, o13, o10, o065]) assert.ok(o >= 0.05 && o <= 0.98);
});

test('fitProbability falls as party grows and as the room fills', () => {
  assert.ok(fitProbability(0.5, 2) > fitProbability(0.5, 4));
  assert.ok(fitProbability(0.5, 4) > fitProbability(0.5, 8));
  assert.ok(fitProbability(0.3, 4) > fitProbability(0.5, 4));
  assert.ok(fitProbability(0.5, 4) > fitProbability(0.9, 4));
});

test('fitProbability matches the documented anchor points', () => {
  assert.ok(Math.abs(fitProbability(0.5, 4, 25) - 0.8) <= 0.02);
  assert.ok(fitProbability(0.95, 6) < 0.001);
  assert.ok(Math.abs(fitProbability(0.9, 4) - 0.003) < 0.002);
  assert.ok(Math.abs(fitProbability(0.5, 8) - 0.09) < 0.02);
});

test('expectedQuality drops with occupancy; labels hit the thresholds', () => {
  assert.ok(expectedQuality(0.1) > expectedQuality(0.5));
  assert.ok(expectedQuality(0.5) > expectedQuality(0.9));
  assert.equal(qualityLabel(0.7), 'Great');
  assert.equal(qualityLabel(0.6999), 'Good');
  assert.equal(qualityLabel(0.5), 'Good');
  assert.equal(qualityLabel(0.4999), 'Low');
});

test('demandKeyForHype snaps to the nearest level', () => {
  assert.equal(demandKeyForHype(1.3), 'blockbuster');
  assert.equal(demandKeyForHype(0.65), 'niche');
  assert.equal(demandKeyForHype(1.0), 'typical');
  assert.equal(demandKeyForHype(undefined), 'typical');
  assert.equal(demandKeyForHype(1.2), 'blockbuster');
});
