// Shared scraper helpers. Pure functions only (no Playwright import) so tests can load them.
import { validateShowtime } from '../../src/core/schema.js';

export class BlockedError extends Error {
  constructor(message) { super(message); this.name = 'BlockedError'; }
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const jitter = (base) => base + Math.floor(Math.random() * 1000);

export const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-');
export const normTitle = (s) => String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();

/** Canonical id shared across chains: the same film at AMC and Cinemark maps to one movie. */
export const canonicalMovieId = (title, releaseDate) => `m_${slugify(normTitle(title))}_${releaseDate.replace(/-/g, '')}`;

/** Map chain labels to Standard | IMAX | Dolby | 3D | PLF. Anything unrecognised is Standard. */
export function mapFormat(...labels) {
  const text = labels.flat().filter(Boolean).join(' | ').toLowerCase();
  if (/imax/.test(text)) return 'IMAX';
  if (/dolby/.test(text)) return 'Dolby';
  if (/\b3d\b/.test(text)) return '3D';
  if (/\bxd\b|screenx|4dx|\bprime\b|\bplf\b|\brpx\b|superscreen/.test(text)) return 'PLF';
  return 'Standard';
}

/** "1 HR 45 MIN" or "2 hr 5 min" -> minutes. */
export function parseRuntime(text) {
  const m = /(?:(\d+)\s*h(?:ou)?rs?)?\s*(?:(\d+)\s*min)?/i.exec(String(text ?? ''));
  if (!m || (!m[1] && !m[2])) return undefined;
  return Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
}

/** "PG13" -> "PG-13". */
export function normRating(text) {
  const t = String(text ?? '').trim().toUpperCase();
  if (t === 'PG13') return 'PG-13';
  if (t === 'NC17') return 'NC-17';
  return t || undefined;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
/** "December 11, 2026" -> "2026-12-11". */
export function parseLongDate(text) {
  const m = /([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/.exec(String(text ?? ''));
  if (!m) return null;
  const mo = MONTHS.indexOf(m[1].toLowerCase());
  if (mo < 0) return null;
  return `${m[3]}-${String(mo + 1).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`;
}

/** Calendar date (YYYY-MM-DD) "now" in an IANA zone. */
export function todayIn(tz, now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** UTC ISO instant -> ISO string written in `tz` with its UTC offset, e.g. 2026-12-18T19:30:00-05:00. */
export function utcToLocalIso(utcIso, tz) {
  const ms = Date.parse(utcIso);
  if (Number.isNaN(ms)) throw new Error(`Bad instant: ${utcIso}`);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  const offMin = Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
  const sign = offMin < 0 ? '-' : '+';
  const abs = Math.abs(offMin);
  const off = `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${off}`;
}

/** Detect bot walls / queues / blocks so an adapter can stop. We never try to get past one. */
const BLOCK_RE = /queue-it|queue\.[a-z]+\.com|waiting room|captcha|are you a robot|verify you are (?:a )?human|access denied|you have been blocked|attention required|unusual traffic|request blocked|temporarily blocked/i;

/** Returns the matched bot-wall phrase (truthy) or null. */
export function blockReason(text = '', url = '') {
  return `${url}\n${text}`.slice(0, 20000).match(BLOCK_RE)?.[0] ?? null;
}

export function looksBlocked(text = '', url = '') {
  return blockReason(text, url) !== null;
}

/** Parse robots.txt into the Disallow rules that apply to `*` (and our UA token, if listed). */
export function parseRobots(text, uaToken = 'seat-finder') {
  const rules = { disallow: [], allow: [], crawlDelay: 0 };
  let agents = [];
  let hadRule = false;
  let applies = false;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').replace(/^\uFEFF/, '').trim();
    const idx = line.indexOf(':');
    if (!line || idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === 'user-agent') {
      if (hadRule) { agents = []; hadRule = false; } // a User-agent after rules starts a new group
      agents.push(value.toLowerCase());
      applies = agents.some((a) => a === '*' || a.includes(uaToken));
      continue;
    }
    hadRule = true;
    if (!applies) continue;
    if (key === 'disallow' && value) rules.disallow.push(value);
    else if (key === 'allow' && value) rules.allow.push(value);
    else if (key === 'crawl-delay') rules.crawlDelay = Math.max(rules.crawlDelay, Number(value) || 0);
  }
  return rules;
}

/** Longest-match wins, Allow beats Disallow on ties (standard robots semantics, case-insensitive paths). */
export function isAllowed(path, rules) {
  const p = path.toLowerCase();
  const longest = (list) => list.filter((r) => p.startsWith(r.toLowerCase())).reduce((a, r) => Math.max(a, r.length), -1);
  return longest(rules.allow) >= longest(rules.disallow);
}

/**
 * Validate showtimes one by one so a single bad row does not sink a whole theatre.
 * Returns { showtimes, rejected: [{id, errors}] }.
 */
export function filterValidShowtimes(showtimes) {
  const ok = [];
  const rejected = [];
  const seen = new Set();
  for (const s of showtimes) {
    const errors = validateShowtime(s);
    if (errors.length) { rejected.push({ id: s.id, errors }); continue; }
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    ok.push(s);
  }
  return { showtimes: ok, rejected };
}
