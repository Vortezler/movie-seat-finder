import { DEFAULTS, STORAGE_KEYS, RESULT_LIMIT } from './config.js';
import { loadData } from './data.js';
import { lookupZip, getBrowserLocation } from './geo.js';
import { haversineMiles } from './core/distance.js';
import { rankShowings } from './core/scoring.js';
import { CONFIG, demandKeyForHype } from './core/demand.js';
import { localDateString, dayNumber, parseLocal } from './core/time.js';
import {
  h, renderBanner, renderMovieList, renderTheatreSelect, buildCard, buildSavedRow,
  skeletonCards, statusBlock, downloadIcs,
} from './ui.js';
import {
  installSpringTokens, initSegmented, setSegmented, initSlider, initSearchExpand, initHold,
  createProgressButton, createGlider, registerMagnetic, handoff, flipReplace, prefersReducedMotion, wait,
} from './motion.js';

/* ---------- tiny helpers ---------- */

const $ = (sel, root = document) => root.querySelector(sel);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const todayStr = () => localDateString(new Date());

const store = {
  get(key, fallback) {
    try { const raw = localStorage.getItem(key); return raw == null ? fallback : JSON.parse(raw); } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked or full: settings just won't persist */ }
  },
};

function debounce(fn, ms) {
  let t = 0;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

/* ---------- elements ---------- */

const form = $('#form');
const el = {
  banner: $('#banner'),
  movieList: $('#movie-list'),
  theatre: $('#theatre'),
  zip: $('#zip'),
  locStatus: $('#loc-status'),
  useLocation: $('#use-location'),
  radius: $('#radius'),
  party: $('#party'),
  partyError: $('#party-error'),
  previews: $('#previews'),
  balance: $('#balance'),
  find: $('#find'),
  reset: $('#reset'),
  results: $('#results'),
  saved: $('#saved'),
  head: $('#results-head'),
  tabResults: $('#tab-results'),
  tabSaved: $('#tab-saved'),
  savedCount: $('#saved-count'),
  whereTheatre: $('#where-theatre'),
  whereNearby: $('#where-nearby'),
  snackbar: $('#snackbar'),
  theme: $('#theme-toggle'),
};

/* ---------- state ---------- */

const state = {
  data: null,
  movieId: null,
  coords: null, // { lat, lng, label, source: 'zip'|'geo', zip? }
  searched: false,
  hidden: new Set(store.get(STORAGE_KEYS.hidden, [])),
  saved: new Map(store.get(STORAGE_KEYS.saved, []).map((s) => [s.id, s])),
  runId: 0,
  tab: 'results',
};

let sliders = {};
let progress = null;
let tabGlider = null;

/* ---------- theme + toast ---------- */

function setTheme(theme, persist = true) {
  document.documentElement.dataset.theme = theme;
  el.theme.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  if (persist) { try { localStorage.setItem(STORAGE_KEYS.theme, theme); } catch { /* ignore */ } }
}

let toastTimer = 0;
function toast(text, { action, onAction } = {}) {
  const bar = el.snackbar;
  $('.snackbar__text', bar).textContent = text;
  const btn = $('.snackbar__action', bar);
  btn.hidden = !action;
  btn.textContent = action ?? '';
  btn.onclick = () => { hideToast(); onAction?.(); };
  bar.hidden = false;
  requestAnimationFrame(() => bar.classList.add('is-visible'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, action ? 6000 : 3500);
}
function hideToast() {
  el.snackbar.classList.remove('is-visible');
  setTimeout(() => { if (!el.snackbar.classList.contains('is-visible')) el.snackbar.hidden = true; }, 300);
}

/* ---------- settings ---------- */

function loadSettings() {
  const s = store.get(STORAGE_KEYS.settings, null);
  return s && typeof s === 'object' ? s : {};
}

function readForm() {
  const f = form.elements;
  return {
    movieId: state.movieId,
    demand: f.demand.value,
    mode: f.mode.value,
    theatreId: el.theatre.value,
    zip: el.zip.value,
    radius: Number(el.radius.value),
    party: el.party.value,
    windowDays: Number(f.window.value),
    minFit: Number(f.minfit.value),
    balance: Number(el.balance.value),
    formats: [...form.querySelectorAll('input[name="format"]:checked')].map((i) => i.value),
    previews: el.previews.checked,
    coords: state.coords?.source === 'zip' ? state.coords : null, // never persist a GPS fix
  };
}

function persist() {
  store.set(STORAGE_KEYS.settings, readForm());
}

function setMode(mode) {
  const nearby = mode === 'nearby';
  el.whereTheatre.classList.toggle('is-open', !nearby);
  el.whereTheatre.toggleAttribute('inert', nearby);
  el.whereNearby.classList.toggle('is-open', nearby);
  el.whereNearby.toggleAttribute('inert', !nearby);
}

function applySettings(s) {
  setSegmented($('[name="mode"]').closest('[data-seg]'), s.mode);
  setSegmented($('[name="demand"]').closest('[data-seg]'), s.demand);
  setSegmented($('[name="window"]').closest('[data-seg]'), s.windowDays);
  setSegmented($('[name="minfit"]').closest('[data-seg]'), s.minFit);
  setMode(s.mode);
  if (s.theatreId) el.theatre.value = s.theatreId;
  el.zip.value = s.zip ?? '';
  sliders.radius.setValue(s.radius);
  sliders.balance.setValue(s.balance);
  el.party.value = s.party;
  el.previews.checked = Boolean(s.previews);
  const picked = new Set(s.formats ?? []);
  for (const box of form.querySelectorAll('input[name="format"]')) box.checked = picked.has(box.value);
  state.coords = s.coords ?? null;
  setLocStatus(state.coords ? state.coords.label : '');
  validateParty();
}

function defaultSettings(movies, theatres) {
  const movie = pickDefaultMovie(movies);
  return {
    movieId: movie?.id ?? null,
    demand: movie ? demandKeyForHype(movie.hype) : DEFAULTS.demand,
    mode: DEFAULTS.mode,
    theatreId: theatres[0]?.id ?? null,
    zip: '',
    radius: DEFAULTS.radiusMiles,
    party: String(DEFAULTS.partySize),
    windowDays: DEFAULTS.windowDays,
    minFit: DEFAULTS.minFit,
    balance: Math.round(DEFAULTS.slider * 100),
    formats: [],
    previews: DEFAULTS.previews,
    coords: null,
  };
}

/** Nearest upcoming opening, else the most recent release. */
function pickDefaultMovie(movies) {
  if (movies.length === 0) return null;
  const today = dayNumber(todayStr());
  const upcoming = movies.filter((m) => dayNumber(m.releaseDate) >= today);
  if (upcoming.length) return upcoming.reduce((a, b) => (a.releaseDate <= b.releaseDate ? a : b));
  return movies.reduce((a, b) => (a.releaseDate >= b.releaseDate ? a : b));
}

function moviesInWindow() {
  const today = dayNumber(todayStr());
  return state.data.manifest.movies
    .filter((m) => { const d = dayNumber(m.releaseDate) - today; return d >= -7 && d <= 21; })
    .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate) || a.title.localeCompare(b.title));
}

