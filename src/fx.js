// Second set of micro-interactions (part 2 of the reference video). Each maps to one of its ten transitions:
//  1 dark-mode ink wipe   -> inkWipe
//  2 number odometer      -> odometer / playOdometers
//  3 text decode          -> decodeText
//  4 drag lift            -> enableSavedList (reorder)
//  5 avatar fan-out       -> renderPartyStack
//  6 toast stack          -> createToaster
//  7 swipe actions        -> enableSavedList (swipe)
//  8 checkmark draw       -> checkSvg
//  9 carousel depth       -> deliberately not used (see DECISIONS.md)
// 10 delete collapse      -> collapseOut
// Everything respects prefers-reduced-motion.
import { prefersReducedMotion, wait } from './motion.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const cssVar = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
const spring = () => ({ easing: cssVar('--spring-snappy', 'cubic-bezier(.2, 0, 0, 1)'), duration: parseInt(cssVar('--spring-snappy-dur', '420'), 10) || 420 });
const gentle = () => ({ easing: cssVar('--spring-gentle', 'cubic-bezier(.2, 0, 0, 1)'), duration: parseInt(cssVar('--spring-gentle-dur', '600'), 10) || 600 });

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

/* ---------- 1. dark mode ink wipe ---------- */

/**
 * Ink spreads from `origin` ({x, y} in viewport px) in the new theme's background colour, and the theme is swapped
 * underneath once the page is covered. `swap` must switch the theme synchronously. Returns when the wipe is done.
 */
export async function inkWipe(origin, swap, { colorOf } = {}) {
  if (prefersReducedMotion()) { swap(); return; }
  const w = window.innerWidth, h = window.innerHeight;
  const reach = Math.hypot(Math.max(origin.x, w - origin.x), Math.max(origin.y, h - origin.y));
  const color = colorOf?.() ?? '#000';

  const svg = svgEl('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, class: 'ink', 'aria-hidden': 'true' });
  const defs = svgEl('defs');
  const filter = svgEl('filter', { id: 'ink-goo', x: '-20%', y: '-20%', width: '140%', height: '140%', 'color-interpolation-filters': 'sRGB' });
  filter.append(
    svgEl('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: '9', result: 'b' }),
    svgEl('feColorMatrix', { in: 'b', values: '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10' }),
  );
  defs.append(filter);
  const g = svgEl('g', { filter: 'url(#ink-goo)', fill: color });
  svg.append(defs, g);

  const blob = (r) => { const c = svgEl('circle', { cx: origin.x, cy: origin.y, r }); c.style.transformBox = 'fill-box'; c.style.transformOrigin = 'center'; g.append(c); return c; };
  const main = blob(40);
  const drops = Array.from({ length: 11 }, (_, i) => {
    const angle = (i / 11) * Math.PI * 2 + Math.random() * 0.5;
    const dist = 90 + Math.random() * 190;
    return { node: blob(7 + Math.random() * 15), dx: Math.cos(angle) * dist, dy: Math.sin(angle) * dist, delay: Math.random() * 120 };
  });
  document.body.append(svg);

  const total = clamp(520 + reach * 0.55, 760, 1150);
  const scale = (reach * 1.25) / 40;
  const grow = main.animate(
    [{ transform: 'scale(.15)' }, { transform: 'scale(.9)', offset: 0.18 }, { transform: `scale(${scale})` }],
    { duration: total, easing: 'cubic-bezier(.5, 0, .2, 1)', fill: 'forwards' },
  );
  for (const d of drops) {
    d.node.animate(
      [{ transform: 'translate(0, 0) scale(.4)' }, { transform: `translate(${d.dx}px, ${d.dy}px) scale(1.1)`, offset: 0.55 },
        { transform: `translate(${d.dx * 1.5}px, ${d.dy * 1.5}px) scale(${scale * 0.7})` }],
      { duration: total * 0.85, delay: d.delay, easing: 'cubic-bezier(.2, .7, .3, 1)', fill: 'forwards' },
    );
  }
  await wait(total * 0.72);
  swap();
  await grow.finished.catch(() => {});
  await svg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'linear', fill: 'forwards' }).finished.catch(() => {});
  svg.remove();
}

