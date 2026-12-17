import {
  CONFIG, predictOccupancy, predictParts, fitProbability, expectedQuality, qualityLabel,
} from './demand.js';
import { bestBlock, occupancy as seatOccupancy } from './seats.js';
import { parseLocal, dayNumber, epochOf, formatClock, WEEKDAYS } from './time.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/**
 * Score one showing.
 * @param showtime  schema showtime
 * @param movie     { releaseDate, hype? }
 * @param theatre   unused by the maths today; kept so callers don't change when it matters
 * @param params    { partySize, windowDays, slider (0..1), demandMult? }
 *                  demandMult overrides the movie's own hype (the UI selector).
 */
export function evaluateShowing(showtime, movie, theatre, params) {
  const { partySize, windowDays, slider } = params;
  const hype = params.demandMult ?? movie.hype ?? 1;
  const local = parseLocal(showtime.startsAt);
  const d = local.dayNum - dayNumber(movie.releaseDate);
  const preview = d < 0;

  // Earliness: previews are the very soonest; after the window it bottoms out at 0.
  const hoursSinceRelease = d * 24 + local.hour;
  const E = preview ? 1 : clamp(1 - hoursSinceRelease / (windowDays * 24), 0, 1);

  let occ, pFit, Q, confidence, block = null;
  if (showtime.seatMap) {
    confidence = 'verified';
    occ = seatOccupancy(showtime.seatMap);
    block = bestBlock(showtime.seatMap, partySize);
    pFit = block ? 1 : 0;
    Q = block ? block.Q : expectedQuality(occ);
  } else if (showtime.seatsTotal > 0) {
    // The chain reports how many seats are left (not where), so occupancy is real but adjacency is still modelled.
    confidence = 'counted';
    occ = clamp(1 - showtime.seatsAvailable / showtime.seatsTotal, 0, 1);
    pFit = fitProbability(occ, partySize);
    Q = expectedQuality(occ);
  } else {
    confidence = 'estimate';
    occ = predictOccupancy({
      startsAt: showtime.startsAt, releaseDate: movie.releaseDate, format: showtime.format, hype,
    });
    pFit = fitProbability(occ, partySize);
    Q = expectedQuality(occ);
  }

  const base = (1 - slider) * E + slider * Q;
  const score = 100 * base * Math.sqrt(pFit);
  const result = {
    occ, pFit, Q, E, score, confidence, qualityLabel: qualityLabel(Q), d, preview,
  };
  if (block) result.block = block;
  result.why = explain(showtime, movie, result, hype);
  return result;
}

function explain(showtime, movie, r, hype) {
  const local = parseLocal(showtime.startsAt);
  const pct = Math.round(r.occ * 100);
  const when = `${WEEKDAYS[local.dow]} ${formatClock(showtime.startsAt)}`;
  if (r.confidence === 'verified') {
    const where = r.block
      ? `best ${r.block.seatIds.length}-seat block ${r.block.seatIds[0]} to ${r.block.seatIds.at(-1)}`
      : 'no block that size left';
    return `${when}: real seat map is ${pct}% sold, ${where}.`;
  }
  if (r.confidence === 'counted') {
    return `${when}: the theatre reports ${showtime.seatsAvailable} of ${showtime.seatsTotal} seats open (${pct}% sold). Whether ${'your group'} sits together is estimated from that count.`;
  }
  const parts = predictParts({
    startsAt: showtime.startsAt, releaseDate: movie.releaseDate, format: showtime.format, hype,
  });
  const stage = r.preview ? 'early-access preview' : `day ${r.d} after release`;
  const fmt = showtime.format && showtime.format !== 'Standard' ? `, ${showtime.format}` : '';
  return `${when}${fmt}, ${stage} → predicted ${pct}% full (day ${r.preview ? 'n/a' : parts.dayDecay.toFixed(2)}, hour ${parts.timeF.toFixed(2)}, format ${parts.formatF.toFixed(2)}).`;
}

/**
 * Evaluate, filter and sort a pool of showings.
 * @param items  [{ showtime, movie, theatre, distance? }]
 * @param params evaluateShowing params plus { minFit (0..1), now? (epoch ms) }
 * @returns {{ main: Item[], lowerOdds: Item[] }} each item gains `.eval`
 */
export function rankShowings(items, params) {
  const now = params.now ?? Date.now();
  const minFit = params.minFit ?? 0;
  const evaluated = [];
  for (const item of items) {
    const startsMs = epochOf(item.showtime.startsAt);
    if (!(startsMs > now)) continue; // already started
    evaluated.push({
      ...item,
      startsMs,
      eval: evaluateShowing(item.showtime, item.movie, item.theatre, params),
    });
  }
  const cmp = (a, b) =>
    b.eval.score - a.eval.score ||
    a.startsMs - b.startsMs ||
    (a.distance ?? 0) - (b.distance ?? 0);
  evaluated.sort(cmp);
  return {
    main: evaluated.filter((x) => x.eval.pFit >= minFit),
    lowerOdds: evaluated.filter((x) => x.eval.pFit < minFit),
  };
}
