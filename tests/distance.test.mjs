import test from 'node:test';
import assert from 'node:assert/strict';
import { haversineMiles } from '../src/core/distance.js';

test('Athens GA to Atlanta GA is 60-70 miles', () => {
  const miles = haversineMiles(33.9519, -83.3576, 33.749, -84.388);
  assert.ok(miles >= 60 && miles <= 70, `got ${miles}`);
});

test('same point is zero', () => {
  assert.equal(haversineMiles(33.9519, -83.3576, 33.9519, -83.3576), 0);
});