/* ---------- 2. number odometer ---------- */

const odoMemory = new Map();
const DIGITS = '0123456789';
const ODO_H = 1.15; // em, must match .odo in styles.css

/**
 * Turn `host` into a rolling-digit readout. `key` remembers the last value so a changed number rolls from the old
 * one; a brand-new number rolls up from zero. Non-digits (%, text) stay still. Screen readers get the plain text.
 */
export function odometer(host, text, key) {
  const from = key ? odoMemory.get(key) : undefined;
  if (key) odoMemory.set(key, text);
  host.textContent = '';
  const sr = document.createElement('span');
  sr.className = 'sr-only';
  sr.textContent = text;
  const vis = document.createElement('span');
  vis.className = 'odo';
  vis.setAttribute('aria-hidden', 'true');
  const startText = from && from.length === text.length ? from : text.replace(/\d/g, '0');
  [...text].forEach((ch, i) => {
    if (!/\d/.test(ch)) { const s = document.createElement('span'); s.className = 'odo__fixed'; s.textContent = ch; vis.append(s); return; }
    const col = document.createElement('span');
    col.className = 'odo__col';
    const strip = document.createElement('span');
    strip.className = 'odo__strip';
    strip.dataset.to = ch;
    strip.dataset.from = /\d/.test(startText[i] ?? '') ? startText[i] : '0';
    for (const d of DIGITS) { const s = document.createElement('span'); s.textContent = d; strip.append(s); }
    strip.style.transform = `translateY(${-Number(ch) * ODO_H}em)`;
    col.append(strip);
    vis.append(col);
  });
  host.append(sr, vis);
}

/** Start every pending roll inside `root` (call after the nodes are in the document). */
export function playOdometers(root, { stagger = 28 } = {}) {
  if (prefersReducedMotion()) return;
  const strips = [...root.querySelectorAll('.odo__strip')].filter((s) => s.dataset.from !== s.dataset.to);
  const { easing, duration } = gentle();
  strips.forEach((strip, i) => {
    const a = -Number(strip.dataset.from) * ODO_H, b = -Number(strip.dataset.to) * ODO_H;
    strip.animate([{ transform: `translateY(${a}em)` }, { transform: `translateY(${b}em)` }],
      { duration: duration + 120, delay: Math.min(i, 24) * stagger, easing, fill: 'backwards' });
    strip.dataset.from = strip.dataset.to;
  });
}

/* ---------- 3. text decode ---------- */

const GLYPHS = '!<>-_\\/[]{}=+*^?#%&01';

/** Scramble `el`'s text into `text`, resolving left to right. The real text stays available to screen readers. */
export function decodeText(el, text, { duration = 640 } = {}) {
  el.dataset.decoding = String(Number(el.dataset.decoding ?? 0) + 1);
  const id = el.dataset.decoding;
  if (prefersReducedMotion() || !text) { el.textContent = text; return; }
  el.textContent = '';
  const sr = document.createElement('span');
  sr.className = 'sr-only';
  sr.textContent = text;
  const vis = document.createElement('span');
  vis.setAttribute('aria-hidden', 'true');
  el.append(sr, vis);
  const chars = [...text];
  const at = chars.map((_, i) => (i / chars.length) * duration * 0.7 + Math.random() * duration * 0.3);
  const t0 = performance.now();
  const frame = (now) => {
    if (el.dataset.decoding !== id) return; // a newer decode took over
    const t = now - t0;
    let done = 0;
    vis.replaceChildren(...chars.map((ch, i) => {
      const s = document.createElement('span');
      if (ch === ' ' || t >= at[i]) { s.textContent = ch; done++; } else { s.textContent = GLYPHS[(Math.random() * GLYPHS.length) | 0]; s.className = 'decode__noise'; }
      return s;
    }));
    if (done < chars.length) requestAnimationFrame(frame); else vis.textContent = text;
  };
  requestAnimationFrame(frame);
}

/* ---------- 8. checkmark draw ---------- */