/* ---------- field helpers ---------- */

function setLocStatus(text, { error = false } = {}) {
  el.locStatus.textContent = text;
  el.locStatus.classList.toggle('support--error', error);
}

function validateParty() {
  const raw = el.party.value.trim();
  const n = Number(raw);
  const ok = raw !== '' && Number.isInteger(n) && n >= 1 && n <= 12;
  el.partyError.hidden = ok;
  el.party.setAttribute('aria-invalid', String(!ok));
  if (!ok) el.partyError.textContent = raw === '' ? 'Enter how many seats you need.' : 'Use a whole number from 1 to 12.';
  return ok ? n : null;
}

async function resolveZip() {
  const zip = el.zip.value;
  setLocStatus('Looking up ZIP…');
  try {
    const place = await lookupZip(zip);
    if (el.zip.value !== zip) return null; // user kept typing
    state.coords = { ...place, source: 'zip', zip };
    setLocStatus(place.label);
    persist();
    return state.coords;
  } catch (err) {
    if (el.zip.value === zip) { state.coords = null; setLocStatus(err.message, { error: true }); }
    return null;
  }
}

/* ---------- search ---------- */

async function gatherPool(s, movie, onProgress) {
  const theatres = state.data.manifest.theatres;
  let candidates;
  let where;
  if (s.mode === 'theatre') {
    const t = theatres.find((x) => x.id === s.theatreId);
    candidates = t ? [{ theatre: t, distance: null }] : [];
    where = t ? t.name : 'No theatre selected';
  } else {
    let coords = state.coords;
    if (!coords && /^\d{5}$/.test(s.zip)) coords = await resolveZip();
    if (!coords) throw Object.assign(new Error('Enter a ZIP code or use your location.'), { code: 'no-location' });
    candidates = theatres
      .map((t) => ({ theatre: t, distance: haversineMiles(coords.lat, coords.lng, t.lat, t.lng) }))
      .filter((c) => c.distance <= s.radius);
    where = `${candidates.length} theatre${candidates.length === 1 ? '' : 's'} within ${s.radius} mi of ${coords.label}`;
  }
  const visible = candidates.filter((c) => !state.hidden.has(c.theatre.id));
  const hiddenCount = candidates.length - visible.length;

  let done = 0;
  const settled = await Promise.all(visible.map((c) =>
    state.data.getTheatre(c.theatre.id).then(
      (file) => ({ ...c, file }),
      () => ({ ...c, file: null }),
    ).finally(() => { done++; onProgress?.(12 + (88 * done) / Math.max(1, visible.length)); })));

  const formats = new Set(s.formats);
  const today = todayStr();
  const rel = dayNumber(movie.releaseDate);
  const items = [];
  for (const c of settled) {
    if (!c.file) continue;
    for (const showtime of c.file.showtimes) {
      if (showtime.movieId !== movie.id) continue;
      const local = parseLocal(showtime.startsAt);
      const d = local.dayNum - rel;
      if (d < (s.previews ? -3 : 0) || d > s.windowDays) continue;
      if (local.date < today) continue;
      if (formats.size && !formats.has(showtime.format)) continue;
      items.push({ showtime, movie, theatre: c.theatre, distance: c.distance });
    }
  }
  return {
    items, where, hiddenCount, candidates: candidates.length,
    failed: settled.filter((c) => !c.file).length,
  };
}

