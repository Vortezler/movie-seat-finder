// One loader, two sources: scraped live JSON when it is fresh and valid, else in-browser mock.
import {
  DATA_MODE, SEATMAPS, STALE_HOURS, LIVE_MAX_AGE_HOURS, MAX_CONCURRENT_FETCHES,
} from './config.js';
import { validateManifest, validateTheatreFile } from './core/schema.js';
import { generateMockData } from './core/mock.js';

const HOUR = 3600000;
const MANIFEST_URL = './data/live/manifest.json';

function limiter(max) {
  let active = 0;
  const waiting = [];
  const release = () => { active--; waiting.shift()?.(); };
  return async (task) => {
    if (active >= max) await new Promise((resolve) => waiting.push(resolve));
    active++;
    try { return await task(); } finally { release(); }
  };
}

async function tryLiveManifest(fetchImpl, now) {
  try {
    const res = await fetchImpl(MANIFEST_URL, { cache: 'no-store' });
    if (!res.ok) return null;
    const manifest = await res.json();
    if (!validateManifest(manifest).ok) return null;
    if (!(manifest.movies.length > 0)) return null;
    if (now - Date.parse(manifest.generatedAt) > LIVE_MAX_AGE_HOURS * HOUR) return null;
    return manifest;
  } catch {
    return null;
  }
}

function describeBanner(source, generatedAt, now) {
  if (source === 'mock') {
    return { kind: 'mock', text: 'Mock data. These theatres and showtimes are made up, so use this to try the app.' };
  }
  const when = new Date(generatedAt).toLocaleString([], {
    weekday: 'short', hour: 'numeric', minute: '2-digit',
  });
  if (now - Date.parse(generatedAt) > STALE_HOURS * HOUR) {
    return { kind: 'live-stale', text: `Live showtimes as of ${when}. That is over ${STALE_HOURS} hours ago, so times may have changed.` };
  }
  return { kind: 'live', text: `Live showtimes as of ${when}.` };
}

/**
 * @returns {Promise<{source:'live'|'mock', generatedAt:string, manifest:object,
 *   banner:{kind:string,text:string}, getTheatre:(id:string)=>Promise<object>}>}
 */
export async function loadData({
  mode = DATA_MODE, seatMaps = SEATMAPS, fetchImpl = globalThis.fetch?.bind(globalThis), now = Date.now(),
} = {}) {
  let manifest = null;
  if (mode !== 'mock' && fetchImpl) manifest = await tryLiveManifest(fetchImpl, now);

  if (manifest) {
    const cache = new Map();
    const limit = limiter(MAX_CONCURRENT_FETCHES);
    const getTheatre = (id) => {
      if (!cache.has(id)) {
        const entry = manifest.theatres.find((t) => t.id === id);
        const promise = limit(async () => {
          if (!entry) throw new Error(`Unknown theatre ${id}`);
          if (entry.linkOnly) throw new Error(`${entry.name} is link-only`);
          const res = await fetchImpl(`./data/live/${entry.file}`, { cache: 'no-store' });
          if (!res.ok) throw new Error(`HTTP ${res.status} for ${entry.file}`);
          const file = await res.json();
          const check = validateTheatreFile(file);
          if (!check.ok) throw new Error(`Invalid theatre file ${entry.file}: ${check.errors[0]}`);
          return file;
        });
        promise.catch(() => cache.delete(id)); // allow a retry after a failure
        cache.set(id, promise);
      }
      return cache.get(id);
    };
    return { source: 'live', generatedAt: manifest.generatedAt, manifest, getTheatre, banner: describeBanner('live', manifest.generatedAt, now) };
  }

  if (mode === 'live') {
    // Forced live but nothing usable: still fall back so the page is not empty, and say so.
    const mock = buildMock(seatMaps, now);
    mock.banner = { kind: 'mock', text: 'Live data was requested but is not available yet, so mock data is showing instead.' };
    return mock;
  }
  return buildMock(seatMaps, now);
}

function buildMock(seatMaps, now) {
  const { manifest, theatreFiles } = generateMockData(new Date(now), { seatMaps });
  return {
    source: 'mock',
    generatedAt: manifest.generatedAt,
    manifest,
    banner: describeBanner('mock', manifest.generatedAt, now),
    getTheatre: async (id) => {
      const file = theatreFiles[id];
      if (!file) throw new Error(`Unknown theatre ${id}`);
      return file;
    },
  };
}
