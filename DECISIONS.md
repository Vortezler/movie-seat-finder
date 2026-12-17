# Decisions & deviations

## From the build plan (kept as written)

- **Hybrid approach.** Predicted crowd levels drive the ranking. Each result links to the theatre's real seat map so you can verify. A real seat map in the data overrides the prediction.
- **No free source of historical occupancy exists**, so the demand model is a transparent heuristic (decay after release, day of week, time of day, format, movie hype). Every constant lives in the exported `CONFIG` in `src/core/demand.js`. Results are always labelled Estimate, Live count or Verified.
- **Static only, no Express.** GitHub Pages is static.
- **Scraping runs offline in GitHub Actions**, never in the browser (CORS). v1 scrapes showtimes and booking links only.
- **Mock data for testing, scraped data for production.** Mock is generated in-browser from a seeded PRNG relative to today's date. Theatres are fictional ("Mock Cinema …", chain `Mock`).
- **Vanilla JS, no framework, no bundler.** Native ES modules, relative URLs so Pages subpath hosting works.
- **Seats must be adjacent in one row.** Aisles and taken seats break adjacency.
- **Fit probability** `1-(1-free^n)^25` is an approximation (independent seat sales, 25 candidate windows).
- **Ranking:** `100 * ((1-s)*Earliness + s*SeatQuality) * sqrt(pFit)`. Slider default 0.5, minimum-fit default 50%. Distance is a radius filter and tie-break only.
- **Demand level selector** (Niche / Typical / Blockbuster) corrects for the one input the model cannot know.
- **Location:** ZIP via zippopotam.us or browser geolocation, radius 5–50 mi (default 20), no keys. GPS coordinates are never persisted.
- **Window:** release date through +7 days by default (3/7/14 selectable). Movies shown release −7..+21 days from today.
- **Deploy:** GitHub Pages from a public repo `movie-seat-finder`, through GitHub Actions.
- **Scraping risk acknowledged** and mitigated: polite rate limits, low frequency, robots.txt check, freshness labelling.
- **Tests:** Node built-in `node:test`.
- **Time display:** theatre-local clock, read from the ISO string, never converted to the viewer's zone.

## Deviations (and why)

| # | Plan said | What was done | Reason |
|---|-----------|---------------|--------|
| 1 | Project in a `movie-seat-finder/` folder | Built in the current working folder; the GitHub repo is still named `movie-seat-finder` | The folder the session opened in already was the project. |
| 2 | Node 20 in workflows, `node --test tests/` | Node 22 in workflows; `npm test` is plain `node --test` | Node 20 is end-of-life. A directory argument to `node --test` behaves differently across Node versions, bare `node --test` finds `tests/*.test.mjs` everywhere. |
| 3 | Plan test "Wednesday 3pm at day 9" | Wed 2026-12-30 (day 12) | Day 9 after a Friday release is a Sunday, so the plan's scenario was impossible. |
| 4 | Demand selector multiplies movie hype | It **replaces** hype; default snaps to the nearest level for the movie's hype (0.65 / 1.0 / 1.3) | Multiplying double counts the same signal. |
| 5 | Radios / selects for choices | Material 3 segmented controls (demand, mode, window, min fit), filter chips (formats), switch (previews) | Material 3 requested; controls match the 10 interactions from the reference video. |
| 6 | Movie `<select>` | Searchable radio list with release status | Easier to scan, and gives the "search expand" interaction a purpose. |
| 7 | (not in plan) | Saved tab, hide-theatre, add-to-calendar `.ics`, copy/share link, light/dark theme toggle | Extras that make the tool feel finished. Saved items are snapshots in `localStorage`. |
| 8 | No format filter semantics given | No format chip selected means "all formats" | Avoids a state where nothing can match. |
| 9 | Previews not specified | Preview showings (day before release) are included when the switch is on; window is d ≥ −3 | Previews are real, popular showings and usually the emptiest, so they are worth offering. |
| 10 | Instant search | A 420–520 ms minimum delay before results appear | The progress button and skeleton handoff need time to be seen; computation itself is instant. |
| 11 | Seat maps for all mock showings | Mock seat maps only for the next 3 days, only with `?seatmaps=1` | Keeps mock JSON small and keeps estimates the default path. |
| 12 | (not in plan) | `data/live/manifest.json` ships as an empty valid placeholder | Avoids a 404 in the console. Empty or stale (>48 h) live data falls back to mock with a visible note. |
| 13 | `src/core/` modules listed | Added `time.js` | Theatre-local clock math, US Eastern DST helper, `.ics` timestamps, tested. |
| 14 | Design | Shape policy: 4/8/12 px for containers; fully round only for switch, segmented control, slider, search bar, icon buttons. No decorative gradients | Explicit request. One *functional* hard-stop gradient fills the WebKit range-track; the skeleton uses an opacity pulse instead of a shimmer gradient. |
| 15 | ≥3 theatres per chain | **AMC 4, Cinemark 1, Regal 4 (disabled)** | Cinemark has exactly one Georgia theatre in the Atlanta area sitemap. Regal's site returns a Cloudflare block page to automated clients, so it is a documented stub (see below). |
| 16 | Showtimes only | Optional `seatsAvailable` / `seatsTotal` on a showtime → third confidence level "Live count" | Cinemark's own showtime JSON reports how many seats are open. That is real occupancy, so using it beats a guess. Seat *positions* stay modelled, so adjacency is still an estimate. |

## Scraping compliance decisions

- **Regal: blocked, not scraped.** Regal serves "Sorry, you have been blocked" to non-browser clients. Getting around that (a headless browser posing as a person) would be circumventing bot protection, so no Regal request is made beyond the first refused one. `adapters/regal.mjs` is a stub that throws `BlockedError`; Regal theatres are `"disabled":"blocked"` in `theatres.json` and the manifest carries a note. A partner API or manual data entry would be the legitimate routes.
- **AMC:** robots.txt for non-browser clients sits behind a queue, and a local scrape run was answered with a bot wall / queue page. The scraper treats that as a stop signal for the whole chain for that run: no retry, no evasion. Old AMC files (if any) are kept and shown as stale. If the scheduled run is also refused, AMC stays on mock/estimate data and this is the expected outcome, not a bug.
- **Cinemark:** robots.txt allows showtime pages and sets `Crawl-delay: 10`. The adapter waits ≥10.5 s between requests, never crawls `/TicketSeatMap` (disallowed), and only links to it.
- **Block handling is generic:** a robots disallow, a queue / CAPTCHA / "blocked" phrase, or repeated failures stop that chain for the run. Failed theatres keep their previous file with `ok: false`; the manifest is only rewritten when at least one theatre succeeded.
- **Phase 9 (real seat maps) not attempted.** It is optional in the plan and would mean crawling disallowed seat-map pages.

## Known behaviours worth knowing

- With a real seat count, **overnight showings of a big opener** (for example a 2:20 AM show after a Thursday preview night) can rank first, because they are genuinely empty. Use the "What matters" slider toward earliness, or hide them with the time of day in mind. A late-night penalty was left out on purpose to keep the score transparent.
- Live data older than 48 h is ignored. The scrape workflow runs every 3 hours and redeploys when data changed.