/** A circle then a tick, both drawn as strokes. Returns an <svg>; the draw starts when it is in the page. */
export function checkSvg({ size = 20, circle = true } = {}) {
  const svg = svgEl('svg', { viewBox: '0 0 24 24', width: size, height: size, class: 'check-draw', 'aria-hidden': 'true', focusable: 'false' });
  const ring = svgEl('circle', { cx: 12, cy: 12, r: 10, pathLength: 1 });
  const tick = svgEl('path', { d: 'M7 12.5l3.2 3.2L17 9', pathLength: 1 });
  if (circle) svg.append(ring);
  svg.append(tick);
  for (const p of [ring, tick]) { p.style.strokeDasharray = '1'; p.style.strokeDashoffset = '0'; }
  if (!prefersReducedMotion()) {
    requestAnimationFrame(() => {
      if (circle) ring.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 380, easing: 'cubic-bezier(.3, 0, .2, 1)', fill: 'backwards' });
      tick.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 300, delay: circle ? 300 : 0, easing: 'cubic-bezier(.3, 0, .2, 1)', fill: 'backwards' });
    });
  }
  return svg;
}

/* ---------- 6. toast stack ---------- */

/**
 * Stacked toasts: the newest sits in front, older ones peek out behind it, and hovering (or focusing) fans the
 * stack out so each can be read. Each toast has its own timer; the timers pause while the stack is open.
 */
export function createToaster(root, { max = 4 } = {}) {
  const items = [];
  let open = false;

  const layout = () => {
    let y = 0;
    const list = [...items].reverse(); // front first
    list.forEach((t, depth) => {
      const h = t.node.offsetHeight || 48;
      const shown = open ? y : depth * 9;
      t.node.style.setProperty('--y', `${-shown}px`);
      t.node.style.setProperty('--s', open ? 1 : String(1 - depth * 0.045));
      t.node.style.setProperty('--o', open || depth < 3 ? (open ? 1 : 1 - depth * 0.2) : 0);
      t.node.style.zIndex = String(100 - depth);
      t.node.inert = !open && depth > 0;
      y += h + 8;
    });
    root.style.setProperty('--stack-h', `${open ? y : (items.at(-1)?.node.offsetHeight ?? 0) + Math.min(items.length - 1, 2) * 9}px`);
  };
  const setOpen = (v) => { if (open !== v) { open = v; layout(); for (const t of items) open ? t.pause() : t.resume(); } };
  root.addEventListener('pointerenter', () => setOpen(true));
  root.addEventListener('pointerleave', () => setOpen(false));
  root.addEventListener('focusin', () => setOpen(true));
  root.addEventListener('focusout', (e) => { if (!root.contains(e.relatedTarget)) setOpen(false); });

  function dismiss(t) {
    const i = items.indexOf(t);
    if (i < 0) return;
    items.splice(i, 1);
    clearTimeout(t.timer);
    t.node.classList.add('is-leaving');
    layout();
    setTimeout(() => t.node.remove(), 300);
    if (!items.length) setOpen(false);
  }

  return function toast(text, { action, onAction, kind } = {}) {
    const node = document.createElement('div');
    node.className = `toast${kind === 'success' ? ' toast--success' : ''}`;
    const msg = document.createElement('span');
    msg.className = 'toast__text';
    msg.textContent = text;
    if (kind === 'success') node.append(checkSvg({ size: 20 }));
    node.append(msg);
    const t = { node, timer: 0, left: action ? 6500 : 3800, started: 0 };
    t.resume = () => { t.started = performance.now(); clearTimeout(t.timer); t.timer = setTimeout(() => dismiss(t), t.left); };
    t.pause = () => { clearTimeout(t.timer); t.left = Math.max(1500, t.left - (performance.now() - t.started)); };
    if (action) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast__action';
      btn.textContent = action;
      btn.addEventListener('click', () => { dismiss(t); onAction?.(); });
      node.append(btn);
    }
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'toast__close';
    close.setAttribute('aria-label', 'Dismiss');
    close.textContent = '×';
    close.addEventListener('click', () => dismiss(t));
    node.append(close);

    items.push(t);
    root.append(node);
    while (items.length > max) dismiss(items[0]);
    node.classList.add('is-entering');
    layout();
    requestAnimationFrame(() => requestAnimationFrame(() => node.classList.remove('is-entering')));
    if (!open) t.resume();
    return () => dismiss(t);
  };
}

