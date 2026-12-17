// Micro-interactions. Each one maps to a "high craft transition" from the reference video:
//  1 switch squash        -> CSS only (see .switch in styles.css), spring tokens installed here
//  2 hold to confirm      -> initHold
//  3 magnetic button      -> registerMagnetic
//  4 tap pill glide       -> createGlider (segmented control + tabs)
//  5 skeleton handoff     -> handoff / flipReplace
//  6 button to progress   -> createProgressButton
//  7 origin-aware menu    -> createMenu
//  8 search expand        -> initSearchExpand
//  9 velocity tilt        -> initSlider
// 10 liquid heart         -> createHeart
// Everything respects prefers-reduced-motion.

const reduceQuery = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
const fineQuery = globalThis.matchMedia?.('(hover: hover) and (pointer: fine)');
export const prefersReducedMotion = () => Boolean(reduceQuery?.matches);

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ---------- springs ---------- */

/** Simulate a damped spring 0 -> 1 and return it as a CSS linear() easing plus its duration. */
export function springEasing({ stiffness = 180, damping = 12, mass = 1 } = {}) {
  const dt = 1 / 120;
  let x = 0, v = 0, t = 0, calm = 0;
  const pts = [0];
  while (t < 3) {
    v += ((-stiffness * (x - 1) - damping * v) / mass) * dt;
    x += v * dt;
    t += dt;
    pts.push(x);
    calm = Math.abs(x - 1) < 0.0008 && Math.abs(v) < 0.01 ? calm + 1 : 0;
    if (calm > 4) break;
  }
  pts[pts.length - 1] = 1;
  const step = Math.max(1, Math.floor(pts.length / 48));
  const out = [];
  for (let i = 0; i < pts.length; i += step) out.push(+pts[i].toFixed(4));
  if (out[out.length - 1] !== 1) out.push(1);
  return { easing: `linear(${out.join(', ')})`, duration: Math.round(t * 1000) };
}

/** Publish --spring-* tokens (easing + duration) so CSS transitions can use real springs. */
export function installSpringTokens(root = document.documentElement) {
  if (!globalThis.CSS?.supports?.('transition-timing-function', 'linear(0, 1)')) return; // CSS keeps cubic-bezier fallbacks
  const set = (name, cfg) => {
    const { easing, duration } = springEasing(cfg);
    root.style.setProperty(`--spring-${name}`, easing);
    root.style.setProperty(`--spring-${name}-dur`, `${duration}ms`);
  };
  set('snappy', { stiffness: 520, damping: 34 });
  set('bouncy', { stiffness: 300, damping: 15 });
  set('gentle', { stiffness: 200, damping: 24 });
}

/** Tiny per-frame spring toward a target; calls apply(x) each frame until settled. */
class Follower {
  constructor(apply, { k = 240, c = 20 } = {}) {
    Object.assign(this, { apply, k, c, x: 0, v: 0, target: 0, raf: 0, last: 0 });
    this.tick = this.tick.bind(this);
  }
  set(target) {
    this.target = target;
    if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.tick); }
  }
  snap(value) { this.x = this.target = value; this.v = 0; this.apply(value); }
  tick(now) {
    const dt = Math.min(0.032, (now - this.last) / 1000);
    this.last = now;
    this.v += (-this.k * (this.x - this.target) - this.c * this.v) * dt;
    this.x += this.v * dt;
    this.apply(this.x);
    if (Math.abs(this.x - this.target) < 0.01 && Math.abs(this.v) < 0.01) {
      this.x = this.target;
      this.apply(this.x);
      this.raf = 0;
      return;
    }
    this.raf = requestAnimationFrame(this.tick);
  }
}

/* ---------- 3. magnetic button ---------- */

const magnets = new Set();
let pointer = null;
let magRaf = 0;

function updateMagnets() {
  magRaf = 0;
  for (const m of magnets) {
    if (!m.el.isConnected) { magnets.delete(m); continue; }
    let tx = 0, ty = 0;
    // Only pull while the pointer is over the button itself or over empty space. The moment it is over any other
    // control or field (even one right next to this button) the pull is released.
    const overOther = pointer?.control && !m.el.contains(pointer.control);
    if (pointer && !overOther && !m.el.matches('[aria-busy="true"], :disabled')) {
      const r = m.el.getBoundingClientRect();
      const near = pointer.x > r.left - m.reach && pointer.x < r.right + m.reach
        && pointer.y > r.top - m.reach && pointer.y < r.bottom + m.reach;
      if (near) {
        tx = clamp((pointer.x - (r.left + r.width / 2)) * m.strength, -m.max, m.max);
        ty = clamp((pointer.y - (r.top + r.height / 2)) * m.strength, -m.max, m.max);
      }
    }
    m.fx.set(tx);
    m.fy.set(ty);
  }
}