function cardContext(s, partySize) {
  return {
    todayStr: todayStr(),
    showDistance: s.mode === 'nearby',
    partySize,
    isSaved: (id) => state.saved.has(id),
    onSave: toggleSaved,
    onCopy: copyLink,
    onShare: shareItem,
    onHide: hideTheatre,
    onCalendar: downloadIcs,
  };
}

function setHead({ title, lines = [], extra }) {
  el.head.replaceChildren(
    h('h2', { class: 'results__title' }, title),
    ...lines.map((line) => h('p', { class: 'support' }, line)),
    ...(extra ? [extra] : []),
  );
}

function showLoading() {
  el.results.dataset.state = 'loading';
  el.results.replaceChildren(...skeletonCards(3));
  setHead({ title: 'Looking for showings…' });
}

function commit(nodes) {
  const loading = el.results.dataset.state === 'loading';
  el.results.dataset.state = 'ready';
  if (loading) handoff(el.results, nodes); else flipReplace(el.results, nodes);
}

async function runSearch({ explicit = false, initial = false } = {}) {
  const run = ++state.runId;
  const s = readForm();
  persist();
  const partySize = validateParty();
  if (partySize == null) return;
  const movie = state.data.manifest.movies.find((m) => m.id === s.movieId);
  if (!movie) {
    setHead({ title: 'No movies to show' });
    commit([statusBlock({ iconName: 'movie', title: 'No movies in the release window', body: 'Nothing opens within the next three weeks, or opened in the last week.' })]);
    return;
  }
  state.searched = true;
  if (explicit && state.tab !== 'results') selectTab('results');
  const paced = explicit || initial;
  if (explicit) progress.start();
  if (paced) showLoading();
  const hold = paced ? wait(explicit ? 520 : 420) : Promise.resolve();

  let pool;
  try {
    pool = await gatherPool(s, movie, explicit ? (p) => progress.set(p) : null);
  } catch (err) {
    await hold;
    if (run !== state.runId) return;
    if (explicit) progress.reset();
    setLocStatus(err.message, { error: true });
    setHead({ title: 'Where should we look?' });
    commit([statusBlock({
      iconName: 'location', title: 'Add a location',
      body: 'Enter a ZIP code or share your location, then press Find showings.',
    })]);
    return;
  }

  const params = {
    partySize,
    windowDays: s.windowDays,
    slider: s.balance / 100,
    minFit: s.minFit,
    demandMult: CONFIG.demandLevels[s.demand] ?? 1,
    now: Date.now(),
  };
  const { main, lowerOdds } = rankShowings(pool.items, params);
  await hold;
  if (run !== state.runId) return; // a newer search replaced this one

  const fallback = main.length === 0 && lowerOdds.length > 0;
  const shown = (fallback ? lowerOdds : main).slice(0, RESULT_LIMIT);
  const ctx = cardContext(s, partySize);

  const lines = [`${pool.where} · party of ${partySize} · ${pool.items.length} showing${pool.items.length === 1 ? '' : 's'} checked`];
  if (pool.failed) lines.push(`${pool.failed} theatre${pool.failed === 1 ? '' : 's'} could not be loaded and ${pool.failed === 1 ? 'was' : 'were'} skipped.`);
  const extra = pool.hiddenCount || state.hidden.size
    ? h('p', { class: 'support' },
      `${state.hidden.size} hidden theatre${state.hidden.size === 1 ? '' : 's'}. `,
      h('button', { type: 'button', class: 'link', onclick: showAllTheatres }, 'Show all'))
    : null;

  const nodes = [];
  if (pool.candidates === 0) {
    nodes.push(statusBlock({
      iconName: 'location', title: `No theatres within ${s.radius} miles`,
      body: 'Try a wider radius.',
      action: s.radius < 50 ? { label: 'Widen to 50 miles', onClick: () => { sliders.radius.setValue(50); persist(); runSearch({ explicit: true }); } } : null,
    }));
  } else if (pool.items.length === 0) {
    nodes.push(statusBlock({
      iconName: 'event', title: 'No showings in this window',
      body: pool.candidates && !pool.items.length && pool.hiddenCount === pool.candidates
        ? 'Every theatre here is hidden.'
        : 'Try more days after release, or clear the format filter.',
    }));
  } else if (shown.length === 0) {
    nodes.push(statusBlock({ iconName: 'event', title: 'Everything has already started', body: 'Showings in this window are all in the past. Try a longer window.' }));
  } else {
    if (fallback) {
      nodes.push(h('div', { class: 'list__note' },
        h('h3', {}, 'Best of what’s left — lower odds'),
        h('p', {}, `Nothing reaches your ${Math.round(s.minFit * 100)}% minimum chance that ${partySize} sit together. These are the closest.`)));
    }
    shown.forEach((item, i) => nodes.push(buildCard(item, { ...ctx, rank: i + 1 })));
    if (!fallback && main.length > RESULT_LIMIT) {
      lines.push(`Showing the top ${RESULT_LIMIT} of ${main.length} that fit.`);
    }
  }

  setHead({ title: `Best showings for ${movie.title}`, lines, extra });
  commit(nodes);
  if (explicit) {
    progress.finish();
    if (matchMedia('(max-width: 959px)').matches) {
      $('#results-panel').scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }
  }
}

