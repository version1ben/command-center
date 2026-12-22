(() => {
'use strict';

/* ============ helpers ============ */
const $ = id => document.getElementById(id);
const KEY = 'daily-hub-v1';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = s => new Date(s + 'T12:00:00');
const shift = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(new Date());
const fmtDate = (s, o = { month: 'short', day: 'numeric' }) => parse(s).toLocaleDateString('en-US', o);
const dayName = s => s === today() ? 'Today' : s === shift(today(), -1) ? 'Yesterday' : fmtDate(s, { weekday: 'short', month: 'short', day: 'numeric' });
const sum = a => a.reduce((x, y) => x + y, 0);
const mean = a => a.length ? sum(a) / a.length : null;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const num = (v, dp = 1) => v.toLocaleString('en-US', { maximumFractionDigits: dp });
const hrs = v => num(v, 2) + 'h';
// 7.5 -> "7h 30m"
const hm = v => { const t = Math.round(v * 60), h = Math.floor(t / 60), m = t % 60; return h && m ? `${h}h ${m}m` : m ? `${m}m` : `${h}h`; };
const money = v => store.currency + v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ============ sleep score colors ============
   Scores are only ever typed in, never worked out from hours. */
// 90+ is the greenest, 70s are light green, under 70 runs yellow to red
const BANDS = [[90, '#14bd38', 'Excellent'], [80, '#56d364', 'Great'], [70, '#a9e8a6', 'Good'], [60, '#f2cc60', 'Fair'], [50, '#f0a33e', 'Low'], [40, '#f0743e', 'Poor'], [0, '#f85149', 'Very poor']];
const band = s => BANDS.find(b => s >= b[0]) || BANDS[BANDS.length - 1];

/* ============ storage ============ */
const CURRENCIES = ['$', '£', '€'];
const ACTS = [
  { id: 'weights', name: 'Weights', color: '#338ced', icon: '<path d="M3 12h18M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5"/>' },
  { id: 'running', name: 'Running', color: '#e76624', icon: '<circle cx="15" cy="4.5" r="1.8"/><path d="m6.5 10 3.5-2.5 4 2-2.5 4.5 3 2.5-.5 5M11.5 14 9 17l-4 .5M14 9.5l2 2.5h3"/>' },
  { id: 'swimming', name: 'Swimming', color: '#00a888', icon: '<circle cx="17" cy="8" r="1.9"/><path d="m5 13 5-5 4.5 5M3 17.5c1.5 0 1.5 1 3 1s1.5-1 3-1 1.5 1 3 1 1.500-1 3-1 1.500 1 3 1 1.500-1 3-1"/>' },
  { id: 'cycling', name: 'Cycling', color: '#d28e05', icon: '<circle cx="6" cy="16" r="3.6"/><circle cx="18" cy="16" r="3.600"/><path d="m6 16 3.500-7h6L18 16M9 9l3.500 7L15.500 9 14.500 6H17"/>' },
  { id: 'walking', name: 'Walking', color: '#e24d8b', icon: '<circle cx="12.500" cy="4.500" r="1.800"/><path d="M12 8.500 11 14l3 2.500 1 5M11 14l-1 3.500L7.500 21.500M12 8.500 8.500 10.500 8 13.500M12.500 9l2 2.500 2.500 1"/>' },
  { id: 'rowing', name: 'Rowing', color: '#8b6cf0', icon: '<circle cx="9" cy="5.500" r="1.800"/><path d="M8.500 9 7.500 14h5.500l3 2.500M8.500 10l5 1.500M18.500 6 10.500 15.500M3 18.500c1.500 0 1.500 1 3 1s1.500-1 3-1 1.500 1 3 1 1.500-1 3-1 1.500 1 3 1 1.500-1 3-1"/>' },
];
// Workouts you name yourself are saved with your entries
const OWN_COLORS = ['#c9a227', '#3fb0c9', '#c86bd6', '#7fae3f', '#d9705f', '#6f8fd6'], OWN_ICON = '<path d="M12 4.500l2.300 4.900 5.300.700-3.900 3.700 1 5.300L12 16.500l-4.700 2.600 1-5.300-3.900-3.700 5.300-.700z"/>';
const tidy = s => String(s).replace(/[<>"`]/g, '').replace(/'/g, '\u2019').replace(/\s+/g, ' ').trim().slice(0, 24);
const own = c => ({ ...c, icon: OWN_ICON, color: OWN_COLORS[(parseInt(c.id.slice(4), 10) - 1) % OWN_COLORS.length] });
const acts = () => [...ACTS, ...mine.custom.map(own)];
const act = id => acts().find(a => a.id === id);

const blank = () => ({ v: 1, currency: '$', sleep: {}, workouts: [], custom: [], code: {}, revenue: {} });
const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parse(s));
const ok = (n, max) => typeof n === 'number' && isFinite(n) && n >= 0 && n <= max;
// Only known fields with sane values survive, so a bad backup can't break the page
function clean(raw) {
  const out = blank(); if (!raw || typeof raw !== 'object') return out;
  if (CURRENCIES.includes(raw.currency)) out.currency = raw.currency;
  for (const [d, e] of Object.entries(raw.sleep || {}))
    if (isDay(d) && e && ok(e.h, 24)) out.sleep[d] = { h: e.h, score: ok(e.score, 100) ? e.score : null };
  for (const c of Array.isArray(raw.custom) ? raw.custom : [])
    if (c && /^own-[1-9]\d{0,3}$/.test(c.id) && tidy(c.name || '') && !out.custom.some(x => x.id === c.id)) out.custom.push({ id: c.id, name: tidy(c.name), ...(c.gone ? { gone: true } : {}) });
  const known = id => ACTS.some(a => a.id === id) || out.custom.some(c => c.id === id);
  for (const w of Array.isArray(raw.workouts) ? raw.workouts : [])
    if (w && isDay(w.d) && known(w.type) && ok(w.h, 24)) out.workouts.push({ id: uid(), d: w.d, type: w.type, h: w.h });
  for (const [d, h] of Object.entries(raw.code || {})) if (isDay(d) && ok(h, 24)) out.code[d] = h;
  for (const [d, r] of Object.entries(raw.revenue || {})) if (isDay(d) && ok(r, 1e7)) out.revenue[d] = r;
  return out;
}
let uidN = 0;
const uid = () => Date.now().toString(36) + '-' + (uidN++);
let mine;
try { mine = clean(JSON.parse(localStorage.getItem(KEY))); } catch { mine = blank(); }
let store = mine, sampling = false;
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(mine)); return true; } catch { return false; }
}
// Every change goes through here so it can be undone
function change(fn, msg) {
  if (sampling) setSample(false);
  const before = JSON.stringify(mine);
  fn(mine);
  const saved = persist(); if (saved) navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear entries to save space
  refresh();
  toast(saved ? msg : "Couldn't save. This browser is blocking storage.", saved && (() => {
    mine = store = JSON.parse(before); persist(); refresh(); buildLog(); toast('Undone');
  }));
}