const CONTROL = 'button, a[href], input, textarea, select, label, summary, [role="button"], [role="tab"], [role="menuitem"], [role="radio"], [role="slider"], [contenteditable]';

function onPointerMove(e) {
  pointer = { x: e.clientX, y: e.clientY, control: e.target instanceof Element ? e.target.closest(CONTROL) : null };
  if (!magRaf) magRaf = requestAnimationFrame(updateMagnets);
}

let magnetListening = false;
/** Pull the element a few px toward the pointer when it is near; the label drifts a little more. */
export function registerMagnetic(el, { strength = 0.3, reach = 40, max = 8 } = {}) {
  if (!fineQuery?.matches || prefersReducedMotion()) return;
  const labels = [...el.querySelectorAll('.btn__label')];
  const record = { el, strength, reach, max };
  const paint = () => {
    el.style.translate = `${record.fx.x}px ${record.fy.x}px`;
    for (const l of labels) l.style.translate = `${record.fx.x * 0.45}px ${record.fy.x * 0.45}px`;
  };
  record.fx = new Follower(paint, { k: 260, c: 18 });
  record.fy = new Follower(paint, { k: 260, c: 18 });
  magnets.add(record);
  if (!magnetListening) {
    magnetListening = true;
    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', () => { pointer = null; updateMagnets(); });
    window.addEventListener('blur', () => { pointer = null; updateMagnets(); });
  }
}

/* ---------- 4. tap pill glide ---------- */

/** Slide (and briefly stretch) an indicator between positions inside a container. */
export function createGlider(thumb, container) {
  let current = null;
  const measure = (el) => {
    const r = el.getBoundingClientRect();
    const c = container.getBoundingClientRect();
    return { left: r.left - c.left - container.clientLeft, width: r.width };
  };
  return {
    to(el, animate = true) {
      if (!el) return;
      const next = measure(el);
      if (next.width === 0) return; // hidden; ResizeObserver will call us again
      thumb.style.width = `${next.width}px`;
      thumb.style.transform = `translateX(${next.left}px)`;
      if (animate && current && !prefersReducedMotion()
        && (current.left !== next.left || current.width !== next.width)) {
        const left = Math.min(current.left, next.left);
        const right = Math.max(current.left + current.width, next.left + next.width);
        thumb.animate([
          { transform: `translateX(${current.left}px)`, width: `${current.width}px` },
          { transform: `translateX(${left}px)`, width: `${right - left}px`, offset: 0.45 },
          { transform: `translateX(${next.left}px)`, width: `${next.width}px` },
        ], { duration: 380, easing: 'cubic-bezier(.3, 0, 0, 1)' });
      }
      current = next;
    },
  };
}

/** Segmented control built from radio inputs. */
export function initSegmented(root) {
  const thumb = root.querySelector('.seg__thumb');
  const glider = createGlider(thumb, root);
  const checked = () => root.querySelector('input:checked')?.closest('.seg__opt');
  root.addEventListener('change', () => glider.to(checked(), true));
  root.addEventListener('seg:sync', () => glider.to(checked(), false));
  new ResizeObserver(() => glider.to(checked(), false)).observe(root);
  glider.to(checked(), false);
  return { refresh: (animate = false) => glider.to(checked(), animate) };
}

/** Set a segmented control's value from code (does not fire change). */
export function setSegmented(root, value) {
  const input = [...root.querySelectorAll('input')].find((i) => i.value === String(value));
  if (!input) return;
  input.checked = true;
  root.dispatchEvent(new CustomEvent('seg:sync'));
}

/* ---------- 2. hold to confirm ---------- */

