// DOM rendering. Pure functions: data in, elements out. main.js owns state and wiring.
import {
  formatClock, formatDate, parseLocal, dayNumber, WEEKDAYS, toIcsLocal, epochOf,
} from './core/time.js';
import { createHeart, createMenu, registerMagnetic } from './motion.js';
import { odometer } from './fx.js';

/* ---------- icons (Material Symbols outlines, 24px grid) ---------- */

const ICONS = {
  search: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  location: 'M12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm8.94 3A8.994 8.994 0 0 0 13 3.06V1h-2v2.06A8.994 8.994 0 0 0 3.06 11H1v2h2.06A8.994 8.994 0 0 0 11 20.94V23h2v-2.06A8.994 8.994 0 0 0 20.94 13H23v-2h-2.06zM12 19c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z',
  more: 'M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
  open: 'M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z',
  close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  event: 'M17 12h-5v5h5v-5zM16 1v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-1V1h-2zm3 18H5V8h14v11z',
  link: 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z',
  share: 'M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z',
  hide: 'M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46A11.804 11.804 0 0 0 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78 3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z',
  check: 'M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
  movie: 'M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4h-4z',
  dark: 'M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.389 5.389 0 0 1-4.4 2.26 5.403 5.403 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z',
  light: 'M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zM2 13h2c.55 0 1-.45 1-1s-.45-1-1-1H2c-.55 0-1 .45-1 1s.45 1 1 1zm18 0h2c.55 0 1-.45 1-1s-.45-1-1-1h-2c-.55 0-1 .45-1 1s.45 1 1 1zM11 2v2c0 .55.45 1 1 1s1-.45 1-1V2c0-.55-.45-1-1-1s-1 .45-1 1zm0 18v2c0 .55.45 1 1 1s1-.45 1-1v-2c0-.55-.45-1-1-1s-1 .45-1 1zM5.99 4.58a.996.996 0 0 0-1.41 0 .996.996 0 0 0 0 1.41l1.06 1.06c.39.39 1.03.39 1.41 0s.39-1.03 0-1.41L5.99 4.58zm12.37 12.37a.996.996 0 0 0-1.41 0 .996.996 0 0 0 0 1.41l1.06 1.06c.39.39 1.03.39 1.41 0a.996.996 0 0 0 0-1.41l-1.06-1.06zm1.06-10.96a.996.996 0 0 0 0-1.41.996.996 0 0 0-1.41 0l-1.06 1.06c-.39.39-.39 1.03 0 1.41s1.03.39 1.41 0l1.06-1.06zM7.05 18.36a.996.996 0 0 0 0-1.41.996.996 0 0 0-1.41 0l-1.06 1.06c-.39.39-.39 1.03 0 1.41s1.03.39 1.41 0l1.06-1.06z',
  info: 'M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z',
  warning: 'M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z',
  grip: 'M11 18c0 1.1-.9 2-2 2s-2-.9-2-2 .9-2 2-2 2 .9 2 2zm-2-8c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0-6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm6 4c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
  delete: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  seat: 'M4 18v3h3v-3h10v3h3v-6H4zm15-8h3v3h-3zM2 10h3v3H2zm15 3H7V5c0-1.1.9-2 2-2h6c1.1 0 2 .9 2 2v8z',
};

export function icon(name, size = 24) {
  return `<svg class="icon" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false"><path d="${ICONS[name]}"/></svg>`;
}

/* ---------- tiny DOM helper ---------- */

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'html') el.innerHTML = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

/* ---------- small formatters ---------- */

export function pctText(p) {
  if (p >= 0.995) return '99%+';
  if (p > 0 && p < 0.01) return '<1%';
  return `${Math.round(p * 100)}%`;
}

function dayLabel(dateStr, todayStr) {
  const diff = dayNumber(dateStr) - dayNumber(todayStr);
  const base = formatDate(dateStr);
  if (diff === 0) return `Today · ${base}`;
  if (diff === 1) return `Tomorrow · ${base}`;
  return base;
}

