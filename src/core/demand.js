// Heuristic crowd model. No free source of historical per-theatre occupancy exists,
// so every number here is a tunable guess. Change CONFIG, not the formulas.
import { parseLocal, dayNumber } from './time.js';

export const CONFIG = {
  /** dayDecay = exp(-d / dayDecayDays): how fast demand fades after release day. */
  dayDecayDays: 6,
  /** Day-of-week demand, keyed by getUTCDay() (0 = Sunday). */
  dowFactor: { 0: 0.85, 1: 0.5, 2: 0.55, 3: 0.5, 4: 0.6, 5: 1.0, 6: 1.1 },
  /** [exclusive upper hour, factor] pairs. Hours past the last bound use timeFactorLate... */
  timeFactorWeekend: [[14, 0.7], [17, 0.85], [19, 0.9], [22, 1.0]],
  timeFactorWeekday: [[14, 0.55], [17, 0.7], [19, 0.9], [22, 1.0]],
  /** ...which is this (22:00 and later). */
  timeFactorLate: 0.75,
  /** Friday counts as "weekend" from this hour. */
  fridayWeekendFromHour: 17,
  formatFactor: { IMAX: 1.25, Dolby: 1.2, PLF: 1.15, '3D': 1.0, Standard: 0.9 },
  /** Early-access showings before release: flat base, ignores day decay and weekday. */
  previewBase: 0.9,
  /** predictOccupancy = clamp(occupancyScale * index, occupancyMin, occupancyMax). */
  occupancyScale: 0.95,
  occupancyMin: 0.05,
  occupancyMax: 0.98,
  /** Roughly how many viable side-by-side windows a typical auditorium has. */
  candidateWindows: 25,
  /** Expected seat quality = qualityBase * (1 - qualitySlope * occupancy). */
  qualityBase: 0.9,
  qualitySlope: 0.6,
  qualityGreatAt: 0.7,
  qualityGoodAt: 0.5,
  /** Demand-level selector multipliers. */
  demandLevels: { niche: 0.65, typical: 1.0, blockbuster: 1.3 },
};

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export function isWeekendSlot(dow, hour, cfg = CONFIG) {
  if (dow === 6 || dow === 0) return true;
  return dow === 5 && hour >= cfg.fridayWeekendFromHour;
}

export function timeFactor(dow, hour, cfg = CONFIG) {
  const table = isWeekendSlot(dow, hour, cfg) ? cfg.timeFactorWeekend : cfg.timeFactorWeekday;
  for (const [bound, factor] of table) if (hour < bound) return factor;
  return cfg.timeFactorLate;
}

/**
 * Every intermediate of the model, so the UI can explain a prediction.
 * @param {{startsAt:string, releaseDate:string, format?:string, hype?:number}} s
 */
export function predictParts({ startsAt, releaseDate, format = 'Standard', hype = 1 }, cfg = CONFIG) {
  const local = parseLocal(startsAt);
  const d = local.dayNum - dayNumber(releaseDate);
  const preview = d < 0;
  const timeF = timeFactor(local.dow, local.hour, cfg);
  const formatF = cfg.formatFactor[format] ?? cfg.formatFactor.Standard;
  let index, dayDecay = null, dowF = null;
  if (preview) {
    index = hype * cfg.previewBase * timeF * formatF;
  } else {
    dayDecay = Math.exp(-d / cfg.dayDecayDays);
    dowF = cfg.dowFactor[local.dow];
    index = hype * dayDecay * dowF * timeF * formatF;
  }
  return { d, preview, dayDecay, dowF, timeF, formatF, hype, index, local };
}

export function predictOccupancy(input, cfg = CONFIG) {
  const { index } = predictParts(input, cfg);
  return clamp(cfg.occupancyScale * index, cfg.occupancyMin, cfg.occupancyMax);
}

/** Chance n adjacent seats are still free: 1 - (1 - free^n)^W. */
export function fitProbability(occ, n, windows = CONFIG.candidateWindows) {
  const free = 1 - clamp(occ, 0, 1);
  return 1 - Math.pow(1 - Math.pow(free, n), windows);
}

/** Best seats sell first, so expected quality drops as the room fills. */
export function expectedQuality(occ, cfg = CONFIG) {
  return cfg.qualityBase * (1 - cfg.qualitySlope * occ);
}

export function qualityLabel(q, cfg = CONFIG) {
  if (q >= cfg.qualityGreatAt) return 'Great';
  if (q >= cfg.qualityGoodAt) return 'Good';
  return 'Low';
}

/** Map a movie's manifest `hype` onto the nearest demand-level key. */
export function demandKeyForHype(hype = 1, cfg = CONFIG) {
  let best = 'typical';
  let gap = Infinity;
  for (const [key, mult] of Object.entries(cfg.demandLevels)) {
    const g = Math.abs(mult - hype);
    if (g < gap) { gap = g; best = key; }
  }
  return best;
}
