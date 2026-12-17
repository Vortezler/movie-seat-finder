/*
 * AMC adapter (discovered 2026-12-16).
 *
 * Page:      https://www.amctheatres.com/movie-theatres/<market>/<theatre-slug>/showtimes?date=YYYY-MM-DD
 * Rendering: server-rendered HTML; no first-party JSON for showtimes, so this reads the DOM.
 * Structure: section[aria-label^="Showtimes for"]            one per movie; id = "<title-slug>-<movieId>"
 *              header h1 a                                  title + /movies/<slug> link
 *              header ul li                                 "1 HR 45 MIN", "PG13"
 *              ul[aria-label*="Showtimes by Features"] > li one per format group
 *                h3 span                                    format label ("Dolby Cinema at AMC")
 *                a[href^="/showtimes/<id>"] > time[datetime] UTC instant, and the seat-selection deep link
 * Release dates: https://www.amctheatres.com/movies lists "Released <Month D, YYYY>" per movie card.
 * Notes:     datetime is UTC; converted to America/New_York with its offset.
 *            robots.txt for non-browser clients sits behind a queue, so robots is read in-browser
 *            (see index.mjs); if any page shows a queue/bot wall the chain is abandoned for the run.
 */
import { guardedGoto } from '../browse.mjs';
import {
  mapFormat, parseRuntime, normRating, parseLongDate, utcToLocalIso, todayIn,
} from '../normalize.mjs';
import { addDays } from '../../../src/core/time.js';

export const chain = 'AMC';
export const origin = 'https://www.amctheatres.com';
export const minDelayMs = 2500;
export const timezone = 'America/New_York';

async function loadReleaseDates(page, ctx) {
  if (ctx.cache.releaseDates) return ctx.cache.releaseDates;
  await guardedGoto(page, `${origin}/movies`, ctx, { settleMs: 3500 });
  const raw = await page.evaluate(() => {
    const dateRe = /([A-Z][a-z]+ \d{1,2}, \d{4})/g;
    const out = {};
    for (const a of document.querySelectorAll('a[href^="/movies/"]')) {
      const slug = a.getAttribute('href').split('/').pop().split('?')[0];
      if (out[slug]) continue;
      let el = a;
      for (let i = 0; i < 6 && el.parentElement; i++) {
        el = el.parentElement;
        const dates = (el.innerText || '').match(dateRe) || [];
        if (dates.length === 1) { out[slug] = dates[0]; break; }
        if (dates.length > 1) break; // container holds several movies; too broad
      }
    }
    return out;
  });
  const map = new Map(Object.entries(raw).map(([slug, text]) => [slug, parseLongDate(text)]).filter(([, d]) => d));
  ctx.cache.releaseDates = map;
  return map;
}

function extractSections() {
  return [...document.querySelectorAll('section[aria-label^="Showtimes for"]')].map((sec) => {
    const a = sec.querySelector('header h1 a');
    return {
      slug: sec.id,
      title: a?.textContent.trim() ?? '',
      details: [...sec.querySelectorAll('header ul li')].map((li) => li.textContent.trim()),
      groups: [...sec.querySelectorAll('ul[aria-label*="Showtimes by Features"] > li')].map((li) => ({
        label: li.querySelector('h3 span')?.textContent.trim() ?? '',
        attrs: [...li.querySelectorAll('ul[id$="-attributes"] li')].map((x) => x.textContent.trim()),
        times: [...li.querySelectorAll('a[href^="/showtimes/"]')].map((x) => ({
          href: x.getAttribute('href'),
          utc: x.querySelector('time')?.getAttribute('datetime') ?? null,
        })),
      })),
    };
  });
}

export async function scrapeTheatre(page, theatre, { days, ctx }) {
  const releaseDates = await loadReleaseDates(page, ctx);
  const movies = new Map();
  const showtimes = [];
  const start = todayIn(timezone);

  for (let i = 0; i < days; i++) {
    const date = addDays(start, i);
    await guardedGoto(page, `${theatre.url}/showtimes?date=${date}`, ctx);
    for (const sec of await page.evaluate(extractSections)) {
      const idMatch = /-(\d+)$/.exec(sec.slug);
      if (!idMatch || !sec.title) continue;
      const releaseDate = releaseDates.get(sec.slug);
      if (!releaseDate) continue; // plan: skip a movie whose release date cannot be found
      const movieId = `amc_${idMatch[1]}`;
      if (!movies.has(movieId)) {
        movies.set(movieId, {
          id: movieId,
          title: sec.title,
          releaseDate,
          runtimeMin: parseRuntime(sec.details.find((d) => /\d\s*(hr|min)/i.test(d))),
          rating: normRating(sec.details.find((d) => /^(G|PG|PG13|R|NC17|NR)$/i.test(d))),
        });
      }
      for (const group of sec.groups) {
        const format = mapFormat(group.label, group.attrs);
        for (const t of group.times) {
          if (!t.utc) continue;
          const showId = t.href.split('/').pop();
          showtimes.push({
            id: `${theatre.id}_${showId}`,
            movieId,
            startsAt: utcToLocalIso(t.utc, timezone),
            format,
            auditorium: null,
            bookingUrl: `${origin}${t.href}`,
            seatMap: null,
          });
        }
      }
    }
  }
  return { movies: [...movies.values()], showtimes };
}