export function releaseLabel(releaseDate, todayStr) {
  const d = dayNumber(releaseDate) - dayNumber(todayStr);
  if (d === 0) return 'Opens today';
  if (d === 1) return 'Opens tomorrow';
  if (d > 1) return `Opens in ${d} days`;
  if (d === -1) return 'Out since yesterday';
  return `Out ${-d} days`;
}

const runtimeText = (min) => (min ? `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m` : '');

/* ---------- banner ---------- */

export function renderBanner(node, banner) {
  node.className = `banner banner--${banner.kind}`;
  node.replaceChildren(
    h('span', { class: 'banner__icon', html: icon(banner.kind === 'live' ? 'info' : 'warning', 20) }),
    h('div', { class: 'banner__text' },
      h('p', { class: 'banner__lead' }, banner.text),
      h('p', { class: 'banner__note' }, 'Crowd levels are predictions. Verify on the seat map before you buy.')),
  );
}

/* ---------- movie list + theatre select ---------- */

export function renderMovieList(listEl, movies, selectedId, todayStr, query = '') {
  const q = query.trim().toLowerCase();
  const shown = q ? movies.filter((m) => m.title.toLowerCase().includes(q)) : movies;
  if (shown.length === 0) {
    listEl.replaceChildren(h('p', { class: 'movies__empty' }, q ? `No movie matches “${query.trim()}”.` : 'No movies in the release window.'));
    return;
  }
  listEl.replaceChildren(...shown.map((m, i) => {
    const input = h('input', { type: 'radio', name: 'movie', value: m.id, id: `movie-${i}` });
    input.checked = m.id === selectedId;
    const meta = [formatDate(m.releaseDate), m.rating, runtimeText(m.runtimeMin)].filter(Boolean).join(' · ');
    return h('label', { class: 'movie', for: input.id },
      input,
      h('span', { class: 'movie__radio', 'aria-hidden': 'true' }),
      h('span', { class: 'movie__body' },
        h('span', { class: 'movie__title' }, m.title),
        h('span', { class: 'movie__meta' }, meta)),
      h('span', { class: 'movie__tag' }, releaseLabel(m.releaseDate, todayStr)));
  }));
}

export function renderTheatreSelect(select, theatres, selectedId) {
  const byChain = new Map();
  for (const t of theatres) {
    if (!byChain.has(t.chain)) byChain.set(t.chain, []);
    byChain.get(t.chain).push(t);
  }
  select.replaceChildren(...[...byChain].map(([chain, list]) =>
    h('optgroup', { label: chain }, ...list.map((t) => h('option', { value: t.id }, t.linkOnly ? `${t.name} (link only)` : t.name)))));
  if (selectedId && theatres.some((t) => t.id === selectedId)) select.value = selectedId;
}

/* ---------- seat-map preview ---------- */

export function seatMapPreview(seatMap, highlightIds = []) {
  const highlight = new Set(highlightIds);
  const width = Math.max(...seatMap.rows.map((r) => Math.max(...r.seats.map((s) => s.col))));
  const grid = h('div', { class: 'seatmap__grid', style: `--cols:${width}` });
  for (const row of seatMap.rows) {
    const byCol = new Map(row.seats.map((s) => [s.col, s]));
    for (let c = 1; c <= width; c++) {
      const seat = byCol.get(c);
      const status = seat ? seat.status : 'gap';
      const cls = `seat seat--${status}${seat && highlight.has(seat.id) ? ' is-pick' : ''}`;
      grid.append(h('span', { class: cls, title: seat && status !== 'gap' ? seat.id : null }));
    }
  }
  const ids = [...highlight];
  const label = ids.length ? `Seat map. Recommended seats ${ids[0]} to ${ids.at(-1)}.` : 'Seat map. No block of that size is open.';
  return h('figure', { class: 'seatmap', role: 'img', 'aria-label': label },
    h('div', { class: 'seatmap__screen' }, 'SCREEN'), grid,
    h('figcaption', { class: 'seatmap__legend' },
      h('span', { class: 'key key--pick' }, 'Your seats'), h('span', { class: 'key key--open' }, 'Open'),
      h('span', { class: 'key key--taken' }, 'Taken'), h('span', { class: 'key key--wc' }, 'Wheelchair')));
}

