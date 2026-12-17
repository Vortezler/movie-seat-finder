/*
 * Cinemark adapter (discovered 2026-12-16).
 *
 * Page:      https://www.cinemark.com/theatres/<state-city>/<theatre-slug>
 * Endpoints: the page itself calls these same-origin JSON endpoints, and so do we, from inside the page:
 *              GET /papi/theaters/<theaterId>/showtime-dates?timeZone=America%2FNew_York   -> ["YYYY-MM-DD", ...]
 *              GET /papi/theaters/<theaterId>/showtimes?date=YYYY-MM-DD&timeZone=...       -> movie[]
 *            movie: { movieId, movieTitle, movieReleaseDate (UTC ISO), movieRuntimeMinutes, movieRating,
 *                     showtimesByPrintType: [{ printTypeName, auditoriumAttributes[{displayName}],
 *                       showtimes: [{ id, linkedShowtimeId, startTime (UTC), seatsAvailable, totalSeats, status }] }] }
 * Seat map:  /TicketSeatMap/?cinemarkMovieId=..&showtimeId=..&theaterId=.. is the seat-selection page. robots.txt
 *            disallows crawling it, so we only link to it (the user's browser opens it), never fetch it.
 * Bonus:     seatsAvailable/totalSeats give a real room count, stored as seatsAvailable/seatsTotal.
 * Etiquette: robots.txt asks for Crawl-delay: 10, honoured by the shared throttle.
 */
import { guardedGoto } from '../browse.mjs';
import { mapFormat, utcToLocalIso, todayIn, BlockedError } from '../normalize.mjs';

export const chain = 'Cinemark';
export const origin = 'https://www.cinemark.com';
export const minDelayMs = 10500;
export const timezone = 'America/New_York'; // fallback; each seeded theatre carries its own timeZone
const defaultTimezone = timezone;

async function getJson(page, path, ctx) {
  if (!ctx.allowed(`${origin}${path}`)) throw new Error(`robots.txt disallows ${path}`);
  await ctx.throttle();
  const result = await page.evaluate(async (p) => {
    const res = await fetch(p, { credentials: 'same-origin', headers: { accept: 'application/json' } });
    return { status: res.status, body: res.ok ? await res.json() : null };
  }, path);
  if (result.status === 403 || result.status === 429) throw new BlockedError(`Cinemark answered ${result.status} for ${path}`);
  if (result.status !== 200) throw new Error(`Cinemark answered ${result.status} for ${path}`);
  return result.body;
}

export async function scrapeTheatre(page, theatre, { days, ctx }) {
  const timezone = theatre.timeZone ?? defaultTimezone;
  await guardedGoto(page, theatre.url, ctx, { settleMs: 4000 });
  const tz = encodeURIComponent(timezone);
  const available = await getJson(page, `/papi/theaters/${theatre.cinemarkId}/showtime-dates?timeZone=${tz}`, ctx);
  const today = todayIn(timezone);
  const dates = available.filter((d) => d >= today).slice(0, days);

  const movies = new Map();
  const showtimes = [];
  for (const date of dates) {
    const list = await getJson(page, `/papi/theaters/${theatre.cinemarkId}/showtimes?date=${date}&timeZone=${tz}`, ctx);
    for (const m of list) {
      if (!m.movieReleaseDate || !m.movieTitle) continue;
      const movieId = `cinemark_${m.movieId}`;
      if (!movies.has(movieId)) {
        movies.set(movieId, {
          id: movieId,
          title: m.movieTitle,
          releaseDate: String(m.movieReleaseDate).slice(0, 10),
          runtimeMin: m.movieRuntimeMinutes || undefined,
          rating: m.movieRating || undefined,
        });
      }
      for (const group of m.showtimesByPrintType ?? []) {
        const format = mapFormat(group.printTypeName, (group.auditoriumAttributes ?? []).map((a) => a.displayName));
        for (const st of group.showtimes ?? []) {
          const startsAt = utcToLocalIso(st.startTime, timezone);
          const params = new URLSearchParams({
            cinemarkMovieId: String(m.cinemarkMovieId ?? m.movieId),
            linkedShowtimeId: String(st.linkedShowtimeId ?? 0),
            showtime: startsAt.slice(0, 19),
            showtimeId: String(st.id),
            theaterId: String(theatre.cinemarkId),
          });
          const row = {
            id: `${theatre.id}_${st.id}`,
            movieId,
            startsAt,
            format,
            auditorium: null,
            bookingUrl: `${origin}/TicketSeatMap/?${params}`,
            seatMap: null,
          };
          if (Number.isInteger(st.totalSeats) && Number.isInteger(st.seatsAvailable) && st.seatsAvailable >= 0 && st.totalSeats > 0) {
            row.seatsTotal = st.totalSeats;
            row.seatsAvailable = Math.min(st.seatsAvailable, st.totalSeats);
          }
          showtimes.push(row);
        }
      }
    }
  }
  return { movies: [...movies.values()], showtimes };
}