const scheduleSearch = debounce(() => runSearch(), 90);

/* ---------- saved showings ---------- */

function snapshotOf(item) {
  return {
    id: item.showtime.id,
    title: item.movie.title,
    theatreName: item.theatre.name,
    startsAt: item.showtime.startsAt,
    format: item.showtime.format,
    bookingUrl: item.showtime.bookingUrl,
  };
}

function updateSavedCount() {
  const n = state.saved.size;
  el.savedCount.textContent = String(n);
  el.savedCount.hidden = n === 0;
  store.set(STORAGE_KEYS.saved, [...state.saved.values()]);
}

function toggleSaved(itemOrSnap, on) {
  const id = itemOrSnap.id ?? itemOrSnap.showtime.id;
  if (on) state.saved.set(id, itemOrSnap.showtime ? snapshotOf(itemOrSnap) : itemOrSnap);
  else state.saved.delete(id);
  updateSavedCount();
  if (state.tab === 'saved' && !on) setTimeout(renderSaved, 420); // let the heart drain first
}

function renderSaved() {
  const rows = [...state.saved.values()].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const ctx = { todayStr: todayStr(), onSave: toggleSaved };
  const nodes = rows.length
    ? rows.map((r) => buildSavedRow(r, ctx))
    : [statusBlock({ iconName: 'movie', title: 'Nothing saved yet', body: 'Tap the heart on a showing to keep it here.' })];
  flipReplace(el.saved, nodes);
}

