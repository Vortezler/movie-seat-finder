// Real seat-map logic. Used only when a showtime carries a `seatMap`.
// rows[] run front (screen) to back; seats[].col is the physical column position.

const AVAILABLE = 'available';
const gauss = (x, mu, sigma) => Math.exp(-((x - mu) ** 2) / (2 * sigma ** 2));

const byCol = (a, b) => a.col - b.col;

/** Every window of `n` adjacent, available seats in one row. */
export function findBlocks(seatMap, n) {
  const blocks = [];
  if (!seatMap || !Array.isArray(seatMap.rows) || !(n >= 1)) return blocks;
  seatMap.rows.forEach((row, rowIndex) => {
    const seats = [...row.seats].sort(byCol);
    for (let i = 0; i + n <= seats.length; i++) {
      let ok = true;
      for (let j = 0; j < n && ok; j++) {
        const s = seats[i + j];
        if (s.status !== AVAILABLE) ok = false;
        else if (j > 0 && s.col !== seats[i + j - 1].col + 1) ok = false;
      }
      if (!ok) continue;
      const win = seats.slice(i, i + n);
      blocks.push({
        rowIndex,
        rowLabel: row.label,
        startCol: win[0].col,
        endCol: win[n - 1].col,
        seatIds: win.map((s) => s.id),
        seats: win,
      });
    }
  });
  return blocks;
}

/** 0..1, peaks about 60% of the way back from the screen. */
export function rowQuality(rowIndex, rowCount) {
  const d = (rowIndex + 0.5) / rowCount;
  return gauss(d, 0.6, 0.18);
}

/** 0..1, peaks at the row's centre (gaps ignored when finding the centre). */
export function colQuality(col, row) {
  const cols = row.seats.filter((s) => s.status !== 'gap').map((s) => s.col);
  if (cols.length === 0) return 0;
  const lo = Math.min(...cols);
  const hi = Math.max(...cols);
  const centre = (lo + hi) / 2;
  const half = (hi - lo) / 2 || 1;
  return gauss((col - centre) / half, 0, 0.45);
}

export function seatQuality(seatMap, rowIndex, seat) {
  const row = seatMap.rows[rowIndex];
  return 0.65 * rowQuality(rowIndex, seatMap.rows.length) + 0.35 * colQuality(seat.col, row);
}

export function blockQuality(seatMap, block) {
  const sum = block.seats.reduce((acc, s) => acc + seatQuality(seatMap, block.rowIndex, s), 0);
  return sum / block.seats.length;
}

/** Highest-quality block; ties go to the earliest row, then the lowest column. */
export function bestBlock(seatMap, n) {
  let best = null;
  for (const block of findBlocks(seatMap, n)) {
    const Q = blockQuality(seatMap, block);
    if (!best || Q > best.Q) best = { ...block, Q };
  }
  return best;
}

/** taken / (taken + available). Wheelchair, companion and gaps don't count. */
export function occupancy(seatMap) {
  let taken = 0;
  let available = 0;
  for (const row of seatMap.rows) {
    for (const s of row.seats) {
      if (s.status === 'taken') taken++;
      else if (s.status === AVAILABLE) available++;
    }
  }
  const total = taken + available;
  return total === 0 ? 1 : taken / total;
}
