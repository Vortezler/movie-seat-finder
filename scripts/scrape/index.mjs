// Orchestrator: scrape showtimes + booking links for the seeded theatres and write data/live/*.
// Env: ONLY=<theatre ids or chain names, comma separated>  DAYS=<days ahead, default 10>  HEADED=1 (show the browser)
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { validateManifest, validateTheatreFile } from '../../src/core/schema.js';
import { dayNumber, addDays } from '../../src/core/time.js';
import { makeChainContext } from './browse.mjs';
import {
  BlockedError, canonicalMovieId, filterValidShowtimes, looksBlocked, parseRobots, sleep, todayIn,
} from './normalize.mjs';
import * as amc from './adapters/amc.mjs';
import * as cinemark from './adapters/cinemark.mjs';
import * as regal from './adapters/regal.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DATA = path.join(ROOT, 'data', 'live');
const ADAPTERS = { AMC: amc, Cinemark: cinemark, Regal: regal };
const DAYS = Number(process.env.DAYS) > 0 ? Number(process.env.DAYS) : 10;
const ONLY = (process.env.ONLY ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function readJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; }
}

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`)), ms); }),
  ]).finally(() => clearTimeout(timer));
}

async function readRobots(page, origin) {
  try {
    await page.goto(`${origin}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const text = await page.evaluate(() => document.body?.innerText ?? '');
    if (looksBlocked(text, page.url())) throw new BlockedError(`robots.txt request hit a bot wall at ${page.url()}`);
    if (!/user-agent/i.test(text)) { log(`  robots.txt unreadable for ${origin}; continuing with polite defaults`); return null; }
    return parseRobots(text);
  } catch (err) {
    if (err instanceof BlockedError) throw err;
    log(`  robots.txt fetch failed for ${origin} (${err.message.split('\n')[0]}); continuing with polite defaults`);
    return null;
  }
}