/* ---------- card actions ---------- */

async function copyLink(url) {
  try { await navigator.clipboard.writeText(url); toast('Seat-map link copied'); } catch { toast('Could not copy the link here'); }
}

async function shareItem(item) {
  const url = item.showtime.bookingUrl;
  const data = { title: item.movie.title, text: `${item.movie.title} at ${item.theatre.name}`, url };
  if (navigator.share) { try { await navigator.share(data); } catch { /* user cancelled */ } } else copyLink(url);
}

function hideTheatre(theatre) {
  state.hidden.add(theatre.id);
  store.set(STORAGE_KEYS.hidden, [...state.hidden]);
  toast(`Hid ${theatre.name}`, {
    action: 'Undo',
    onAction: () => { state.hidden.delete(theatre.id); store.set(STORAGE_KEYS.hidden, [...state.hidden]); runSearch(); },
  });
  runSearch();
}

function showAllTheatres() {
  state.hidden.clear();
  store.set(STORAGE_KEYS.hidden, []);
  runSearch();
}

/* ---------- tabs ---------- */

function selectTab(name, { focus = false } = {}) {
  state.tab = name;
  const isResults = name === 'results';
  el.tabResults.setAttribute('aria-selected', String(isResults));
  el.tabSaved.setAttribute('aria-selected', String(!isResults));
  el.tabResults.tabIndex = isResults ? 0 : -1;
  el.tabSaved.tabIndex = isResults ? -1 : 0;
  tabGlider.to((isResults ? el.tabResults : el.tabSaved).querySelector('.tab__label'), true);
  const show = isResults ? el.results : el.saved;
  const hide = isResults ? el.saved : el.results;
  hide.hidden = true;
  show.hidden = false;
  el.head.hidden = !isResults;
  if (!isResults) renderSaved();
  if (!prefersReducedMotion()) show.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.05, .7, .1, 1)' });
  if (focus) (isResults ? el.tabResults : el.tabSaved).focus();
}

/* ---------- reset ---------- */

function resetEverything() {
  state.hidden.clear();
  store.set(STORAGE_KEYS.hidden, []);
  el.zip.value = '';
  const s = defaultSettings(moviesInWindow(), state.data.manifest.theatres);
  state.movieId = s.movieId;
  applySettings(s);
  renderMovieList(el.movieList, moviesInWindow(), state.movieId, todayStr());
  persist();
  toast('Settings reset');
  if (state.searched) runSearch({ explicit: false, initial: true });
}

/* ---------- wiring ---------- */