/* ---------- 5. avatar fan-out ---------- */

const TONES = ['primary', 'secondary', 'tertiary', 'error'];

/** A stack of `n` seat tokens, overlapped at rest and fanned out while hovered or focused within `scope`. */
export function renderPartyStack(host, n, { scope = host } = {}) {
  const count = clamp(Number.isFinite(n) ? Math.round(n) : 0, 0, 12);
  host.style.setProperty('--n', String(count));
  const live = () => [...host.children].filter((c) => !c.classList.contains('is-gone'));
  const have = live().length;
  for (let i = have; i < count; i++) {
    const t = document.createElement('span');
    t.className = `seatchip seatchip--${TONES[i % TONES.length]}`;
    t.style.setProperty('--i', String(i));
    t.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 18v3h3v-3h10v3h3v-6H4zm15-8h3v3h-3zM2 10h3v3H2zm15 3H7V5c0-1.1.9-2 2-2h6c1.1 0 2 .9 2 2v8z"/></svg>';
    host.append(t);
    if (!prefersReducedMotion() && have > 0) t.animate([{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { ...spring(), fill: 'backwards' });
  }
  const now = live();
  for (let i = now.length - 1; i >= count; i--) {
    const t = now[i];
    if (prefersReducedMotion()) { t.remove(); continue; }
    t.classList.add('is-gone');
    t.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(0)', opacity: 0 }], { duration: 160, easing: 'ease-in', fill: 'forwards' }).finished.then(() => t.remove(), () => t.remove());
  }
  if (!host.dataset.wired) {
    host.dataset.wired = '1';
    const set = (v) => host.classList.toggle('is-fanned', v);
    scope.addEventListener('pointerenter', () => set(true));
    scope.addEventListener('pointerleave', () => set(false));
    scope.addEventListener('focusin', () => set(true));
    scope.addEventListener('focusout', (e) => { if (!scope.contains(e.relatedTarget)) set(false); });
  }
}

/* ---------- 10. delete collapse ---------- */

/** Slide a row out, then close the gap so the rows below glide up. Resolves when it is gone from the page. */
export async function collapseOut(node) {
  if (prefersReducedMotion()) { node.remove(); return; }
  const h = node.offsetHeight;
  const cs = getComputedStyle(node);
  node.style.pointerEvents = 'none';
  await node.animate([{ transform: node.style.transform || 'none', opacity: 1 }, { transform: 'translateX(-40%)', opacity: 0 }],
    { duration: 200, easing: 'cubic-bezier(.3, 0, .8, .15)', fill: 'forwards' }).finished.catch(() => {});
  node.style.overflow = 'hidden';
  await node.animate([
    { height: `${h}px`, marginTop: cs.marginTop, marginBottom: cs.marginBottom, paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom },
    { height: '0px', marginTop: '0px', marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px' },
  ], { duration: 280, easing: 'cubic-bezier(.2, 0, 0, 1)', fill: 'forwards' }).finished.catch(() => {});
  node.remove();
}

/* ---------- 4 + 7. saved list: drag to reorder, swipe for actions ---------- */

/**
 * Rows are `.saved` elements with a `.saved__grip` handle and an optional `.saved__tray` behind them.
 *  - drag the grip (or focus it and press Up/Down) to reorder; the row lifts and the others make room
 *  - swipe a row left to reveal its tray; swipe far enough and it is removed
 */
export function enableSavedList(list, { onReorder, onRemove, announce }) {
  const rows = () => [...list.querySelectorAll('.saved')];
  const TRAY = 148, FULL = 230;

  /* -- swipe -- */
  list.addEventListener('pointerdown', (e) => {
    const row = e.target.closest('.saved');
    if (!row || e.target.closest('.saved__grip, a, button, input') || e.button > 0) return;
    const face = row.querySelector('.saved__face');
    if (!face) return;
    const startX = e.clientX, startY = e.clientY;
    const startOffset = Number(face.dataset.x ?? 0);
    let mode = null;
    const move = (ev) => {
      const dx = ev.clientX - startX, dy = ev.clientY - startY;
      if (!mode) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        mode = Math.abs(dx) > Math.abs(dy) ? 'swipe' : 'scroll';
        if (mode === 'swipe') { try { face.setPointerCapture?.(e.pointerId); } catch { /* synthetic or already-released pointer */ } face.style.transition = 'none'; closeOthers(row); }
      }
      if (mode !== 'swipe') return;
      let x = startOffset + dx;
      if (x > 0) x = x * 0.25;
      if (x < -TRAY) x = -TRAY + (x + TRAY) * 0.6; // resistance past the tray
      face.style.transform = `translateX(${x}px)`;
      face.dataset.live = String(x);
      row.classList.toggle('is-armed', x < -FULL * 0.78);
    };
    const end = () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
      if (mode !== 'swipe') return;
      const x = Number(face.dataset.live ?? startOffset);
      face.style.transition = '';
      if (x < -FULL * 0.78 || (x < -TRAY - 30)) { onRemove(row.dataset.id, row); return; }
      setOffset(face, x < -TRAY / 2 ? -TRAY : 0);
      row.classList.remove('is-armed');
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
  });

  function setOffset(face, x) {
    face.dataset.x = String(x);
    const row = face.closest('.saved');
    row.classList.toggle('is-open', x !== 0);
    face.style.transform = `translateX(${x}px)`;
  }
  function closeOthers(except) {
    for (const r of rows()) if (r !== except) { const f = r.querySelector('.saved__face'); if (f && Number(f.dataset.x ?? 0) !== 0) setOffset(f, 0); }
  }
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.saved')) closeOthers(null); });

  /* -- drag to reorder -- */
  list.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('.saved__grip');
    if (!grip || e.button > 0) return;
    const row = grip.closest('.saved');
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const all = rows();
    const from = all.indexOf(row);
    const rects = all.map((r) => r.getBoundingClientRect());
    const gap = from < all.length - 1 ? rects[from + 1].top - rects[from].bottom : 12;
    const step = rects[from].height + gap;
    const startY = e.clientY;
    let to = from;
    row.classList.add('is-lifted');
    row.style.zIndex = '5';
    row.style.transition = 'none';
    for (const r of all) if (r !== row) r.style.transition = `transform ${spring().duration}ms ${spring().easing}`;

    const move = (ev) => {
      const minDy = rects[0].top - rects[from].top, maxDy = rects.at(-1).top - rects[from].top;
      const dy = clamp(ev.clientY - startY, minDy, maxDy);
      row.style.transform = `translateY(${dy}px) scale(1.02)`;
      const center = rects[from].top + dy + rects[from].height / 2;
      to = rects.findIndex((r) => center < r.top + r.height / 2);
      if (to < 0) to = all.length - 1;
      all.forEach((r, i) => {
        if (r === row) return;
        let shift = 0;
        if (from < to && i > from && i <= to) shift = -step;
        if (from > to && i >= to && i < from) shift = step;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    const end = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      const target = rects[to].top - rects[from].top;
      row.style.transition = `transform ${spring().duration}ms ${spring().easing}`;
      row.style.transform = `translateY(${target}px) scale(1)`;
      row.classList.remove('is-lifted');
      setTimeout(() => {
        for (const r of all) { r.style.transition = ''; r.style.transform = ''; r.style.zIndex = ''; }
        if (to !== from) {
          const ids = all.map((r) => r.dataset.id);
          ids.splice(to, 0, ids.splice(from, 1)[0]);
          onReorder(ids);
        }
      }, spring().duration);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  });

  /* keyboard: focus the grip, then Up / Down */
  list.addEventListener('keydown', (e) => {
    const grip = e.target.closest?.('.saved__grip');
    if (!grip || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const row = grip.closest('.saved');
    const all = rows();
    const i = all.indexOf(row);
    const j = clamp(i + (e.key === 'ArrowUp' ? -1 : 1), 0, all.length - 1);
    if (j === i) return;
    const ids = all.map((r) => r.dataset.id);
    ids.splice(j, 0, ids.splice(i, 1)[0]);
    announce?.(`Moved to position ${j + 1} of ${all.length}`);
    onReorder(ids, { focusId: row.dataset.id });
  });
}
