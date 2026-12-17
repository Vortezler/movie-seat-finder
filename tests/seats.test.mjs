import test from 'node:test';
import assert from 'node:assert/strict';
import { findBlocks, seatQuality, bestBlock, occupancy, blockQuality } from '../src/core/seats.js';

const mapOf = (...rows) => ({
  rows: rows.map((statuses, r) => ({
    label: String.fromCharCode(65 + r),
    seats: statuses.map((status, i) => ({ id: `${String.fromCharCode(65 + r)}${i + 1}`, col: i + 1, status })),
  })),
});
const A = 'available', T = 'taken', G = 'gap', W = 'wheelchair', C = 'companion';

test('blocks respect taken seats', () => {
  const m = mapOf([A, A, A, T, A, A]);
  const three = findBlocks(m, 3);
  assert.equal(three.length, 1);
  assert.deepEqual([three[0].startCol, three[0].endCol], [1, 3]);
  const two = findBlocks(m, 2).map((b) => [b.startCol, b.endCol]);
  assert.deepEqual(two, [[1, 2], [2, 3], [5, 6]]);
});

test('a gap breaks adjacency, even when the seat entries are omitted', () => {
  assert.equal(findBlocks(mapOf([A, G, A]), 2).length, 0);
  const omitted = { rows: [{ label: 'A', seats: [{ id: 'A1', col: 1, status: A }, { id: 'A2', col: 3, status: A }] }] };
  assert.equal(findBlocks(omitted, 2).length, 0);
});

test('wheelchair and companion seats are never in blocks', () => {
  const m = mapOf([W, C, A, A]);
  const blocks = findBlocks(m, 2);
  assert.equal(blocks.length, 1);
  assert.deepEqual(blocks[0].seatIds, ['A3', 'A4']);
});

test('n=1 returns every available seat; n above the longest run returns none', () => {
  const m = mapOf([A, T, A, A], [T, A, G, A]);
  assert.equal(findBlocks(m, 1).length, 5);
  assert.equal(findBlocks(m, 3).length, 0);
});

test('centre seat ~60% back beats front-corner and back-corner seats', () => {
  const row = Array(11).fill(A);
  const m = mapOf(...Array.from({ length: 10 }, () => row));
  const centre = seatQuality(m, 5, m.rows[5].seats[5]);
  const frontCorner = seatQuality(m, 0, m.rows[0].seats[0]);
  const backCorner = seatQuality(m, 9, m.rows[9].seats[10]);
  assert.ok(centre > frontCorner);
  assert.ok(centre > backCorner);
});

test('bestBlock is deterministic and picks the highest quality block', () => {
  const row = Array(10).fill(A);
  const m = mapOf(...Array.from({ length: 10 }, () => row));
  const first = bestBlock(m, 4);
  const second = bestBlock(m, 4);
  assert.deepEqual(first, second);
  assert.equal(first.seatIds.length, 4);
  for (const b of findBlocks(m, 4)) assert.ok(blockQuality(m, b) <= first.Q + 1e-12);
  assert.equal(bestBlock(mapOf([T, T]), 2), null);
});

test('occupancy ignores gaps and accessible seats', () => {
  const m = mapOf([T, T, A, A, G, W, C]);
  assert.equal(occupancy(m), 0.5);
});
