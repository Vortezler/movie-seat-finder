// Build the Cinemark part of theatres.json from Cinemark's own sitemap and theatre pages (id, address, coordinates,
// time zone). Slow on purpose: robots.txt asks for a 10 s crawl delay and this honours it.
//   STATES=ga,al,tn,sc,nc,fl  (default)   npm run discover:cinemark
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { makeChainContext, guardedGoto, readRobots } from './browse.mjs';
import { BlockedError, blockReason } from './normalize.mjs';
import { origin, minDelayMs } from './adapters/cinemark.mjs';

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'theatres.json');
const STATES = (process.env.STATES ?? 'ga,al,tn,sc,nc,fl').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const grab = (html, re) => html.match(re)?.[1];

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await (await browser.newContext({ locale: 'en-US' })).newPage();
  try {
    const robots = await readRobots(page, origin, log);
    const ctx = makeChainContext({ chain: 'Cinemark', minDelayMs, robots, days: 0 });

    await ctx.throttle();
    await page.goto(`${origin}/sitemap.xml`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    const sitemap = await page.evaluate(() => document.body?.innerText ?? '');
    const why = blockReason(sitemap.slice(0, 2000));
    if (why) throw new BlockedError(`sitemap request hit a bot wall (matched "${why}")`);
    const urls = [...new Set([...sitemap.matchAll(/https:\/\/www\.cinemark\.com\/theatres\/([a-z]{2})-[a-z0-9-]+\/[a-z0-9-]+/g)]
      .filter((m) => STATES.includes(m[1])).map((m) => m[0]))];
    log(`${urls.length} theatre pages in ${STATES.join(', ')}`);

    const existing = JSON.parse(await fs.readFile(FILE, 'utf8'));
    const found = [];
    for (const url of urls) {
      try {
        await guardedGoto(page, url, ctx, { settleMs: 2500 });
        const html = await page.content();
        // Every theatre page embeds a record for itself (keyed by "<id>@cinemark.com") carrying name, address,
        // coordinates and time zone. The page also mentions nearby theatres, so anchor on this theatre's own id.
        const id = Number(grab(html, /theatreId\\?":(\d+),\\?"theatreName/));
        const anchor = id ? html.indexOf(`${id}@cinemark.com`) : -1;
        const rec = anchor < 0 ? '' : html.slice(Math.max(0, anchor - 2500), anchor + 2500).replace(/\\"/g, '"');
        const field = (key) => grab(rec, new RegExp(`"${key}":"([^"]*)"`));
        const tz = field('timeZone');
        const lat = Number(field('latitude'));
        const lng = Number(field('longitude'));
        const name = field('theaterName');
        const street = field('address1');
        const city = field('city');
        const state = field('state');
        const zip = field('zipcode');
        const missing = Object.entries({ id, tz, name, street, lat: Number.isFinite(lat) && lat, lng: Number.isFinite(lng) && lng }).filter(([, v]) => !v).map(([k]) => k);
        if (missing.length) throw new Error(`theatre page layout not recognised (missing ${missing.join(', ')})`);
        const prev = existing.find((t) => t.chain === 'Cinemark' && t.cinemarkId === id);
        const slug = url.split('/').pop().replace(/-/g, '_');
        found.push({
          id: prev?.id ?? `cinemark_${slug}`.slice(0, 64), chain: 'Cinemark', name,
          address: `${street}, ${city}, ${state} ${zip}`, lat, lng, cinemarkId: id, timeZone: tz, url,
        });
        log(`  ${name} (${id}, ${tz})`);
      } catch (err) {
        if (err instanceof BlockedError) throw err;
        log(`  skipped ${url}: ${err.message.split('\n')[0]}`);
      }
    }
    if (!found.length) throw new Error('nothing discovered; theatres.json left unchanged');
    // Keep Cinemark entries that were not rediscovered this time (a page can fail to load); replace the rest.
    const foundIds = new Set(found.map((t) => t.cinemarkId));
    const keep = existing.filter((t) => t.chain === 'Cinemark' && !foundIds.has(t.cinemarkId));
    const next = [...found, ...keep, ...existing.filter((t) => t.chain !== 'Cinemark')];
    await fs.writeFile(FILE, `${JSON.stringify(next, null, 2)}\n`);
    log(`wrote ${found.length} Cinemark theatres to theatres.json`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => { console.error(err.message); process.exit(1); });