function sampleData() {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const s = blank(); s.currency = mine.currency;
  for (let i = 0; i < 420; i++) {
    if (i === 23 || i === 190) continue;
    const d = shift(today(), -i), wk = parse(d).getDay(), t = 1 - i / 420;
    if (rnd() > .06 || i < 7) { const h = Math.round(clamp(5.7 + t * 1.2 + (rnd() - .5) * 3 + (wk % 6 ? 0 : .5), 3.5, 10) * 12) / 12; s.sleep[d] = { h, score: Math.round(clamp(30 + h * 7.5 + (rnd() - .5) * 10, 20, 99)) }; }
    if (rnd() < .38 + t * .25) s.workouts.push({ id: uid(), d, type: ACTS[Math.floor(rnd() * rnd() * 5)].id, h: [.5, 1, 1, 1.5, 2][Math.floor(rnd() * 5)] });
    if (rnd() < .5 + t * .35) s.code[d] = [.5, 1, 1, 2, 2, 3, 4][Math.floor(rnd() * 7)];
    if (rnd() > .1) s.revenue[d] = rnd() < .3 ? 0 : Math.round((12 + t * 45) * (0.4 + rnd() * 1.6));
  }
  return s;
}
function setSample(on) {
  sampling = on; store = on ? sampleData() : mine;
  $('sampleBar').hidden = !on; $('sampleBtn').hidden = on;
  document.body.classList.toggle('has-sample', on);
}

/* ============ sections ============ */
const byDay = d => store.workouts.filter(w => w.d === d);
const SECTIONS = {
  sleep: {
    name: 'Sleep', color: '#3fb950', icon: '<path d="M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500Z"/>',
    modes: ['Score', 'Hours'],
    has: d => d in store.sleep, score: d => store.sleep[d].score, // null when none was typed
    nodeVal: d => String(SECTIONS.sleep.score(d) ?? hm(store.sleep[d].h)), nodeSub: d => SECTIONS.sleep.score(d) == null ? 'slept' : hm(store.sleep[d].h),
  },
  workouts: {
    name: 'Workouts', color: '#58a6ff', icon: ACTS[0].icon, modes: ['Growth', 'Daily'],
    has: d => store.workouts.some(w => w.d === d), val: d => sum(byDay(d).map(w => w.h)),
    nodeVal: d => hrs(SECTIONS.workouts.val(d)), nodeSub: d => { const l = byDay(d); return l.length > 1 ? plural(l.length, 'session') : act(l[0].type).name; },
  },
  code: {
    name: 'Coding', color: '#a78bfa', icon: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.500 5l-3 14"/>', modes: ['Growth', 'Daily'],
    has: d => d in store.code, val: d => store.code[d] || 0,
    nodeVal: d => hrs(store.code[d]), nodeSub: () => 'learned',
  },
  revenue: {
    name: 'Depop', color: '#f778ba', icon: '<path d="M12.500 3.500H20v7.500l-9 9a1.500 1.500 0 0 1-2 0L3.500 14.500a1.500 1.500 0 0 1 0-2Z"/><circle cx="16" cy="8" r="1.200"/>', modes: ['Growth', 'Daily'],
    has: d => d in store.revenue, val: d => store.revenue[d] || 0,
    nodeVal: d => money(store.revenue[d]), nodeSub: () => 'revenue',
  },
};
const IDS = Object.keys(SECTIONS);
const svgIcon = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
function streak(has) {
  let d = today(), n = 0;
  if (!has(d)) d = shift(d, -1);
  while (has(d)) { n++; d = shift(d, -1); }
  return n;
}

/* ============ hub ============ */
let focusNode = null, launch = true, wiresNow = '';
// Weightless: a touch from the mouse sets a panel wobbling, then it drifts until the mouse leaves
const floats = new Map(); let floatRaf = 0, floatT = 0;
function floaty(el, lift) {
  el.onpointerenter = e => {
    if (calm.matches || e.pointerType !== 'mouse') return;
    const r = el.getBoundingClientRect(), f = floats.get(el) || { a: 0, va: 0, x: 0, vx: 0, y: 0, vy: 0, t: Math.random() * 9 };
    f.on = true; f.lift = lift; f.vx += clamp((e.clientX - r.left) / r.width - .5, -.5, .5) * 90; f.vy += clamp((e.clientY - r.top) / r.height - .5, -.5, .5) * -90; // it tips away from the side you touched
    floats.set(el, f); if (!floatRaf) { floatT = performance.now(); floatRaf = requestAnimationFrame(drift); }
  };
  el.onpointerleave = () => { const f = floats.get(el); if (f) f.on = false; };
}
function drift(now) {
  const dt = clamp((now - floatT) / 1000, .001, .033); floatT = now;
  floats.forEach((f, el) => {
    if (!el.isConnected) return floats.delete(el);
    const spring = (p, v, to, k, c) => { v += ((to - p) * k - v * c) * dt; return [p + v * dt, v]; };
    [f.a, f.va] = spring(f.a, f.va, f.on ? 1 : 0, 55, 9); [f.x, f.vx] = spring(f.x, f.vx, 0, 70, 4.2); [f.y, f.vy] = spring(f.y, f.vy, 0, 70, 4.2); f.t += dt;
    const s = (w, p) => Math.sin(f.t * w + p) * f.a, icon = el.querySelector('.t svg');
    if (!f.on && Math.abs(f.a) + Math.abs(f.va) + Math.abs(f.x) + Math.abs(f.y) + Math.abs(f.vx) * .1 + Math.abs(f.vy) * .1 < .02) { el.style.transform = ''; if (icon) icon.style.transform = ''; return floats.delete(el); }
    el.style.transform = `translate3d(${(s(1.3, 0) * 5).toFixed(2)}px,${(s(1.9, 1) * 6 - f.a * 4).toFixed(2)}px,${(f.a * f.lift).toFixed(2)}px) rotateX(${(f.y + s(1.5, 2) * 3).toFixed(2)}deg) rotateY(${(f.x + s(1.1, 4) * 4).toFixed(2)}deg) rotateZ(${(s(.9, 3) * 1.4).toFixed(2)}deg)`;
    if (icon) icon.style.transform = `translate(${(s(2.1, 5) * 1.6).toFixed(2)}px,${(s(2.6, 2) * 1.8).toFixed(2)}px) rotate(${(s(1.7, 0) * 7 + f.x * .8).toFixed(2)}deg)`;
  });
  floatRaf = floats.size ? requestAnimationFrame(drift) : 0;
}
function renderHub() {
  $('stage').classList.toggle('launch', launch); wiresNow = '';
  const t = today(), done = IDS.filter(id => SECTIONS[id].has(t)), next = IDS.find(id => !SECTIONS[id].has(t));
  const str = streak(d => IDS.some(id => SECTIONS[id].has(d)));
  const arc = i => { const a0 = (i * 90 - 84) * Math.PI / 180, a1 = (i * 90 - 6) * Math.PI / 180, r = 95; return `M${100 + r * Math.cos(a0)} ${100 + r * Math.sin(a0)}A${r} ${r} 0 0 1 ${100 + r * Math.cos(a1)} ${100 + r * Math.sin(a1)}`; };
  // ring quarters sit nearest their own branch: top right, bottom right, bottom left, top left
  const quarter = ['workouts', 'revenue', 'code', 'sleep'];
  $('core').innerHTML = `<svg class="ring" viewBox="0 0 200 200" aria-hidden="true">${quarter.map((id, i) => `<path class="${done.includes(id) ? 'on' : ''}" style="--c:${SECTIONS[id].color}" d="${arc(i)}"/>`).join('')}</svg>
    <b>${done.length} of 4</b><span>${str > 1 ? `${str} day streak` : 'logged today'}</span><em>${next ? `Log ${SECTIONS[next].name.toLowerCase().replace('depop', 'Depop')}` : 'All done today'}</em>`;
  $('core').onclick = () => go(next || 'sleep');

  $('nodes').innerHTML = IDS.map((id, i) => {
    const s = SECTIONS[id], on = s.has(t);
    return `<button class="node glass" type="button" data-id="${id}" style="--c:${id === 'sleep' && on && s.score(t) != null ? band(s.score(t))[1] : s.color};--d:${.35 + i * .09}s">
      <span class="t">${svgIcon(s.icon)}${s.name}</span>
      <span class="v"><b class="${on ? '' : 'none'}">${on ? s.nodeVal(t) : 'Log today'}</b>${on ? `<span>${s.nodeSub(t)}</span>` : ''}</span></button>`;
  }).join('');
  $('nodes').querySelectorAll('.node').forEach(n => { n.onclick = () => go(n.dataset.id); floaty(n, 46); });
  layoutHub();
}
function layoutHub() {
  const W = $('hub').clientWidth, H = $('hub').clientHeight; if (!W || $('hub').classList.contains('gone')) return;
  const wide = W >= 900, cx = W / 2, cy = wide ? H * .47 : H * .505;
  const spread = Math.min(W * .3, 440), rise = clamp(H * .215, 140, 215);
  const pos = wide
    ? { sleep: [cx - spread, cy - rise], workouts: [cx + spread, cy - rise], code: [cx - spread, cy + rise], revenue: [cx + spread, cy + rise] }
    : (() => { const dx = Math.min(W * .245, 190), dy = clamp(H * .275, 178, 260); return { sleep: [cx - dx, cy - dy], workouts: [cx + dx, cy - dy], code: [cx - dx, cy + dy], revenue: [cx + dx, cy + dy] }; })();
  $('core').style.left = cx + 'px'; $('core').style.top = cy + 'px';
  let svg = ''; const t = today();
  $('nodes').querySelectorAll('.node').forEach(n => {
    const id = n.dataset.id, s = SECTIONS[id], [x, y] = pos[id], on = s.has(t);
    n.style.left = x + 'px'; n.style.top = y + 'px'; n.style.setProperty('--dx', cx - x + 'px'); n.style.setProperty('--dy', cy - y + 'px');
    n.style.rotate = wide ? `0 1 0 ${x < cx ? 16 : -16}deg` : ''; // side panels turn to face you
    const d = `M${cx} ${cy}L${x} ${y}`;
    const c = `style="--c:${s.color};--d:${n.style.getPropertyValue('--d')}"`;
    svg += `<path class="wire ${on ? 'on' : ''}" ${c} pathLength="1" d="${d}"/>`;
    if (on) svg += `<path class="pulse" ${c} pathLength="1" d="${d}"/>`;
  });
  if (svg !== wiresNow) $('wires').innerHTML = wiresNow = svg; // leave a line alone while it is still growing
}

