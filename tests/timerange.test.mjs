import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLocal, inTimeRange, minutesOf } from '../src/core/time.js';

const at = (hhmm) => parseLocal(`2026-12-18T${hhmm}:00-05:00`);

test('minutesOf parses time-input values', () => {
  assert.equal(minutesOf('00:00'), 0);
  assert.equal(minutesOf('19:30'), 1170);
  assert.equal(minutesOf(''), null);
  assert.equal(minutesOf(undefined), null);
});

test('blank range shows everything', () => {
  assert.equal(inTimeRange(at('02:20'), '', ''), true);
});

test('a same-day range includes both ends and nothing outside', () => {
  assert.equal(inTimeRange(at('17:00'), '17:00', '22:00'), true);
  assert.equal(inTimeRange(at('22:00'), '17:00', '22:00'), true);
  assert.equal(inTimeRange(at('16:59'), '17:00', '22:00'), false);
  assert.equal(inTimeRange(at('02:20'), '17:00', '22:00'), false);
});

test('one-sided ranges', () => {
  assert.equal(inTimeRange(at('12:00'), '18:00', ''), false);
  assert.equal(inTimeRange(at('19:10'), '18:00', ''), true);
  assert.equal(inTimeRange(at('12:00'), '', '15:00'), true);
  assert.equal(inTimeRange(at('15:01'), '', '15:00'), false);
});

test('earliest later than latest means overnight', () => {
  assert.equal(inTimeRange(at('23:30'), '22:00', '02:00'), true);
  assert.equal(inTimeRange(at('01:15'), '22:00', '02:00'), true);
  assert.equal(inTimeRange(at('14:00'), '22:00', '02:00'), false);
});