async function main() {
  await fs.mkdir(path.join(DATA, 'theatres'), { recursive: true });
  const seed = await readJson(path.join(__dirnameOf(import.meta.url), 'theatres.json'), []);
  const previous = await readJson(path.join(DATA, 'manifest.json'), { movies: [], theatres: [] });
  const wanted = seed.filter((t) => !ONLY.length || ONLY.includes(t.id.toLowerCase()) || ONLY.includes(t.chain.toLowerCase()));

  const today = todayIn('America/New_York');
  const windowStart = dayNumber(addDays(today, -7));
  const windowEnd = dayNumber(addDays(today, 21));
  const inWindow = (date) => { const d = dayNumber(date); return d >= windowStart && d <= windowEnd; };

  const status = new Map(); // theatreId -> { ok, fetchedAt?, error? }
  const catalog = new Map();
  const notes = {};
  let successes = 0;

  const browser = await chromium.launch({ headless: process.env.HEADED !== '1' });
  const context = await browser.newContext({
    userAgent: USER_AGENT, locale: 'en-US', timezoneId: 'America/New_York', viewport: { width: 1366, height: 900 },
  });
  const page = await context.newPage();

  try {
    for (const chain of [...new Set(wanted.map((t) => t.chain))]) {
      const adapter = ADAPTERS[chain];
      const theatres = wanted.filter((t) => t.chain === chain && !t.disabled);
      if (!adapter) { log(`${chain}: no adapter, skipped`); continue; }
      if (adapter.blocked) { log(`${chain}: ${adapter.blocked}`); notes[chain] = adapter.blocked; continue; }
      if (theatres.length === 0) continue;

      log(`${chain}: ${theatres.length} theatre(s)`);
      let robots = null;
      try { robots = await readRobots(page, adapter.origin); } catch (err) { notes[chain] = err.message; log(`${chain}: ${err.message}`); continue; }
      const ctx = makeChainContext({ chain, minDelayMs: adapter.minDelayMs, robots, days: DAYS });
      const budget = DAYS * (ctx.delayMs + 9000) + 30000;

      for (const theatre of theatres) {
        let lastError = null;
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            log(`  ${theatre.id} (attempt ${attempt})`);
            const result = await withTimeout(adapter.scrapeTheatre(page, theatre, { days: DAYS, ctx }), budget, theatre.id);
            const idMap = new Map();
            for (const m of result.movies) {
              const id = canonicalMovieId(m.title, m.releaseDate);
              idMap.set(m.id, id);
              if (!inWindow(m.releaseDate)) continue;
              const existing = catalog.get(id);
              catalog.set(id, { ...existing, id, title: m.title, releaseDate: m.releaseDate,
                runtimeMin: existing?.runtimeMin ?? m.runtimeMin, rating: existing?.rating ?? m.rating });
            }
            const remapped = result.showtimes
              .map((s) => ({ ...s, movieId: idMap.get(s.movieId) }))
              .filter((s) => s.movieId && catalog.has(s.movieId));
            const { showtimes, rejected } = filterValidShowtimes(remapped);
            if (rejected.length) log(`  ${theatre.id}: dropped ${rejected.length} invalid showtime(s), e.g. ${rejected[0].errors[0]}`);
            const file = { theatreId: theatre.id, fetchedAt: new Date().toISOString(), showtimes };
            const check = validateTheatreFile(file);
            if (!check.ok) throw new Error(`invalid theatre file: ${check.errors[0]}`);
            if (showtimes.length === 0) throw new Error('no showtimes found (layout may have changed)');
            await fs.writeFile(path.join(DATA, 'theatres', `${theatre.id}.json`), `${JSON.stringify(file)}\n`);
            status.set(theatre.id, { ok: true, fetchedAt: file.fetchedAt });
            successes++;
            log(`  ${theatre.id}: ${showtimes.length} showtimes`);
            lastError = null;
            break;
          } catch (err) {
            lastError = err;
            if (err instanceof BlockedError) break; // never retry a block
            log(`  ${theatre.id}: ${err.message.split('\n')[0]}`);
            await sleep(3000);
          }
        }
        if (lastError) {
          status.set(theatre.id, { ok: false, error: lastError.message });
          if (lastError instanceof BlockedError) {
            notes[chain] = lastError.message;
            log(`${chain}: stopping chain for this run (${lastError.message})`);
            break;
          }
        }
      }
    }
  } finally {
    await browser.close();
  }

  // Merge: every seeded theatre that has a file on disk (fresh or previous) goes in the manifest.
  const theatres = [];
  for (const t of seed) {
    const file = await readJson(path.join(DATA, 'theatres', `${t.id}.json`), null);
    if (!file) continue;
    const s = status.get(t.id);
    theatres.push({
      id: t.id, chain: t.chain, name: t.name, address: t.address, lat: t.lat, lng: t.lng,
      file: `theatres/${t.id}.json`, fetchedAt: file.fetchedAt, ok: s ? s.ok : false,
    });
  }
  const movieMap = new Map();
  for (const m of [...(previous.movies ?? []), ...catalog.values()]) {
    if (inWindow(m.releaseDate)) movieMap.set(m.id, { ...movieMap.get(m.id), ...m });
  }
  const manifest = {
    generatedAt: new Date().toISOString(),
    source: 'live',
    movies: [...movieMap.values()].map((m) => Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined))),
    theatres,
    ...(Object.keys(notes).length ? { notes } : {}),
  };
  const check = validateManifest(manifest);
  if (!check.ok) throw new Error(`manifest invalid: ${check.errors.slice(0, 3).join('; ')}`);
  if (successes > 0 || !previous.theatres?.length) {
    await fs.writeFile(path.join(DATA, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  }
  log(`done: ${successes} theatre(s) refreshed, ${theatres.length} in manifest, ${manifest.movies.length} movie(s)`);
  process.exit(successes > 0 ? 0 : 1);
}

function __dirnameOf(url) { return path.dirname(fileURLToPath(url)); }

main().catch((err) => { console.error(err); process.exit(1); });