export function initHold(btn, onConfirm, { ms = 900, labels = {} } = {}) {
  const fill = btn.querySelector('.hold__fill');
  const label = btn.querySelector('.hold__label');
  const text = { idle: label.textContent, holding: 'Keep holding…', done: 'Done', ...labels };
  let anim = null, holding = false, locked = false;

  const start = () => {
    if (holding || locked) return;
    holding = true;
    btn.classList.add('is-holding');
    label.textContent = text.holding;
    anim?.cancel();
    anim = fill.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
      duration: prefersReducedMotion() ? 700 : ms, easing: 'cubic-bezier(.4, 0, .6, 1)', fill: 'forwards',
    });
    const mine = anim;
    mine.onfinish = () => {
      if (!holding || anim !== mine) return;
      holding = false;
      locked = true;
      btn.classList.remove('is-holding');
      btn.classList.add('is-done');
      label.textContent = text.done;
      onConfirm();
      setTimeout(() => {
        mine.cancel();
        btn.classList.remove('is-done');
        label.textContent = text.idle;
        locked = false;
      }, 1100);
    };
  };
  const cancel = () => {
    if (!holding) return;
    holding = false;
    btn.classList.remove('is-holding');
    label.textContent = text.idle;
    if (anim) { anim.updatePlaybackRate(-3); anim.play(); } // drain back faster than it filled
  };

  btn.addEventListener('pointerdown', (e) => { if (e.button === 0) { e.preventDefault(); btn.focus(); start(); } });
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(type, cancel);
  btn.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); start(); } });
  btn.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') cancel(); });
  btn.addEventListener('blur', cancel);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}

/* ---------- 6. button to progress ---------- */

export function createProgressButton(btn, { doneIcon } = {}) {
  const pctEls = [...btn.querySelectorAll('[data-pct]')];
  let shown = 0, target = 0, raf = 0, busy = false, finishing = null;

  const paint = (text) => {
    btn.style.setProperty('--p', `${shown}%`);
    const label = text ?? `Finding… ${Math.round(shown)}%`;
    for (const el of pctEls) el.textContent = label;
  };
  const tick = () => {
    raf = 0;
    shown = Math.min(target, shown + Math.max(0.5, (target - shown) * 0.12));
    paint();
    if (shown >= 100 && finishing) { finishing(); return; }
    if (shown < target) raf = requestAnimationFrame(tick);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };

  return {
    get busy() { return busy; },
    start() {
      busy = true;
      shown = 0; target = 12; finishing = null;
      btn.classList.add('is-progress');
      btn.setAttribute('aria-busy', 'true');
      paint();
      kick();
    },
    set(pct) { target = Math.max(target, Math.min(99, pct)); kick(); },
    finish() {
      return new Promise((resolve) => {
        if (prefersReducedMotion()) { this.reset(); resolve(); return; }
        target = 100;
        finishing = async () => {
          finishing = null;
          paint('Done');
          if (doneIcon) for (const el of pctEls) el.prepend(doneIcon());
          await wait(420);
          this.reset();
          resolve();
        };
        kick();
      });
    },
    reset() {
      cancelAnimationFrame(raf);
      raf = 0; busy = false; shown = 0; target = 0; finishing = null;
      btn.classList.remove('is-progress');
      btn.removeAttribute('aria-busy');
    },
  };
}

/* ---------- 5. skeleton handoff + keyed reorder ---------- */

const ENTER = [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }];

/** Replace skeleton placeholders with real nodes: height eases, skeleton fades, cards stagger in. */
export function handoff(container, nodes) {
  const old = [...container.children];
  if (prefersReducedMotion() || old.length === 0) { container.replaceChildren(...nodes); return; }
  const fromHeight = container.offsetHeight;
  const overlay = document.createElement('div');
  overlay.className = 'handoff-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.append(...old);
  container.replaceChildren(overlay, ...nodes);
  const toHeight = container.offsetHeight; // overlay is absolutely positioned, so this is the new content only
  container.style.overflow = 'clip';
  container.animate([{ height: `${fromHeight}px` }, { height: `${toHeight}px` }], {
    duration: 360, easing: 'cubic-bezier(.05, .7, .1, 1)',
  }).onfinish = () => { container.style.overflow = ''; };
  overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: 'linear', fill: 'forwards' })
    .onfinish = () => overlay.remove();
  nodes.forEach((node, i) => {
    node.animate(ENTER, { duration: 420, delay: 60 + Math.min(i, 8) * 45, easing: 'cubic-bezier(.05, .7, .1, 1)', fill: 'backwards' });
  });
}

/** Swap children keeping identity by data-id: survivors glide to their new spot, newcomers fade in. */
export function flipReplace(container, nodes) {
  const before = new Map();
  for (const el of container.children) if (el.dataset?.id) before.set(el.dataset.id, el.getBoundingClientRect());
  container.replaceChildren(...nodes);
  if (prefersReducedMotion()) return;
  nodes.forEach((el, i) => {
    const prev = el.dataset?.id ? before.get(el.dataset.id) : null;
    if (prev) {
      const now = el.getBoundingClientRect();
      const dx = prev.left - now.left, dy = prev.top - now.top;
      if (dx || dy) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.3, 0, 0, 1)' });
    } else {
      el.animate(ENTER, { duration: 380, delay: Math.min(i, 8) * 35, easing: 'cubic-bezier(.05, .7, .1, 1)', fill: 'backwards' });
    }
  });
}

