/*
 * Regal adapter: BLOCKED, intentionally not implemented.
 *
 * Discovery on 2026-12-16: a plain request to https://www.regmovies.com/robots.txt was answered by Cloudflare with
 * "Sorry, you have been blocked". Regal does not allow automated clients, and getting past that would mean
 * evading bot protection, which this project does not do. So this adapter does not load any Regal page.
 *
 * The seed list still carries Regal theatres (name, address, lat/lng from Regal's public theatre directory) so the
 * adapter can be switched on if Regal ever publishes an API or permits this use. To do that: implement
 * scrapeTheatre() to return { movies, showtimes } exactly like amc.mjs / cinemark.mjs, then delete the throw.
 */
import { BlockedError } from '../normalize.mjs';

export const chain = 'Regal';
export const origin = 'https://www.regmovies.com';
export const minDelayMs = 3000;
export const timezone = 'America/New_York';
export const blocked = 'Regal (Cloudflare) blocks automated clients; no adapter is implemented.';

export async function scrapeTheatre() {
  throw new BlockedError(blocked);
}
