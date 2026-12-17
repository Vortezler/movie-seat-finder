# Seat Finder

Pick a movie, a party size and a theatre (or "near me"), and Seat Finder ranks showtimes by **how likely your group is to sit together in decent seats**, and how early you can see it. It is a static site: vanilla JS ES modules, no framework, no bundler.

Each result is labelled by how much we actually know:

| Badge | Meaning |
|-------|---------|
| **Estimate** | Crowd predicted by a heuristic model (days since release, weekday, hour, format, how big the movie is). |
| **Live count** | The theatre reported how many seats are open. Occupancy is real; where the open seats are is still modelled. |
| **Verified** | A real seat map is in the data, so the best block of seats is computed exactly. |

Always check the theatre's seat map before buying. Every card links to it.

## Run it

```powershell
npm test          # unit tests, node:test, no dependencies
npm run serve     # static server on http://localhost:8080
```

- `?data=mock` forces mock data (default when no usable live data exists).
- `?data=live` prefers scraped data from `data/live/`; it falls back to mock when that is empty or older than 48 h.
- `?seatmaps=1` adds generated seat maps to mock data so you can see the Verified path.

Mock data is generated in the browser from a seeded PRNG relative to today's date, with fictional "Mock Cinema" theatres.

## Tuning the model

Every constant of the demand model is in the exported `CONFIG` in `src/core/demand.js`: decay rate, day-of-week and time-of-day factors, format factors, preview base, occupancy bounds, demand levels. Fit probability is `1-(1-free^n)^25`, the score is `100 * ((1-s)*Earliness + s*SeatQuality) * sqrt(pFit)`. Tests in `tests/` pin the behaviour.

## Data and scrapers

```
scripts/scrape/        Playwright scraper (runs in GitHub Actions, not in the browser)
  theatres.json        seed list: id, chain, address, coordinates, chain-specific ids
  adapters/            amc.mjs, cinemark.mjs, regal.mjs
data/live/             manifest.json + theatres/<id>.json, validated by src/core/schema.js
```

Run locally (needs `npx playwright install chromium` once):

```powershell
$env:ONLY = "cinemark"; $env:DAYS = "2"; npm run scrape
```

`ONLY` is a comma list of theatre ids or chain names, `DAYS` the number of days ahead. Cinemark is deliberately slow (its robots.txt asks for a 10 s crawl delay).

### Compliance, honestly

- The scraper reads each site's `robots.txt` and obeys it, throttles with jitter, and **stops the whole chain for that run the moment it meets a bot wall, queue, CAPTCHA or block page. It never retries or works around one.**
- **Regal** blocks automated clients outright, so it is never scraped. Its Southeast theatres are listed as link-only: they appear under "Not covered" with a link to Regal's own page.
- **AMC** put its robots.txt behind a queue for non-browser clients and answered both a local and a CI run with a bot wall, so it is link-only too. Remove `"disabled"` from its entries in `theatres.json` to try again.
- **Cinemark** allows showtime pages (`Crawl-delay: 10`) and exposes first-party JSON, including open-seat counts. Coverage is the 19 Cinemark theatres found in GA, AL, TN, SC, NC and FL (`npm run discover:cinemark` rebuilds that list; `STATES=tx,ok` widens it). Seat-map pages are disallowed by its robots.txt, so they are linked, never fetched.
- Scraping may still violate a site's terms. This is a personal-use tool; keep the schedule low and don't point it at more theatres than you need.

To add a chain: write `adapters/<chain>.mjs` exporting `chain`, `origin`, `minDelayMs`, `timezone` and `scrapeTheatre(page, theatre, { days, ctx })`, register it in `index.mjs`, and add theatres to `theatres.json`. The orchestrator validates everything against the schema before writing.

## GitHub Actions

- `deploy.yml`: on push to `main` (or manually): runs tests, copies `index.html css src data` into `_site/`, deploys to GitHub Pages.
- `scrape.yml`: every 6 hours (or manually; about 30 minutes for 19 theatres at Cinemark's crawl delay): scrapes, commits `data/live` as `github-actions[bot]` when it changed, then triggers `deploy.yml` (pushes made with the default token do not trigger it on their own).

Repo settings: Pages → Source: **GitHub Actions**.

## Filters

Besides movie, party size, location and radius, results can be limited by format, days after release and **time of day** (Earliest / Latest; set Earliest after Latest for overnight, like 10:00 PM to 2:00 AM). Times are the theatre's local clock.

## Design

Material 3: tonal colour tokens (dark by default, light via the header toggle), the M3 type scale, state layers, outlined fields with floating labels, filter chips, tabs, menus and a snackbar. Corners are 4–12 px; only controls that are pills by nature (switch, segmented control, slider, search bar, icon buttons) are fully round. There are no decorative gradients.

The motion is spring based and respects `prefers-reduced-motion`. It follows the ten interactions from the reference video:

| # | Interaction | Where |
|---|-------------|-------|
| 1 | Toggle squash | Previews switch, format chips |
| 2 | Hold to confirm | Reset settings (press and hold ~1 s) |
| 3 | Magnetic button | "Check seat map" links, Find showings |
| 4 | Tap pill glide | Segmented controls and the Showings / Saved tabs |
| 5 | Skeleton handoff | Results fade from skeleton cards to real ones |
| 6 | Button to progress | Find showings fills like a progress bar while it works |
| 7 | Origin-aware menu | Card menu grows out of the button that opened it |
| 8 | Search expand | Movie search |
| 9 | Velocity tilt | "What matters" and radius sliders' value bubble |
| 10 | Liquid heart | Save a showing |

### Part 2 of the video

| Interaction | Where |
|-------------|-------|
| Dark-mode ink wipe | Theme toggle: ink spreads from the button in the new theme's colour and the theme flips underneath |
| Number odometer | Seats taken %, chance to sit together %, and score roll to their value (and from the old value when they change) |
| Text decode | The results heading |
| Drag lift | Saved tab: drag the grip to reorder (or focus it and press Up / Down) |
| Avatar fan-out | Seat tokens under Party; hover or focus fans them out |
| Toast stack | Newest toast in front, older ones behind; hover to fan out |
| Swipe actions | Saved tab: swipe a row left for Seat map / Remove; swipe all the way to remove |
| Checkmark draw | Success toasts and the Find showings button when done |
| Delete collapse | Removing a saved row slides it out and closes the gap |
| Carousel depth | Not used (see DECISIONS.md) |

## Layout

```
index.html  css/styles.css
src/core/   time, distance, demand, seats, scoring, schema, mock   (pure, tested)
src/        config, data, geo, motion, fx, ui, main
tests/      node:test suites (core + scraper normalisers)
```

Decisions and deviations from the original plan are in [DECISIONS.md](DECISIONS.md).