/* ---------- 7. origin-aware menu ---------- */

let openMenu = null;

/** Menu that scales out of the trigger's own position. getItems -> [{label, icon, onSelect, danger}] */
export function createMenu(trigger, getItems) {
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-expanded', 'false');

  function open() {
    openMenu?.close(false);
    const menu = document.createElement('div');
    menu.className = 'menu';
    menu.setAttribute('role', 'menu');
    const buttons = getItems().map((item) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `menu__item${item.danger ? ' is-danger' : ''}`;
      b.setAttribute('role', 'menuitem');
      b.innerHTML = `${item.icon ?? ''}<span>${item.label}</span>`;
      b.addEventListener('click', () => { close(true); item.onSelect(); });
      menu.append(b);
      return b;
    });
    menu.style.visibility = 'hidden';
    document.body.append(menu);

    const t = trigger.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    const left = clamp(t.right - m.width, 8, innerWidth - m.width - 8);
    let top = t.bottom + 4;
    if (top + m.height > innerHeight - 8) top = Math.max(8, t.top - m.height - 4);
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    const ox = clamp(t.left + t.width / 2 - left, 0, m.width);
    const oy = clamp(t.top + t.height / 2 - top, 0, m.height);
    menu.style.transformOrigin = `${ox}px ${oy}px`;
    menu.style.visibility = '';

    if (!prefersReducedMotion()) {
      menu.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1)' }], {
        duration: 320, easing: 'cubic-bezier(.2, 1.15, .3, 1)',
      });
      buttons.forEach((b, i) => b.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], {
        duration: 260, delay: 50 + i * 28, easing: 'cubic-bezier(.05, .7, .1, 1)', fill: 'backwards',
      }));
    }
    trigger.setAttribute('aria-expanded', 'true');
    buttons[0]?.focus({ preventScroll: true });

    const onDown = (e) => { if (!menu.contains(e.target) && !trigger.contains(e.target)) close(false); };
    const onKey = (e) => {
      const i = buttons.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); close(true); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); buttons[(i + 1) % buttons.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); buttons[(i - 1 + buttons.length) % buttons.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); buttons[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); buttons.at(-1).focus(); }
      else if (e.key === 'Tab') close(false);
    };
    const onScroll = () => close(false);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);

    function close(returnFocus) {
      if (openMenu?.el !== menu) return;
      openMenu = null;
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
      trigger.setAttribute('aria-expanded', 'false');
      if (returnFocus) trigger.focus({ preventScroll: true });
      if (prefersReducedMotion()) { menu.remove(); return; }
      menu.style.pointerEvents = 'none';
      menu.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.55)' }], {
        duration: 140, easing: 'cubic-bezier(.3, 0, .8, .15)', fill: 'forwards',
      }).onfinish = () => menu.remove();
    }
    openMenu = { el: menu, close };
  }

  trigger.addEventListener('click', () => (openMenu && trigger.getAttribute('aria-expanded') === 'true' ? openMenu.close(true) : open()));
}

/* ---------- 8. search expand ---------- */

export function initSearchExpand(root, onInput) {
  const btn = root.querySelector('.search-x__btn');
  const input = root.querySelector('.search-x__input');
  const close = root.querySelector('.search-x__close');
  const setOpen = (open) => {
    root.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', String(open));
    input.tabIndex = close.tabIndex = open ? 0 : -1;
  };
  const shut = () => { input.value = ''; onInput(''); setOpen(false); };
  btn.addEventListener('click', () => {
    if (root.classList.contains('is-open')) { input.focus(); return; }
    setOpen(true);
    input.focus({ preventScroll: true });
  });
  input.addEventListener('input', () => onInput(input.value));
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); shut(); btn.focus(); } });
  close.addEventListener('click', () => { shut(); btn.focus(); });
  root.addEventListener('focusout', () => {
    setTimeout(() => { if (!input.value && !root.contains(document.activeElement)) setOpen(false); }, 120);
  });
}

/* ---------- 9. velocity tilt slider ---------- */