/* ============ routing + camera ============ */
const PLACE = { sleep: 'sleep', workouts: 'gym', code: 'code', revenue: 'shop' };
let cur = null, range = 'Week', offset = 0, logDay = today(), camT;
const mode = { sleep: 'Score', workouts: 'Growth', code: 'Growth', revenue: 'Growth' };
const go = id => { location.hash = id || ''; };
function route() {
  const id = location.hash.slice(1), next = SECTIONS[id] ? id : null;
  if (next === cur && document.body.dataset.ready) return;
  const from = cur; cur = next; document.body.dataset.ready = '1'; clearTimeout(camT);
  const hub = $('hub'), det = $('detail'), stage = $('stage');
  document.body.classList.toggle('in-detail', !!cur); look(false); World.go(PLACE[cur] || 'pool');
  $('dock').querySelectorAll('button').forEach(b => b.dataset.id === cur ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  document.title = cur ? `${SECTIONS[cur].name} · Command Center` : 'Command Center';
  if (cur) {
    launch = false; const s = SECTIONS[cur]; focusNode = cur;
    document.documentElement.style.setProperty('--accent', s.color);
    offset = 0; logDay = today();
    const n = $('nodes').querySelector(`[data-id=${cur}]`);
    if (n) stage.style.transformOrigin = `${n.style.left} ${n.style.top}`;
    hub.classList.add('away'); hub.inert = true;
    const reveal = () => {
      hub.classList.add('gone'); det.hidden = false; det.classList.add('pre'); scrollTo(0, 0); $('win').scrollTop = 0;
      buildLog(); renderDetail(true);
      void det.offsetWidth; det.classList.remove('pre'); $('secTitle').focus({ preventScroll: true });
    };
    if (from || calm.matches || hub.classList.contains('gone')) reveal(); else camT = setTimeout(reveal, 620); // a beat to take in the new place
  } else {
    document.documentElement.style.removeProperty('--accent');
    det.hidden = true; hub.classList.remove('gone'); hub.inert = false; scrollTo(0, 0);
    renderHub(); void hub.offsetWidth; hub.classList.remove('away');
    if (focusNode) $('nodes').querySelector(`[data-id=${focusNode}]`)?.focus({ preventScroll: true });
  }
}
function refresh() { cur ? renderDetail(false) : renderHub(); }

/* ============ detail ============ */
const LEN = { Week: 7, Month: 30, Year: 364 };
function windowDays(off = offset) {
  const n = LEN[range], end = shift(today(), -off * n);
  return Array.from({ length: n }, (_, i) => shift(end, i - n + 1));
}
// The one number each section leads with
function headline(id, days) {
  const s = SECTIONS[id], l = days.filter(s.has);
  if (!l.length) return null;
  if (id === 'sleep') return mean(l.map(s.score).filter(v => v != null));
  if (id === 'revenue') return mean(l.map(s.val));
  return sum(l.map(s.val));
}
const periodWord = () => range === 'Year' ? '52 weeks' : `${LEN[range]} days`;
let heroNow = 0, heroRaf;
function setHero(v, f) {
  cancelAnimationFrame(heroRaf);
  if (v == null) { $('heroVal').textContent = '–'; heroNow = 0; return; }
  if (calm.matches || document.hidden) { heroNow = v; $('heroVal').textContent = f(v); return; }
  const a = heroNow, t0 = performance.now();
  const step = now => {
    const k = clamp((now - t0) / 700, 0, 1), e = 1 - (1 - k) ** 4;
    heroNow = a + (v - a) * e; $('heroVal').textContent = k < 1 ? f(heroNow) : f(v);
    if (k < 1) heroRaf = requestAnimationFrame(step);
  };
  heroRaf = requestAnimationFrame(step);
}
function renderDetail(fresh) {
  const id = cur, s = SECTIONS[id], days = windowDays(), v = headline(id, days), p = headline(id, windowDays(offset + 1));
  const f = id === 'sleep' ? x => String(Math.round(x)) : id === 'revenue' ? x => money(Math.round(x * 100) / 100) : x => num(x, 1);
  if (fresh) heroNow = 0;
  $('secTitle').textContent = s.name; setHero(v, f); document.querySelector('.hero').hidden = v == null;
  $('heroUnit').textContent = v == null ? '' : id === 'sleep' ? 'average score' : id === 'revenue' ? 'average per day' : v === 1 ? 'hour' : 'hours';
  if (v == null) $('delta').textContent = `${days.some(s.has) ? 'No sleep scores' : 'Nothing logged'} in these ${periodWord()} yet`;
  else if (p == null) $('delta').textContent = `No entries in the previous ${periodWord()} to compare with`;
  else {
    const d = id === 'sleep' ? Math.round(v) - Math.round(p) : v - p, up = d > 0;
    const amt = id === 'sleep' ? plural(Math.abs(d), 'point') : id === 'revenue' ? money(Math.round(Math.abs(d) * 100) / 100) : hrs(Math.round(Math.abs(d) * 10) / 10);
    $('delta').innerHTML = Math.abs(d) < .005 ? `Same as the previous ${periodWord()}`
      : `<span class="${up ? 'up' : 'down'}"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="${up ? 'M5 1 9.500 9h-9Z' : 'M5 9 .5 1h9Z'}"/></svg></span><b>${up ? 'Up' : 'Down'} ${amt}</b> vs the previous ${periodWord()}`;
  }
  seg($('rangeSeg'), Object.keys(LEN), range, r => { range = r; offset = 0; renderDetail(false); });
  seg($('modeSeg'), s.modes, mode[id], m => { mode[id] = m; renderDetail(false); });
  const far = { month: 'short', day: 'numeric', ...(range === 'Year' ? { year: 'numeric' } : {}) };
  $('period').textContent = `${fmtDate(days[0], far)} – ${offset ? fmtDate(days.at(-1), far) : 'today'}`;
  $('newer').disabled = offset === 0; $('older').disabled = offset > 60;
  renderStats(id, days); drawChart(id, days); syncReset();
}
function seg(el, opts, val, cb) {
  if (el.dataset.opts !== opts.join()) {
    el.dataset.opts = opts.join(); el.innerHTML = '';
    opts.forEach(o => { const b = document.createElement('button'); b.type = 'button'; b.textContent = o; el.append(b); });
  }
  [...el.children].forEach(b => { b.setAttribute('aria-pressed', b.textContent === val); b.onclick = () => cb(b.textContent); });
}
function renderStats(id, days) {
  const s = SECTIONS[id], l = days.filter(s.has), rows = [], best = (fn) => l.length ? Math.max(...l.map(fn)) : null;
  const st = ['Current streak', plural(streak(s.has), 'day')], dash = '–';
  if (id === 'sleep') {
    const a = mean(l.map(d => store.sleep[d].h)), sc = l.map(s.score).filter(v => v != null);
    rows.push(['Average sleep', a == null ? dash : hm(a)], ['Best score', sc.length ? Math.max(...sc) : dash], ['Lowest score', sc.length ? Math.min(...sc) : dash], ['Nights at 80+', sc.filter(v => v >= 80).length], ['Nights logged', `${l.length} of ${days.length}`], st);
  } else if (id === 'workouts') {
    const in_ = new Set(days), w = store.workouts.filter(e => in_.has(e.d)), by = acts().map(a => [a.name, sum(w.filter(e => e.type === a.id).map(e => e.h))]).sort((a, b) => b[1] - a[1]);
    rows.push(['Sessions', w.length], ['Active days', `${l.length} of ${days.length}`], ['Average session', w.length ? hrs(Math.round(mean(w.map(e => e.h)) * 10) / 10) : dash], ['Most time on', by[0][1] ? by[0][0] : dash], ['Biggest day', l.length ? hrs(best(s.val)) : dash], st);
  } else if (id === 'code') {
    rows.push(['Average per day', l.length ? hrs(Math.round(sum(l.map(s.val)) / days.length * 10) / 10) : dash], ['Days coded', `${l.filter(d => s.val(d) > 0).length} of ${days.length}`], ['Biggest day', l.length ? hrs(best(s.val)) : dash], st);
  } else {
    rows.push(['Total revenue', l.length ? money(sum(l.map(s.val))) : dash], ['Best day', l.length ? money(best(s.val)) : dash], ['Days with sales', l.filter(d => s.val(d) > 0).length], ['Days logged', `${l.length} of ${days.length}`], st);
  }
  $('stats').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
}

/* ============ chart ============ */
function model(id, days) {
  const s = SECTIONS[id], m = mode[id], buckets = [];
  const weekly = range === 'Year' && m !== 'Growth';
  for (let i = 0; i < days.length; i += weekly ? 7 : 1) buckets.push(days.slice(i, i + (weekly ? 7 : 1)));
  const label = b => weekly ? `Week of ${fmtDate(b[0])}` : dayName(b[0]);
  if (id === 'sleep') {
    const g = m === 'Score' ? s.score : d => store.sleep[d].h;
    const vals = buckets.map(b => mean(b.filter(s.has).map(g).filter(v => v != null))), real = vals.filter(v => v != null);
    const avg = mean(days.filter(s.has).map(g).filter(v => v != null)), lo = real.length ? Math.min(...real) : 60;
    const f = m === 'Score' ? v => String(Math.round(v)) : hm;
    return { type: 'line', buckets, label, f, series: [{ name: m === 'Score' ? (weekly ? 'Average score' : 'Score') : (weekly ? 'Average sleep' : 'Slept'), color: s.color, vals }], bands: m === 'Score',
      min: m === 'Score' ? lo >= 50 ? 50 : Math.floor(lo / 20) * 20 : 0, max: m === 'Score' ? 100 : Math.max(10, ...real), ref: avg == null ? null : [avg, `Average ${f(avg)}`] };
  }
  const f = id === 'revenue' ? money : v => hrs(Math.round(v * 100) / 100);
  const mk = (name, color, g) => {
    let run = 0; return { name, color, vals: buckets.map(b => { const v = sum(b.map(g)); return m === 'Growth' ? (run += v) : v; }) };
  };
  let series;
  if (id === 'workouts') {
    const map = {}; store.workouts.forEach(w => { const k = w.d + w.type; map[k] = (map[k] || 0) + w.h; });
    series = acts().map(a => mk(a.name, a.color, d => map[d + a.id] || 0)).filter(x => x.vals.some(v => v > 0));
    if (!series.length) series = [mk('Workouts', s.color, () => 0)];
  } else series = [mk(id === 'code' ? 'Coding' : 'Revenue', s.color, s.val)];
  const tot = buckets.map((_, i) => sum(series.map(x => x.vals[i])));
  return { type: m === 'Growth' ? 'area' : 'bar', buckets, label, f, series, min: 0, max: Math.max(...tot, id === 'revenue' ? 10 : 2), total: series.length > 1 };
}
function ticks(min, max) {
  const raw = (max - min) / 4, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= raw - 1e-9);
  const out = []; for (let v = min; v < max + step - 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}
let lastChart = null, chartRaf, hover = null;
function drawChart(id, days) {
  cancelAnimationFrame(chartRaf);
  const m = model(id, days), box = $('chart'), logged = days.some(SECTIONS[id].has), any = m.type === 'line' ? m.series[0].vals.some(v => v != null) : logged;
  const key = [id, range, offset, mode[id], sampling, m.series.map(s => s.name)].join();
  const prev = lastChart && lastChart.key === key ? lastChart : null;
  $('legend').innerHTML = m.series.length > 1 || (id === 'workouts' && any) ? m.series.map(s => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join('') : `<span>${id === 'sleep' ? (mode.sleep === 'Score' ? 'Sleep score' : 'Hours slept') : m.type === 'area' ? 'Running total' : ''}${range === 'Year' && m.type !== 'area' ? (id === 'sleep' ? ', weekly average' : 'Weekly totals') : m.type === 'bar' ? 'Per day' : ''}</span>`;
  if (m.ref && any) $('legend').innerHTML += `<span><i class="dash"></i>${m.ref[1]}</span>`;
  box.setAttribute('aria-label', `${SECTIONS[id].name} chart, ${range.toLowerCase()}. Use left and right arrow keys to read values.`);
  box.innerHTML = `<svg></svg>${any ? '' : `<div class="empty">${logged ? '<b>No scores yet</b>Add a score to a night, or switch to Hours.' : '<b>Nothing here yet</b>Log a day and your chart starts growing.'}</div>`}<div class="tip"></div>`;
  lastChart = { key, m, any, vals: m.series.map(s => s.vals) };
  const animate = !calm.matches && !document.hidden && any, t0 = performance.now();
  const frame = now => {
    const k = animate ? clamp((now - t0) / (prev ? 650 : 950), 0, 1) : 1, e = 1 - (1 - k) ** 3;
    const vals = prev ? m.series.map((s, i) => s.vals.map((v, j) => { const a = prev.vals[i]?.[j]; return v == null || a == null ? v : a + (v - a) * e; })) : m.series.map(s => s.vals);
    paintChart(m, vals, any, prev ? 1 : e, k === 1);
    if (k < 1) chartRaf = requestAnimationFrame(frame);
  };
  frame(t0);
}
function paintChart(m, vals, any, reveal, done) {
  const box = $('chart'), svg = box.querySelector('svg'), W = box.clientWidth, H = box.clientHeight;
  const tk = m.bands ? Array.from({ length: (100 - m.min) / (m.min < 50 ? 20 : 10) + 1 }, (_, i) => m.min + i * (m.min < 50 ? 20 : 10)) : m.f === hm ? Array.from({ length: Math.ceil(m.max / 2) + 1 }, (_, i) => i * 2) : ticks(m.min, m.max), top = tk.at(-1), n = m.buckets.length;
  const fT = m.series[0].name === 'Revenue' ? v => store.currency + (top >= 10000 && v ? num(v / 1000) + 'K' : num(v)) : m.bands ? v => String(v) : v => num(v, 2) + 'h';
  const L = Math.max(...tk.map(v => fT(v).length)) * 7.200 + 14, R = m.type === 'bar' ? 6 : 16, T = 26, B = 30, pw = W - L - R, ph = H - T - B;
  const bar = m.type === 'bar', X = i => bar ? L + pw * (i + .5) / n : L + (n > 1 ? pw * i / (n - 1) : 0), Y = v => T + ph * (1 - (v - m.min) / (top - m.min));
  let o = `<defs><clipPath id="rv"><rect x="0" y="-20" width="${bar ? W : L + (pw + R) * reveal}" height="${H + 40}"/></clipPath>`;
  if (m.bands) {
    const pct = v => clamp((top - v) / (top - m.min) * 100, 0, 100);
    const st = BANDS.map(([lo, c], i) => { const hi = i ? BANDS[i - 1][0] : 100; return `<stop offset="${pct(hi - .8)}%" stop-color="${c}"/><stop offset="${pct(lo + .8)}%" stop-color="${c}"/>`; }).join('');
    o += `<linearGradient id="bg" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${Y(top)}" y2="${Y(m.min)}">${st}</linearGradient>`;
  }
  m.series.forEach((s, i) => o += `<linearGradient id="f${i}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${s.color}" stop-opacity="${m.series.length > 1 ? .42 : .26}"/><stop offset="1" stop-color="${s.color}" stop-opacity="${m.series.length > 1 ? .14 : 0}"/></linearGradient>`);
  o += '</defs>';
  tk.forEach(v => o += `<path d="M${L} ${Y(v)}H${W - R}" stroke="rgba(255,255,255,${v === m.min ? .18 : .07})"/><text x="${L - 10}" y="${Y(v) + 4}" text-anchor="end">${fT(v)}</text>`);
  // x labels
  let lastX = -99;
  m.buckets.forEach((b, i) => {
    let t = null;
    if (range === 'Week') t = i === n - 1 && !offset ? 'Today' : fmtDate(b[0], { weekday: 'short' });
    else if (range === 'Month') { if ((n - 1 - i) % 7 === 0) t = i === n - 1 && !offset ? 'Today' : fmtDate(b[0]); }
    else { const f = b.find(d => d.endsWith('-01')); if (f) t = fmtDate(f, { month: 'short' }); }
    const gap = range === 'Year' ? 38 : range === 'Week' ? 34 : 50;
    if (t && X(i) - lastX >= gap) { lastX = X(i); o += `<text x="${clamp(X(i), L + 8, W - 18)}" y="${H - 6}" text-anchor="middle">${t}</text>`; }
  });
  if (m.ref && any) o += `<path d="M${L} ${Y(m.ref[0])}H${W - R}" stroke="#a3adb8" stroke-width="1.500" stroke-dasharray="6 4" opacity=".75"/>`;
  o += '<g clip-path="url(#rv)">';
  const base = Y(m.min);
  if (any && bar) {
    const bw = clamp(pw / n - 2, 1.500, 24);
    for (let i = 0; i < n; i++) {
      const segs = vals.map((v, s) => [v[i] * reveal, m.series[s].color]).filter(x => x[0] > .001); let acc = 0;
      segs.forEach(([v, c], k) => {
        const y1 = Y(acc + v), y0 = Y(acc) - (k ? 2 : 0), last = k === segs.length - 1, h = Math.max(y0 - y1, 1), r = last ? Math.min(4, bw / 2, h) : 0, x = X(i) - bw / 2;
        o += `<path d="M${x} ${y0}V${y0 - h + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y0}Z" fill="${c}"/>`; acc += v;
      });
    }
  } else if (any && m.type === 'area') {
    let under = Array(n).fill(0);
    vals.forEach((v, s) => {
      const up = v.map((x, i) => x + under[i]), line = up.map((x, i) => `${i ? 'L' : 'M'}${X(i)} ${Y(x)}`).join('');
      const back = under.map((x, i) => `L${X(i)} ${Y(x)}`).reverse().join('');
      o += `<path d="${line}${back}Z" fill="url(#f${s})"/><path d="${line}" fill="none" stroke="${m.series[s].color}" stroke-width="2.200" stroke-linejoin="round" stroke-linecap="round"/>`;
      under = up;
    });
  } else if (any) {
    const pts = vals[0].map((v, i) => v == null ? null : [X(i), Y(v), v]).filter(Boolean), line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join('');
    const stroke = m.bands ? 'url(#bg)' : m.series[0].color;
    o += `<path d="${line}L${pts.at(-1)[0]} ${base}L${pts[0][0]} ${base}Z" fill="${stroke}" opacity=".1"/><path d="${line}" fill="none" stroke="${stroke}" stroke-width="2.500" stroke-linejoin="round" stroke-linecap="round"/>`;
    if (pts.length <= 31) pts.forEach(p => o += `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="${m.bands ? band(Math.round(p[2]))[1] : m.series[0].color}" stroke="#3a3440" stroke-width="2"/>`);
  }
  o += '</g>';
  if (any && done && !bar) {
    let i = n - 1, v; if (m.type === 'line') { while (i >= 0 && vals[0][i] == null) i--; v = vals[0][i]; } else v = sum(vals.map(a => a[i]));
    const c = m.bands ? band(Math.round(v))[1] : m.series.at(-1).color;
    o += `<circle class="halo" cx="${X(i)}" cy="${Y(v)}" r="5" fill="${c}"/><circle cx="${X(i)}" cy="${Y(v)}" r="5" fill="${c}" stroke="#3a3440" stroke-width="2"/><text class="end" x="${Math.min(X(i) + 6, W)}" y="${Y(v) - 13}" text-anchor="end" stroke="#3a3440" stroke-width="4" paint-order="stroke">${m.f(v)}</text>`;
  }
  o += `<path class="cross" d="" stroke="rgba(255,255,255,.4)"/>`;
  svg.setAttribute('width', W); svg.setAttribute('height', H); svg.innerHTML = o;
  box._g = { X, L, R, T, H, B, W, n, pw, bar };
}
function hoverAt(i) {
  const box = $('chart'), g = box._g, tip = box.querySelector('.tip'), cross = box.querySelector('.cross');
  if (!g || !lastChart || !lastChart.any || !tip) return;
  hover = i; const { m } = lastChart, b = m.buckets[i], id = cur;
  tip.textContent = ''; const p = document.createElement('p'); p.textContent = m.label(b); tip.append(p);
  const row = (v, name, c) => { const d = document.createElement('div'); if (c) { const k = document.createElement('i'); k.style.background = c; d.append(k); } const e = document.createElement('b'); e.textContent = v; d.append(e, name); tip.append(d); };
  if (m.type === 'line') { const v = m.series[0].vals[i]; v == null ? row(b.some(SECTIONS.sleep.has) ? 'No score' : 'Not logged', '') : row(m.f(v), m.bands ? band(Math.round(v))[2] : m.series[0].name, m.bands ? band(Math.round(v))[1] : m.series[0].color); if (m.ref) row(m.ref[1].replace('Average ', ''), 'average', '#a3adb8'); }
  else {
    if (m.total) row(m.f(sum(m.series.map(s => s.vals[i]))), 'total');
    [...m.series].reverse().forEach(s => { if (s.vals[i] > 0 || m.series.length === 1) row(m.f(s.vals[i]), id === 'revenue' && !b.some(SECTIONS.revenue.has) && m.type === 'bar' ? 'not logged' : s.name, s.color); });
  }
  cross.setAttribute('d', `M${g.X(i)} ${g.T}V${g.H - g.B}`);
  tip.classList.add('show'); const w = tip.offsetWidth, x = g.X(i);
  tip.style.transform = `translate(${clamp(x + 16 + w > g.W ? x - w - 16 : x + 16, 0, g.W - w)}px, ${g.T + 6}px)`;
}
function hoverOff() { hover = null; const b = $('chart'); b.querySelector('.tip')?.classList.remove('show'); b.querySelector('.cross')?.setAttribute('d', ''); }
$('chart').addEventListener('pointermove', e => {
  const g = $('chart')._g; if (!g) return; const x = e.clientX - $('chart').getBoundingClientRect().left - g.L;
  hoverAt(clamp(g.bar ? Math.floor(x / g.pw * g.n) : Math.round(x / g.pw * (g.n - 1)), 0, g.n - 1));
});
$('chart').addEventListener('pointerdown', e => $('chart').dispatchEvent(new PointerEvent('pointermove', e)));
$('chart').addEventListener('pointerleave', hoverOff); $('chart').addEventListener('blur', hoverOff);
$('chart').addEventListener('keydown', e => {
  const g = $('chart')._g, k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!k || !g) return;
  e.preventDefault(); hoverAt(hover == null ? g.n - 1 : clamp(hover + k, 0, g.n - 1));
});
$('older').onclick = () => { offset++; renderDetail(false); };
$('newer').onclick = () => { offset = Math.max(0, offset - 1); renderDetail(false); };

/* ============ logging ============ */
// Accepts 7.5, 7:30, 7h 30m, 7h, 450m
// A scroll wheel, like setting an alarm. Scroll, tap a number, use the arrow keys or type
function wheel(el, count, start, onchange) {
  const ROW = 42; let want = null, wantT, typed = '', typedT, last = -1;
  el.innerHTML = Array.from({ length: count }, (_, i) => `<span data-i="${i}">${i}</span>`).join('');
  const at = () => want ?? clamp(Math.round(el.scrollTop / ROW), 0, count - 1);
  const paint = () => {
    const v = at(); if (v === last) return;
    el.children[last]?.classList.remove('on'); el.children[v].classList.add('on'); last = v;
    el.setAttribute('aria-valuenow', v); onchange();
  };
  const to = (v, smooth) => {
    want = clamp(v, 0, count - 1); clearTimeout(wantT); wantT = setTimeout(() => { want = null; paint(); }, 700);
    el.scrollTo({ top: want * ROW, behavior: smooth && !calm.matches ? 'smooth' : 'instant' }); paint();
  };
  const hands = () => { want = null; clearTimeout(wantT); };
  el.addEventListener('scroll', paint, { passive: true });
  el.addEventListener('wheel', e => { // a trackpad glides, a notched mouse wheel moves one number per click
    if (e.deltaMode === 1 || (Math.abs(e.deltaY) >= 80 && e.wheelDeltaY % 120 === 0)) { e.preventDefault(); to(at() + Math.sign(e.deltaY), true); } else hands();
  }, { passive: false });
  el.addEventListener('touchstart', hands, { passive: true });
  el.addEventListener('click', e => { const i = e.target.dataset.i; if (i != null) to(+i, true); });
  el.addEventListener('keydown', e => {
    const k = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 }[e.key];
    if (k) { e.preventDefault(); to(at() + k); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); to(e.key === 'Home' ? 0 : count - 1); }
    else if (/^\d$/.test(e.key)) { typed = +(typed + e.key) < count ? typed + e.key : e.key; clearTimeout(typedT); typedT = setTimeout(() => typed = '', 1200); to(+typed); }
  });
  to(start); return at;
}
// Clears everything logged in this section for the day on show
const loggedOn = (id, d) => id === 'workouts' ? mine.workouts.some(w => w.d === d) : d in mine[id];
function syncReset() {
  const b = $('resetBtn'); if (!b || !cur) return; const id = cur, d = logDay, day = dayName(d).replace(/^(Today|Yesterday)$/, x => x.toLowerCase());
  b.disabled = !loggedOn(id, d); b.setAttribute('aria-label', `Reset ${SECTIONS[id].name} for ${day}`); b.title = b.disabled ? 'Nothing saved for this day' : `Clear what you saved for ${day}`;
  b.onclick = () => { change(m => { if (id === 'workouts') m.workouts = m.workouts.filter(w => w.d !== d); else delete m[id][d]; }, `${SECTIONS[id].name} reset for ${day}`); buildLog(); };
}
let picked = 'weights', pickedH = 1;
function buildLog() {
  if (!cur) return;
  const id = cur, el = $('log'), t = today(), d = logDay;
  const title = { sleep: 'Log your sleep', workouts: 'Log a workout', code: 'Log coding time', revenue: 'Log Depop revenue' }[id];
  const day = `<div class="log-top"><h2>${title}</h2><button type="button" class="reset" id="resetBtn">Reset</button></div><div class="day"><button type="button" class="round sm" data-d="-1" aria-label="Previous day"><svg viewBox="0 0 24 24"><path d="m14 6-6 6 6 6"/></svg></button><label><span>${id === 'sleep' && d === t ? 'Woke up today' : dayName(d)}</span><input type="date" max="${t}" value="${d}" aria-label="Day"></label><button type="button" class="round sm" data-d="1" aria-label="Next day" ${d >= t ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="m10 6 6 6-6 6"/></svg></button></div>`;
  const real = mine;
  if (id === 'sleep') {
    const e = real.sleep[d];
    el.innerHTML = `${day}<form novalidate style="display:contents">
      <div class="field"><span>Time slept</span><div class="wheels">
        <div class="wheel" id="slH" tabindex="0" role="spinbutton" aria-label="Hours slept" aria-valuemin="0" aria-valuemax="23"></div><span>hours</span>
        <div class="wheel" id="slM" tabindex="0" role="spinbutton" aria-label="Minutes slept" aria-valuemin="0" aria-valuemax="59"></div><span>min</span></div></div>
      <div class="score"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44"/><circle class="arc" cx="50" cy="50" r="44" pathLength="100" stroke-dasharray="100 200" stroke-dashoffset="100"/><text x="50" y="59.500">–</text></svg>
        <label class="field"><span>Sleep score</span><span class="big small"><input id="slS" inputmode="numeric" maxlength="3" autocomplete="off" placeholder="0 to 100" value="${e?.score ?? ''}"></span></label></div>
      <p class="err" role="alert"></p><button class="primary">${e ? 'Update sleep' : 'Save sleep'}</button></form>`;
    const S = $('slS'), err = el.querySelector('.err'), mins = e ? Math.round(e.h * 60) : 480, clear = () => { err.textContent = ''; };
    const H = wheel($('slH'), 24, Math.min(23, Math.floor(mins / 60)), clear), M = wheel($('slM'), 60, mins % 60, clear);
    const typed = () => { const v = S.value.trim(); return v === '' ? null : ok(+v, 100) ? Math.round(+v) : NaN; };
    const show = () => {
      if (!S.isConnected) return; // the panel was rebuilt or closed
      const v = typed(), has = v != null && !isNaN(v), box = el.querySelector('.score'); box.style.setProperty('--sc', has ? band(v)[1] : 'transparent');
      box.querySelector('.arc').style.strokeDashoffset = 100 - (has ? v : 0); box.querySelector('text').textContent = has ? v : '–';
    };
    S.oninput = () => { clear(); show(); };
    el.querySelector('form').onsubmit = ev => {
      ev.preventDefault(); const t = H() * 60 + M(), v = typed();
      if (!t) { err.textContent = 'Scroll to how long you slept.'; $('slH').focus(); return; }
      if (Number.isNaN(v)) { err.textContent = 'Your score needs to be between 0 and 100.'; S.focus(); return; }
      change(m => { m.sleep[d] = { h: Math.round(t / 60 * 1e4) / 1e4, score: v }; }, `${hm(t / 60)} of sleep saved${v == null ? '' : `, score ${v}`}`); buildLog();
    };
    requestAnimationFrame(show);
  } else if (id === 'workouts') {
    if (!act(picked) || act(picked).gone) picked = 'weights';
    const chip = a => `<button type="button" class="chip" data-a="${a.id}" style="--c:${a.color}">${svgIcon(a.icon)}<span>${a.name}</span></button>`;
    el.innerHTML = `${day}<div class="acts" role="group" aria-label="Workout">${acts().filter(a => !a.gone).map(a => ACTS.includes(a) ? chip(a) : `<div class="own">${chip(a)}<button type="button" class="drop" data-x="${a.id}" aria-label="Remove ${a.name} from this list" title="Remove from this list"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg></button></div>`).join('')}
        <button type="button" class="chip new" id="newAct" aria-expanded="false">${svgIcon('<path d="M12 5v14M5 12h14"/>')}<span>New workout</span></button></div>
      <form class="new-act" novalidate hidden><span class="big small"><input id="actName" maxlength="24" autocomplete="off" placeholder="Type a workout" aria-label="Workout name"></span><button>Add</button><p class="err" role="alert"></p></form>
      <div class="hours" role="group" aria-label="Hours">${[.5, 1, 1.5, 2, 3].map(h => `<button type="button" class="chip" data-h="${h}" style="--c:#8b98a6">${h}h</button>`).join('')}</div><button class="primary" type="button"></button>`;
    const sync = () => {
      el.querySelectorAll('[data-a]').forEach(b => b.setAttribute('aria-pressed', b.dataset.a === picked));
      el.querySelectorAll('[data-h]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.h === pickedH));
      el.querySelector('.primary').textContent = `Add ${pickedH}h ${act(picked).name.toLowerCase()}`;
    };
    el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { picked = b.dataset.a; sync(); });
    el.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { pickedH = +b.dataset.h; sync(); });
    const form = el.querySelector('.new-act'), err = form.querySelector('.err'), name = $('actName');
    $('newAct').onclick = () => { form.hidden = !form.hidden; $('newAct').setAttribute('aria-expanded', !form.hidden); err.textContent = ''; if (!form.hidden) name.focus(); };
    name.oninput = () => { err.textContent = ''; };
    name.onkeydown = ev => { if (ev.key === 'Escape') { form.hidden = true; $('newAct').setAttribute('aria-expanded', false); $('newAct').focus(); ev.stopPropagation(); } };
    form.onsubmit = ev => {
      ev.preventDefault(); const n = tidy(name.value), same = acts().find(a => a.name.toLowerCase() === n.toLowerCase());
      if (!n) { err.textContent = 'Type a name first, like Yoga.'; name.focus(); return; }
      if (same && !same.gone) { picked = same.id; buildLog(); toast(`${same.name} is already in your list`); return; }
      const id = same ? same.id : 'own-' + (1 + Math.max(0, ...mine.custom.map(c => +c.id.slice(4))));
      change(m => { if (same) delete m.custom.find(c => c.id === id).gone; else m.custom.push({ id, name: n }); }, `${n} added to your workouts`);
      picked = id; buildLog(); el.querySelector(`[data-a="${id}"]`).focus();
    };
    // Taking a workout off the list never touches sessions already logged with it
    el.querySelectorAll('[data-x]').forEach(b => b.onclick = () => {
      const id = b.dataset.x, a = act(id);
      change(m => { if (m.workouts.some(w => w.type === id)) m.custom.find(c => c.id === id).gone = true; else m.custom = m.custom.filter(c => c.id !== id); }, `${a.name} removed from the list`); buildLog(); $('newAct').focus();
    });
    el.querySelector('.primary').onclick = () => change(m => m.workouts.push({ id: uid(), d, type: picked, h: pickedH }), `${pickedH}h ${act(picked).name.toLowerCase()} added`);
    sync();
  } else if (id === 'code') {
    const v = real.code[d], opts = [.5, 1, 2, 3, 4, 5, 6, 8];
    el.innerHTML = `${day}<div class="field"><span>Tap how long you learned</span><div class="hours four" role="group" aria-label="Hours">${opts.map(h => `<button type="button" class="chip" data-h="${h}" aria-pressed="${h === v}" style="--c:${SECTIONS.code.color}">${h}h</button>`).join('')}</div></div>`;
    const save = h => { change(m => { m.code[d] = h; }, `${hrs(h)} of coding saved`); buildLog(); };
    el.querySelectorAll('[data-h]').forEach(b => b.onclick = () => save(+b.dataset.h));
  } else {
    const v = real.revenue[d];
    el.innerHTML = `${day}<form novalidate style="display:contents"><div class="field"><label for="rvN">Revenue for the day</label><span class="big"><select aria-label="Currency">${CURRENCIES.map(c => `<option ${c === real.currency ? 'selected' : ''}>${c}</option>`).join('')}</select><input id="rvN" inputmode="decimal" autocomplete="off" placeholder="0" value="${v ?? ''}"></span></div>
      <p class="field">Log 0 on days with no sales so your average stays accurate.</p><p class="err" role="alert"></p><button class="primary">${v != null ? 'Update revenue' : 'Save revenue'}</button></form>`;
    el.querySelector('select').onchange = e => change(m => { m.currency = e.target.value; }, `Currency set to ${e.target.value}`);
    el.querySelector('form').onsubmit = ev => {
      ev.preventDefault(); const s = $('rvN').value.replace(/[$£€,\s]/g, ''), n = +s;
      if (s === '' || !ok(n, 1e7)) { el.querySelector('.err').textContent = 'Enter an amount, like 45 or 45.50.'; $('rvN').focus(); return; }
      const r = Math.round(n * 100) / 100; change(m => { m.revenue[d] = r; }, `${mine.currency}${r.toFixed(r % 1 ? 2 : 0)} saved`); buildLog();
    };
  }
  syncReset();
  const di = el.querySelector('.day input');
  di.onchange = () => { if (isDay(di.value) && di.value <= today()) { logDay = di.value; buildLog(); } };
  di.onclick = () => { try { di.showPicker(); } catch {} };
  el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { const n = shift(d, +b.dataset.d); if (n <= today()) { logDay = n; buildLog(); $('log').querySelector(`[data-d="${b.dataset.d}"]`)?.focus(); } });
}