/* ---------- result card ---------- */

function seatStrip(occ) {
  const total = 20;
  const taken = Math.round(occ * total);
  const strip = h('div', {
    class: `seats${occ >= 0.8 ? ' is-packed' : ''}`, role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': '100',
    'aria-valuenow': String(Math.round(occ * 100)), 'aria-label': 'Predicted share of seats taken',
  });
  for (let i = 0; i < total; i++) strip.append(h('span', { class: i < taken ? 'is-taken' : '', style: `--n:${i}` }));
  return strip;
}

function icsFor(item) {
  const { showtime, movie, theatre } = item;
  const pad = (n) => String(n).padStart(2, '0');
  // Shift the end instant into the written (theatre-local) clock so DTSTART/DTEND agree.
  const m = /([+-])(\d{2}):(\d{2})$/.exec(showtime.startsAt);
  const offsetMin = m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  const endMs = epochOf(showtime.startsAt) + (movie.runtimeMin ?? 120) * 60000 + offsetMin * 60000;
  const e = new Date(endMs);
  const endStamp = `${e.getUTCFullYear()}${pad(e.getUTCMonth() + 1)}${pad(e.getUTCDate())}T${pad(e.getUTCHours())}${pad(e.getUTCMinutes())}00`;
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Seat Finder//EN', 'BEGIN:VEVENT',
    `UID:${showtime.id}@seat-finder`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART:${toIcsLocal(showtime.startsAt)}`, `DTEND:${endStamp}`,
    `SUMMARY:${movie.title}`, `LOCATION:${theatre.name}${theatre.address ? `, ${theatre.address}` : ''}`,
    `DESCRIPTION:Seat map: ${showtime.bookingUrl}`, 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
}

export function downloadIcs(item) {
  const blob = new Blob([icsFor(item)], { type: 'text/calendar' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: `${item.movie.title.replace(/\W+/g, '-').toLowerCase()}.ics` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A value that rolls like an odometer when it changes (see fx.js). */
function rolling(text, key, tag = 'strong') {
  const node = document.createElement(tag);
  odometer(node, text, key);
  return node;
}

/**
 * @param item  ranked item { showtime, movie, theatre, distance, eval }
 * @param ctx   { rank, todayStr, showDistance, isSaved, onSave(item, on), onCopy(url), onShare(item), onHide(theatre), onCalendar(item) }
 */
export function buildCard(item, ctx) {
  const { showtime, movie, theatre, distance, eval: ev } = item;
  const local = parseLocal(showtime.startsAt);
  const verified = ev.confidence === 'verified';
  const counted = ev.confidence === 'counted';
  const timeText = formatClock(showtime.startsAt);

  const heart = createHeart({
    pressed: ctx.isSaved(showtime.id),
    label: `Save ${movie.title} at ${timeText}`,
    onToggle: (on) => ctx.onSave(item, on),
  });
  const more = h('button', { type: 'button', class: 'icon-btn', 'aria-label': `More options for the ${timeText} showing`, html: icon('more') });
  createMenu(more, () => [
    { label: 'Add to calendar', icon: icon('event', 20), onSelect: () => ctx.onCalendar(item) },
    { label: 'Copy seat-map link', icon: icon('link', 20), onSelect: () => ctx.onCopy(showtime.bookingUrl) },
    { label: 'Share', icon: icon('share', 20), onSelect: () => ctx.onShare(item) },
    { label: `Hide ${theatre.name}`, icon: icon('hide', 20), onSelect: () => ctx.onHide(theatre), danger: true },
  ]);

  const chips = [h('span', { class: 'chip-static' }, showtime.format)];
  if (ctx.showDistance && distance != null) chips.push(h('span', { class: 'chip-static' }, `${distance.toFixed(1)} mi`));
  if (ev.preview) chips.push(h('span', { class: 'chip-static chip-static--accent' }, 'Early access'));
  if (theatre.ok === false) chips.push(h('span', { class: 'chip-static chip-static--warn' }, 'Stale data'));

  const link = h('a', {
    class: 'btn btn--filled btn--magnetic', href: showtime.bookingUrl, target: '_blank', rel: 'noopener noreferrer',
    'aria-label': `Check seat map for ${movie.title} at ${timeText} (opens in a new tab)`,
  }, h('span', { class: 'btn__label', html: `Check seat map ${icon('open', 18)}` }));
  registerMagnetic(link);

  const card = h('article', { class: `card${verified ? ' is-verified' : ''}`, dataset: { id: showtime.id } },
    h('header', { class: 'card__head' },
      h('span', { class: 'rank', 'aria-label': `Rank ${ctx.rank}` }, String(ctx.rank)),
      h('div', { class: 'card__when' },
        h('span', { class: 'card__time' }, timeText),
        h('span', { class: 'card__date' }, dayLabel(local.date, ctx.todayStr))),
      h('div', { class: 'card__tools' }, heart, more)),
    h('div', { class: 'card__where' },
      h('span', { class: 'card__theatre' }, theatre.name),
      h('div', { class: 'card__chips' }, ...chips)),
    h('dl', { class: 'metrics' },
      h('div', { class: 'metric metric--crowd' },
        h('dt', {}, verified || counted ? 'Seats taken' : 'Predicted crowd'),
        h('dd', {}, rolling(`${Math.round(ev.occ * 100)}%`, `${showtime.id}:occ`), seatStrip(ev.occ))),
      h('div', { class: 'metric' },
        h('dt', {}, `Chance ${ctx.partySize} sit together`),
        h('dd', {}, verified ? h('strong', {}, ev.pFit ? 'Open' : 'None') : rolling(pctText(ev.pFit), `${showtime.id}:fit:${ctx.partySize}`))),
      h('div', { class: 'metric' },
        h('dt', {}, 'Seat quality'),
        h('dd', {}, h('strong', {}, ev.qualityLabel)))),
    verified ? seatMapPreview(showtime.seatMap, ev.block?.seatIds ?? []) : null,
    h('footer', { class: 'card__foot' },
      h('div', { class: 'card__meta' },
        h('span', {
          class: `badge ${verified ? 'badge--verified' : counted ? 'badge--counted' : 'badge--estimate'}`,
          title: counted ? 'Real seat count from the theatre; where the open seats are is estimated' : null,
          html: `${verified ? icon('check', 16) : ''}${verified ? 'Verified' : counted ? 'Live count' : 'Estimate'}`,
        }),
        h('span', { class: 'score', title: 'Rank score: higher is better' }, 'Score ', rolling(String(Math.round(ev.score)), `${showtime.id}:score`, 'span'))),
      link),
    h('details', { class: 'why' }, h('summary', {}, 'Why this rank'), h('p', {}, ev.why)));
  return card;
}

/* ---------- saved list ---------- */

export function buildSavedRow(snap, ctx) {
  const local = parseLocal(snap.startsAt);
  const past = epochOf(snap.startsAt) <= Date.now();
  const heart = createHeart({
    pressed: true, label: `Remove ${snap.title} at ${formatClock(snap.startsAt)} from saved`,
    onToggle: (on) => ctx.onSave(snap, on),
  });
  const link = past ? null : h('a', {
    class: 'btn btn--tonal', href: snap.bookingUrl, target: '_blank', rel: 'noopener noreferrer',
  }, h('span', { class: 'btn__label', html: `Seat map ${icon('open', 18)}` }));
  const grip = h('button', {
    type: 'button', class: 'saved__grip icon-btn', 'aria-label': `Reorder ${snap.title} at ${formatClock(snap.startsAt)}. Press up or down arrow to move.`,
    html: icon('grip'),
  });
  // Swipe left on the face to reveal this tray; swiping all the way removes the row.
  const tray = h('div', { class: 'saved__tray' },
    past ? null : h('a', { class: 'saved__act', href: snap.bookingUrl, target: '_blank', rel: 'noopener noreferrer', html: `${icon('open', 20)}<span>Seat map</span>` }),
    h('button', { type: 'button', class: 'saved__act saved__act--danger', onclick: () => ctx.onRemoveRow(snap.id), html: `${icon('delete', 20)}<span>Remove</span>` }));
  return h('article', { class: `saved${past ? ' is-past' : ''}`, dataset: { id: snap.id } },
    tray,
    h('div', { class: 'saved__face' },
      grip,
      h('div', { class: 'saved__main' },
        h('span', { class: 'saved__title' }, snap.title),
        h('span', { class: 'saved__when' }, `${dayLabel(local.date, ctx.todayStr)} · ${formatClock(snap.startsAt)} · ${snap.format}`),
        h('span', { class: 'saved__where' }, snap.theatreName, past ? ' · Already started' : '')),
      h('div', { class: 'saved__tools' }, link, heart)));
}

/* ---------- states ---------- */

export function skeletonCards(n = 4) {
  return Array.from({ length: n }, () => h('div', { class: 'card card--skeleton', 'aria-hidden': 'true' },
    h('div', { class: 'skel skel--time' }), h('div', { class: 'skel skel--line' }),
    h('div', { class: 'skel-row' }, h('div', { class: 'skel skel--metric' }), h('div', { class: 'skel skel--metric' }), h('div', { class: 'skel skel--metric' })),
    h('div', { class: 'skel skel--btn' })));
}

export function statusBlock({ iconName = 'info', title, body, action }) {
  return h('div', { class: 'status' },
    h('span', { class: 'status__icon', html: icon(iconName, 28) }),
    h('h3', { class: 'status__title' }, title),
    body ? h('p', { class: 'status__body' }, body) : null,
    action?.href
      ? h('a', { class: 'btn btn--tonal', href: action.href, target: '_blank', rel: 'noopener noreferrer' }, h('span', { class: 'btn__label' }, action.label))
      : action ? h('button', { type: 'button', class: 'btn btn--tonal', onclick: action.onClick }, h('span', { class: 'btn__label' }, action.label)) : null);
}

/** Theatres we list but cannot rank, because their chain does not allow automated access. */
export function uncheckedPanel(items, { showDistance, limit = 8 } = {}) {
  const sorted = [...items].sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0));
  const chains = [...new Set(sorted.map((c) => c.theatre.chain))];
  const shown = sorted.slice(0, limit);
  return h('div', { class: 'list__note unchecked' },
    h('h3', {}, 'Not covered'),
    h('p', {}, `${chains.join(' and ')} ${chains.length === 1 ? 'does' : 'do'}n’t allow automated access, so these theatres can’t be ranked. Check their own sites.`),
    h('ul', { class: 'unchecked__list' }, ...shown.map((c) => h('li', {},
      h('a', { href: c.theatre.url, target: '_blank', rel: 'noopener noreferrer' }, c.theatre.name),
      showDistance && c.distance != null ? h('span', { class: 'unchecked__dist' }, `${c.distance < 10 ? c.distance.toFixed(1) : Math.round(c.distance)} mi`) : null))),
    sorted.length > shown.length ? h('p', { class: 'unchecked__more' }, `and ${sorted.length - shown.length} more`) : null);
}

export const weekdayName = (dow) => WEEKDAYS[dow];