export function initSlider(root, { format = String } = {}) {
  const input = root.querySelector('input[type="range"]');
  const bubble = root.querySelector('.slider__bubble');
  const track = () => Math.max(1, input.getBoundingClientRect().width - 20);
  const tilt = new Follower((deg) => { bubble.style.rotate = `${deg}deg`; }, { k: 230, c: 11 });
  let lastPct = null, lastT = 0, velocity = 0, settle = 0, hide = 0;

  const sync = () => {
    const min = Number(input.min), max = Number(input.max);
    const pct = (Number(input.value) - min) / (max - min);
    const text = format(Number(input.value));
    root.style.setProperty('--pct', pct);
    bubble.textContent = text;
    input.setAttribute('aria-valuetext', text);
    return pct;
  };
  const setActive = (on) => root.classList.toggle('is-active', on);

  input.addEventListener('input', () => {
    const pct = sync();
    const now = performance.now();
    if (lastPct !== null && !prefersReducedMotion()) {
      const speed = ((pct - lastPct) * track()) / Math.max(8, now - lastT); // px per ms
      velocity = velocity * 0.45 + speed * 0.55;
      tilt.set(clamp(velocity * 26, -30, 30));
      clearTimeout(settle);
      settle = setTimeout(() => { velocity = 0; tilt.set(0); }, 70);
    }
    lastPct = pct;
    lastT = now;
    if (!root.matches(':active')) { // keyboard: flash the bubble briefly
      setActive(true);
      clearTimeout(hide);
      hide = setTimeout(() => setActive(false), 900);
    }
  });
  input.addEventListener('pointerdown', () => { clearTimeout(hide); setActive(true); lastPct = null; });
  for (const type of ['pointerup', 'pointercancel']) {
    input.addEventListener(type, () => { setActive(false); lastPct = null; velocity = 0; tilt.set(0); });
  }
  input.addEventListener('blur', () => { setActive(false); tilt.set(0); });
  sync();
  return { sync, setValue(v) { input.value = v; sync(); } };
}

/* ---------- 10. liquid heart ---------- */

const HEART = 'M12 21s-8.5-5.2-9.7-11C1.6 6.6 3.7 4 6.8 4c1.9 0 3.5 1 5.2 3 1.7-2 3.3-3 5.2-3 3.1 0 5.2 2.6 4.5 6C20.5 15.8 12 21 12 21z';
const WAVE = 'M-12 1.5q3-2.5 6 0t6 0t6 0t6 0t6 0t6 0V32H-12z';
let heartSeq = 0;

export function createHeart({ pressed = false, label = 'Save this showing', onToggle } = {}) {
  const id = `heart-clip-${++heartSeq}`;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'heart';
  btn.setAttribute('aria-pressed', String(pressed));
  btn.setAttribute('aria-label', label);
  btn.innerHTML = `<svg class="heart__svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <defs><clipPath id="${id}"><path d="${HEART}"/></clipPath></defs>
    <g clip-path="url(#${id})"><g class="heart__liquid"><path class="heart__wave" d="${WAVE}"/></g></g>
    <path class="heart__outline" d="${HEART}"/></svg><span class="heart__burst" aria-hidden="true"></span>`;
  const svg = btn.querySelector('.heart__svg');
  const liquid = btn.querySelector('.heart__liquid');
  const wave = btn.querySelector('.heart__wave');
  const burst = btn.querySelector('.heart__burst');
  const level = (on) => { liquid.style.transform = on ? 'translateY(0)' : 'translateY(26px)'; };
  level(pressed);

  function sparks() {
    for (let i = 0; i < 7; i++) {
      const dot = document.createElement('span');
      dot.className = 'heart__dot';
      burst.append(dot);
      const angle = (Math.PI * 2 * i) / 7 + 0.3;
      dot.animate([
        { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(angle) * 18}px), calc(-50% + ${Math.sin(angle) * 18}px)) scale(0)`, opacity: 0 },
      ], { duration: 520, delay: 280, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'backwards' }).onfinish = () => dot.remove();
    }
  }

  function play(on) {
    level(on);
    if (prefersReducedMotion()) return;
    if (on) {
      liquid.animate([{ transform: 'translateY(26px)' }, { transform: 'translateY(0)' }], { duration: 640, easing: 'cubic-bezier(.3, .7, .25, 1)' });
      wave.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(12px)' }], { duration: 420, iterations: 2, easing: 'linear' });
      svg.animate([
        { transform: 'scale(1)' }, { transform: 'scale(.84)', offset: 0.12 },
        { transform: 'scale(1.24)', offset: 0.62 }, { transform: 'scale(1)' },
      ], { duration: 640, easing: 'ease-out' });
      sparks();
    } else {
      liquid.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(26px)' }], { duration: 380, easing: 'cubic-bezier(.4, 0, .8, .4)' });
      svg.animate([{ transform: 'scale(1)' }, { transform: 'scale(.86)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
    }
  }

  btn.addEventListener('click', () => {
    const next = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', String(next));
    play(next);
    onToggle?.(next);
  });
  return btn;
}