/* ============ toast, menu, backup ============ */
let toastT;
function toast(msg, undo) {
  const t = $('toast'); t.textContent = ''; const s = document.createElement('span'); s.textContent = msg; t.append(s);
  if (undo) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Undo'; b.onclick = undo; t.append(b); }
  t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), undo ? 6000 : 3000);
}
const menu = on => { $('menu').hidden = !on; $('menuBtn').setAttribute('aria-expanded', on); };
$('menuBtn').onclick = e => { e.stopPropagation(); menu($('menu').hidden); };
document.addEventListener('click', e => { if (!$('menu').contains(e.target)) menu(false); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (looking) look(false); else if (!$('menu').hidden) { menu(false); $('menuBtn').focus(); } else if (cur && !/INPUT|SELECT/.test(document.activeElement.tagName)) go('');
});
$('sampleBtn').onclick = () => { menu(false); setSample(true); refresh(); };
$('sampleExit').onclick = () => { setSample(false); refresh(); };
$('exportBtn').onclick = () => {
  menu(false); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(mine, null, 2)], { type: 'application/json' }));
  a.download = `command-center-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast('Backup exported');
};
$('importBtn').onclick = () => { menu(false); $('importFile').click(); };
$('importFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const raw = JSON.parse(await f.text());
    if (!raw || raw.v !== 1 || !raw.sleep) throw 0;
    const next = clean(raw); change(m => Object.assign(m, next), 'Backup imported'); buildLog();
  } catch { toast("That file isn't a Command Center backup"); }
};

let looking = false;
function look(on) {
  looking = on; document.body.classList.toggle('looking', on); World.free(on);
  $('lookBtn').setAttribute('aria-pressed', on); $('lookBtn').setAttribute('aria-label', on ? 'Bring the panels back' : 'Look around');
}
$('lookBtn').onclick = () => look(!looking);

// Browsers only allow sound after a click or key press, so it fades in on the first one unless it was turned off before.
function sound(on, save) {
  Sound.set(on); $('soundBtn').setAttribute('aria-pressed', on);
  if (save) try { localStorage.setItem('command-center-sound', on ? '1' : '0'); } catch {}
}
$('soundBtn').onclick = () => sound(!Sound.on, true);
{
  let off = false; try { off = localStorage.getItem('command-center-sound') === '0'; } catch {}
  const first = e => {
    if (e.type === 'keydown' && (e.key === 'Escape' || e.metaKey || e.ctrlKey || e.altKey)) return;
    removeEventListener('click', first, true); removeEventListener('keydown', first, true);
    if (!$('soundBtn').contains(e.target)) sound(true);
  };
  if (!off) { addEventListener('click', first, true); addEventListener('keydown', first, true); }
}

/* ============ cursor ============
   A clear glass arrow. It is a true system cursor, so it never trails behind the mouse */
function glassCursor(on) {
  const draw = k => {
    const c = document.createElement('canvas'); c.width = c.height = 32 * k; const g = c.getContext('2d'); g.scale(k, k); g.lineJoin = 'round';
    const p = new Path2D('M4.6 3.6 L4.6 23.4 Q4.6 25.6 6.300 24.200 L11.200 19.900 Q11.900 19.300 12.800 19.300 L19.200 19.300 Q21.500 19.300 19.900 17.700 L6.400 3.300 Q4.600 1.500 4.600 3.600 Z');
    const shade = (stops, x0, y0, x1, y1) => { const f = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, v]) => f.addColorStop(o, v)); return f; };
    g.save(); g.shadowColor = 'rgba(10,6,24,.55)'; g.shadowBlur = 4 * k; g.shadowOffsetY = 1.5 * k; g.lineWidth = 3; g.strokeStyle = 'rgba(28,20,46,.62)'; g.stroke(p); g.restore();
    g.save(); g.clip(p); g.clearRect(0, 0, 32, 32); // keep the inside see-through
    g.fillStyle = shade(on ? [[0, 'rgba(255,255,255,.95)'], [1, 'rgba(255,255,255,.62)']] : [[0, 'rgba(255,255,255,.52)'], [.5, 'rgba(235,240,255,.16)'], [1, 'rgba(255,255,255,.34)']], 4, 3, 17, 24); g.fillRect(0, 0, 32, 32);
    g.lineWidth = 3.4; g.strokeStyle = shade([[0, 'rgba(255,255,255,.55)'], [.55, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,.4)']], 4, 3, 17, 24); g.stroke(p); g.restore();
    g.lineWidth = 1.15; g.strokeStyle = 'rgba(255,255,255,.96)'; g.stroke(p);
    return c.toDataURL();
  };
  const one = draw(1);
  return [`url(${one}) 5 3`, `image-set(url(${one}) 1x, url(${draw(2)}) 2x) 5 3`];
}
if (matchMedia('(any-pointer: fine)').matches) {
  const put = (name, on, last) => { const [plain, sharp] = glassCursor(on), v = CSS.supports('cursor', `${sharp}, ${last}`) ? sharp : plain; document.documentElement.style.setProperty(name, `${v}, ${last}`); };
  put('--cur', false, 'auto'); put('--cur-on', true, 'pointer'); document.documentElement.classList.add('glass-cursor');
}

/* ============ start ============ */
$('dock').innerHTML = IDS.map(id => `<button type="button" data-id="${id}" style="--c:${SECTIONS[id].color}">${svgIcon(SECTIONS[id].icon)}<span>${SECTIONS[id].name}</span></button>`).join('');
$('dock').querySelectorAll('button').forEach(b => b.onclick = () => go(b.dataset.id));
$('home').onclick = () => go('');
addEventListener('hashchange', route);
let rs; new ResizeObserver(() => { clearTimeout(rs); rs = setTimeout(() => { if (cur) { if (lastChart && !$('detail').hidden) paintChart(lastChart.m, lastChart.vals, lastChart.any, 1, true); } else layoutHub(); }, 60); }).observe(document.body);
addEventListener('resize', () => { if (!cur) layoutHub(); });
// Roll over to the new day if the page was left open
let seen = today();
document.addEventListener('visibilitychange', () => { if (!document.hidden && today() !== seen) { seen = logDay = today(); refresh(); buildLog(); } });
floaty($('core'), 24); renderHub(); route();
let live = false;
World.ready(() => { document.body.classList.remove('arriving'); if (live && !cur) renderHub(); setTimeout(() => { launch = false; }, 2500); setTimeout(() => World.warm?.(), 2500); });
live = true;
})();