function wire() {
  // 4. tap pill glide (segmented controls)
  for (const seg of document.querySelectorAll('[data-seg]')) initSegmented(seg);

  // 9. velocity tilt sliders
  sliders.radius = initSlider($('#radius').closest('[data-slider]'), { format: (v) => `${v} mi` });
  sliders.balance = initSlider($('#balance').closest('[data-slider]'), {
    format: (v) => (v <= 10 ? 'Soonest' : v < 40 ? 'Leans soon' : v <= 60 ? 'Balanced' : v < 90 ? 'Leans seats' : 'Best seats'),
  });

  // tabs share the glider
  tabGlider = createGlider($('.tabs__ind'), $('.tabs'));
  new ResizeObserver(() => tabGlider.to((state.tab === 'results' ? el.tabResults : el.tabSaved).querySelector('.tab__label'), false)).observe($('.tabs'));
  el.tabResults.addEventListener('click', () => selectTab('results'));
  el.tabSaved.addEventListener('click', () => selectTab('saved'));
  $('.tabs').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    selectTab(state.tab === 'results' ? 'saved' : 'results', { focus: true });
  });

  // 3. magnetic + 6. progress morph on the primary button
  registerMagnetic(el.find);
  progress = createProgressButton(el.find);

  // 2. hold to confirm
  initHold(el.reset, resetEverything);

  // 8. search expand
  initSearchExpand($('#movie-search'), (q) => renderMovieList(el.movieList, moviesInWindow(), state.movieId, todayStr(), q));

  // theme
  el.theme.addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));

  // form behaviour
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (progress.busy) return;
    runSearch({ explicit: true });
  });

  form.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'zip') return;
    if (t.name === 'movie') {
      state.movieId = t.value;
      const movie = state.data.manifest.movies.find((m) => m.id === t.value);
      setSegmented($('[name="demand"]').closest('[data-seg]'), demandKeyForHype(movie?.hype));
    }
    if (t.name === 'mode') setMode(t.value);
    persist();
    if (state.searched) scheduleSearch();
  });

  form.addEventListener('input', (e) => {
    const t = e.target;
    if (t.type === 'range' || t.id === 'party') {
      if (t.id === 'party' && validateParty() == null) return;
      persist();
      if (state.searched) scheduleSearch();
    }
  });

  const stepParty = (delta) => {
    const current = parseInt(el.party.value, 10);
    const base = Number.isFinite(current) ? current : DEFAULTS.partySize;
    el.party.value = String(clamp(base + delta, 1, 12));
    el.party.dispatchEvent(new Event('input', { bubbles: true }));
  };
  $('#party-minus').addEventListener('click', () => stepParty(-1));
  $('#party-plus').addEventListener('click', () => stepParty(1));

  el.zip.addEventListener('input', () => {
    el.zip.value = el.zip.value.replace(/\D/g, '').slice(0, 5);
    if (state.coords?.source === 'zip' && state.coords.zip !== el.zip.value) state.coords = null;
    if (el.zip.value.length === 5) resolveZip().then((c) => { if (c && state.searched) scheduleSearch(); });
    else setLocStatus('');
  });

  el.useLocation.addEventListener('click', async () => {
    setLocStatus('Finding you…');
    try {
      const here = await getBrowserLocation();
      state.coords = { ...here, source: 'geo' };
      el.zip.value = '';
      setLocStatus('Using your location');
      persist();
      if (state.searched) scheduleSearch();
    } catch (err) {
      setLocStatus(err.message, { error: true });
    }
  });
}

async function init() {
  installSpringTokens();
  setTheme(document.documentElement.dataset.theme, false);
  wire();
  updateSavedCount();
  selectTab('results');
  showLoading();

  state.data = await loadData();
  renderBanner(el.banner, state.data.banner);
  el.banner.hidden = false;

  const movies = moviesInWindow();
  const theatres = state.data.manifest.theatres;
  const defaults = defaultSettings(movies, theatres);
  const stored = loadSettings();
  const movieOk = movies.some((m) => m.id === stored.movieId);
  const merged = {
    ...defaults,
    ...stored,
    movieId: movieOk ? stored.movieId : defaults.movieId,
    theatreId: theatres.some((t) => t.id === stored.theatreId) ? stored.theatreId : defaults.theatreId,
    demand: movieOk && stored.demand ? stored.demand : defaults.demand,
    formats: Array.isArray(stored.formats) ? stored.formats : [],
  };
  state.movieId = merged.movieId;
  renderTheatreSelect(el.theatre, theatres, merged.theatreId);
  renderMovieList(el.movieList, movies, state.movieId, todayStr());
  applySettings(merged);

  if (merged.mode === 'nearby' && !state.coords) {
    el.results.dataset.state = 'ready';
    setHead({ title: 'Where should we look?' });
    el.results.replaceChildren(statusBlock({
      iconName: 'location', title: 'Add a location',
      body: 'Enter a ZIP code or share your location, then press Find showings.',
    }));
    return;
  }
  await runSearch({ initial: true });
}

init().catch((err) => {
  console.error(err);
  el.results.dataset.state = 'ready';
  el.results.replaceChildren(statusBlock({
    iconName: 'warning', title: 'Something went wrong loading data',
    body: 'Reload the page to try again.',
  }));
});
