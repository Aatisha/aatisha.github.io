// SSEC Polar Data, the redesign prototype: state, the four views, sharing and details.
//
// Product decisions this prototype makes concrete:
//   - One workspace, organised by what scientists study (snow, sea ice, winds), with the satellite as a
//     setting of each product rather than a folder to dig through.
//   - Time is the main control: a timeline with the product's headline number drawn along it, so a
//     change is visible before you scrub to it. Nothing waits on an "Apply" button.
//   - Comparison is a mode with three tools: side by side (synced), swipe, and a difference map.
//   - Every view says where its data came from, how fresh it is, and what's missing.
//   - Sharing sends the view, not just a picture: a link that reopens it, a finished figure, the data
//     files and a citation.
import {
  DAYS, LAST, fmtDay, fmtDate, fmtDoy, isoDay, dayFromIso, SOURCES, sourceLabel, GAPS, DELAYS, latestDay, gapNote,
  GROUPS, PRODUCTS, productsIn, median,
} from './data.js';
import { MapView, newView, thumb, metric, frame, cssColor, diffColor, PALETTES, REGIONS, figure, DIFF_RANGE, noData } from './map.js';

// ---------- Icons ----------
const I = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
const ICON = {
  today: I('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>'),
  explore: I('<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>'),
  compare: I('<rect x="3.5" y="4.5" width="7" height="15" rx="2"/><rect x="13.5" y="4.5" width="7" height="15" rx="2"/>'),
  history: I('<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>'),
  play: I('<path d="M8 5.5v13l10-6.5-10-6.5Z" fill="currentColor"/>'),
  pause: I('<path d="M8 5v14M16 5v14" stroke-width="2.6"/>'),
  prev: I('<path d="m15 6-6 6 6 6"/>'),
  next: I('<path d="m9 6 6 6-6 6"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
  minus: I('<path d="M5 12h14"/>'),
  fit: I('<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4"/>'),
  info: I('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>'),
  share: I('<path d="M12 15V4M8 8l4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>'),
  bookmark: I('<path d="M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1Z"/>'),
  close: I('<path d="M6 6l12 12M18 6 6 18"/>'),
  link: I('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  download: I('<path d="M12 4v11M8 11l4 4 4-4M5 20h14"/>'),
  copy: I('<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
  swipe: I('<path d="m9 7-5 5 5 5M15 7l5 5-5 5"/>'),
  check: I('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  alert: I('<path d="M12 4 2.5 20h19L12 4Z"/><path d="M12 10v4.5M12 17.5h.01"/>'),
  cloudoff: I('<path d="M4 4l16 16M8.5 7.3A5.5 5.5 0 0 1 17.4 10H18a3.5 3.5 0 0 1 2.6 5.9M17 18H7a4 4 0 0 1-1.3-7.8"/>'),
  arrow: I('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  expand: I('<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>'),
};

// ---------- State ----------
const state = {
  view: 'today',
  product: 'sic',
  region: 'arctic',
  day: LAST,
  sources: {},           // the chosen source per product
  palette: 'auto',
  playing: false,
  speed: 1,
  mode: 'loop',
  dir: 1,
  cmp: { mode: 'side', a: { day: LAST - 7, region: 'arctic', source: null }, b: { day: LAST, region: 'arctic', source: null } },
};
const exploreView = newView();
const compareView = newView();
const P = () => PRODUCTS[state.product];
const sourceOf = (product = state.product) => state.sources[product] ?? PRODUCTS[product].default ?? PRODUCTS[product].sources[0];
// Explore can show both poles at once; everywhere else shows one, the Arctic when both are chosen.
const oneRegion = () => (state.region === 'both' ? 'arctic' : state.region);
const here = (over = {}) => ({ product: state.product, region: oneRegion(), day: state.day, source: sourceOf(), palette: state.palette, ...over });
const regionLabel = (r) => (r === 'both' ? 'Both poles' : REGIONS[r].label);
// The other products of the same group: the parameter tabs (SIC, THK, AGE, IST, MOT).
const siblings = (product = state.product) => productsIn(PRODUCTS[product].group);

// ---------- Formatting ----------
const fmt = (v, digits) => (v == null || Number.isNaN(v) ? '—' : v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
const signed = (v, digits) => (v == null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmt(Math.abs(v), digits)}`);
const lonLat = (lon, lat) => `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}  ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const RESOLUTION = { AMSR2: '10 km', VIIRS: '750 m', MODIS: '2 km', AVHRR: '4 km', 'LEO-GEO': '8 km' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- The address: every view can be reopened from its link ----------
function toHash() {
  const q = new URLSearchParams();
  q.set('p', state.product);
  if (state.view === 'compare') {
    q.set('m', state.cmp.mode);
    const slot = (s) => `${isoDay(s.day)}.${s.region}.${s.source ?? sourceOf()}`;
    q.set('a', slot(state.cmp.a)); q.set('b', slot(state.cmp.b));
  } else {
    q.set('r', state.region); q.set('d', isoDay(state.day));
    if (state.sources[state.product]) q.set('s', state.sources[state.product]);
    if (state.palette !== 'auto') q.set('c', state.palette);
    if (state.view === 'explore' && exploreView.k > 1) q.set('z', [exploreView.k, exploreView.x, exploreView.y].map((v) => Math.round(v * 100) / 100).join(','));
  }
  return `#/${state.view}?${q}`;
}
function fromHash() {
  const m = location.hash.match(/^#\/(today|explore|compare|history)(?:\?(.*))?$/);
  if (!m) return;
  state.view = m[1];
  const q = new URLSearchParams(m[2] ?? '');
  if (PRODUCTS[q.get('p')]) state.product = q.get('p');
  if (REGIONS[q.get('r')] || q.get('r') === 'both') state.region = q.get('r');
  if (q.get('d')) state.day = dayFromIso(q.get('d'));
  if (q.get('s') && P().sources.includes(q.get('s'))) state.sources[state.product] = q.get('s');
  if (PALETTES[q.get('c')]) state.palette = q.get('c');
  // A link reopens its own zoom, or the whole map when it has none.
  const [k, x, y] = q.get('z') ? q.get('z').split(',').map(Number) : [1, 0, 0];
  Object.assign(exploreView, { k: k || 1, x: x || 0, y: y || 0 });
  if (q.get('m')) state.cmp.mode = q.get('m');
  ['a', 'b'].forEach((k) => {
    const v = q.get(k);
    if (!v) return;
    const [d, r, s] = v.split('.');
    state.cmp[k] = { day: dayFromIso(d), region: REGIONS[r] ? r : 'arctic', source: P().sources.includes(s) ? s : null };
  });
}
let pushNext = false;
function syncHash() {
  const h = toHash();
  if (h === location.hash) return;
  if (pushNext) history.pushState(null, '', h); else history.replaceState(null, '', h);
  pushNext = false;
}

// ---------- Small things ----------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
let toastTimer = 0;
function toast(msg) {
  const t = $('[data-toast]');
  t.innerHTML = `${ICON.check.replace('<svg', '<svg width="16" height="16"')} ${esc(msg)}`;
  t.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('is-on'), 2400);
}
// Thumbnails are computed one at a time when the browser is idle, so views appear instantly.
const thumbQueue = [];
let thumbRunning = false;
function queueThumb(canvas, o) {
  thumbQueue.push([canvas, o]);
  if (thumbRunning) return;
  thumbRunning = true;
  const step = () => {
    const job = thumbQueue.shift();
    if (!job) { thumbRunning = false; return; }
    if (job[0].isConnected) thumb(job[0], job[1]);
    (window.requestIdleCallback ?? ((f) => setTimeout(f, 16)))(step);
  };
  setTimeout(step, 30);
}
const series = (o) => DAYS.map((_, d) => metric({ ...o, day: d }));
const statusOf = (source, day = LAST) => {
  if (gapNote(source, day)) return { kind: 'gap', text: `No data · ${fmtDay(day)} · ${fmtDoy(day)}` };
  if (DELAYS[source] && day === LAST) return { kind: 'warn', text: 'Delayed · about 6 h' };
  return { kind: 'ok', text: day === LAST ? `Latest · ${fmtDay(day)}, 06:00 UTC · ${fmtDoy(day)}` : `${fmtDate(day)} · ${fmtDoy(day)}, 0–24 UTC` };
};
const dotFor = (kind) => `<span class="dot ${kind === 'warn' ? 'dot--warn' : kind === 'gap' ? 'dot--gap' : ''}"></span>`;

// ---------- Rail ----------
const VIEWS = [['today', 'Today', '1'], ['explore', 'Explore', '2'], ['compare', 'Compare', '3'], ['history', 'History', '4']];
function renderRail() {
  $('[data-views]').innerHTML = VIEWS.map(([id, label, key]) => `
    <button class="view-link" data-go="${id}" ${state.view === id ? 'aria-current="page"' : ''}>${ICON[id]}${label}<kbd>${key}</kbd></button>`).join('');
  const term = $('[data-search]').value.trim().toLowerCase();
  $('[data-catalog]').innerHTML = GROUPS.map((g) => {
    const items = productsIn(g.id).filter((id) => {
      if (!term) return true;
      const p = PRODUCTS[id];
      return `${p.name} ${g.label} ${p.sources.map(sourceLabel).join(' ')}`.toLowerCase().includes(term);
    });
    if (!items.length) return '';
    return `<p class="catalog__group mono">${g.label}</p>` + items.map((id) => {
      const p = PRODUCTS[id];
      const src = sourceOf(id);
      const st = statusOf(src);
      const more = p.sources.length > 1 ? ` +${p.sources.length - 1}` : '';
      return `<button class="product" data-product="${id}" ${state.product === id && state.view !== 'today' ? 'aria-current="true"' : ''}>
        <canvas data-thumb="${id}" aria-hidden="true"></canvas>
        <span><span class="product__name">${p.name}</span><span class="product__src">${sourceLabel(src)}${more}</span></span>
        <span title="${esc(st.text)}">${dotFor(st.kind)}</span>
      </button>`;
    }).join('');
  }).join('') || '<p class="mono" style="padding:10px">Nothing matches</p>';
  $$('[data-thumb]').forEach((c) => {
    const id = c.dataset.thumb;
    queueThumb(c, { product: id, region: oneRegion(), day: latestDay(sourceOf(id)), source: sourceOf(id), palette: 'auto' });
  });
}

// ---------- Shared pieces of the stage ----------
const regionSeg = (current, { both = false, attr = 'data-region' } = {}) => `<div class="seg" role="group" aria-label="Region">${Object.entries(REGIONS).map(([id, r]) => `<button ${attr}="${id}" aria-pressed="${current === id}">${r.label}</button>`).join('')}${both ? `<button ${attr}="both" aria-pressed="${current === 'both'}" title="Arctic and Antarctic side by side">Both poles</button>` : ''}</div>`;
const sourceSelect = (product, current, attr = 'data-source') => {
  const p = PRODUCTS[product];
  if (p.sources.length < 2) return `<span class="chip">${dotFor(statusOf(current).kind)} ${sourceLabel(current)}</span>`;
  return `<label class="select"><span class="visually-hidden">Source</span><select ${attr}>${p.sources.map((s) => `<option value="${s}" ${s === current ? 'selected' : ''}>${sourceLabel(s)}${DELAYS[s] ? ' · delayed' : ''}</option>`).join('')}</select></label>`;
};
const paletteSelect = () => {
  const off = P().kind !== 'continuous';
  return `<label class="select" title="${off ? 'This product uses fixed classes' : 'Colour scheme'}"><span class="visually-hidden">Colour scheme</span><select data-palette ${off ? 'disabled' : ''}>${Object.entries(PALETTES).map(([id, p]) => `<option value="${id}" ${state.palette === id ? 'selected' : ''}>${p.label}${p.safe ? ' · colour-blind safe' : ''}</option>`).join('')}</select></label>`;
};

function legendHTML(product, palette, { diff = false } = {}) {
  const p = PRODUCTS[product];
  if (diff) {
    const r = DIFF_RANGE[product];
    const stops = Array.from({ length: 11 }, (_, i) => diffColor(i / 10)).join(',');
    return `<div class="legend"><div class="legend__head"><span class="mono">Change, B − A</span><span class="mono">${p.unit}</span></div>
      <div class="legend__bar" style="background:linear-gradient(90deg,${stops})"></div>
      <div class="legend__ticks"><span>−${r}</span><span>Loss</span><span>0</span><span>Gain</span><span>+${r}</span></div></div>`;
  }
  if (p.kind !== 'continuous') {
    return `<div class="legend"><div class="legend__head"><span class="mono">${product === 'winds' ? 'Height of the tracked feature' : product === 'ice-motion' ? 'Drift speed' : p.name}</span></div>
      <div class="legend__classes">${p.classes.map((c) => `<span class="legend__class"><i style="background:${c.color}"></i>${c.label}</span>`).join('')}</div></div>`;
  }
  const stops = Array.from({ length: 11 }, (_, i) => cssColor(product, palette, i / 10)).join(',');
  const mid = (p.min + p.max) / 2;
  return `<div class="legend"><div class="legend__head"><span class="mono">${p.name}</span><span class="mono">${p.unit}</span></div>
    <div class="legend__bar" style="background:linear-gradient(90deg,${stops})"></div>
    <div class="legend__ticks"><span>${product === 'sic' ? '15' : p.min}</span><span>${mid}</span><span>${p.max}</span></div></div>`;
}

function probeHTML(pr) {
  const p = PRODUCTS[pr.o.product];
  let v;
  if (pr.gap) v = 'No data';
  else if (pr.diff) v = Number.isNaN(pr.value) ? (pr.land && p.surface === 'ocean' ? 'Land' : 'No change data') : `${signed(pr.value, p.metric.digits > 1 ? 1 : 1)}<small>${p.unit}</small>`;
  else if (p.kind === 'vectors') v = pr.vector ? `${pr.vector.speed.toFixed(1)}<small>${p.unit}</small>` : (pr.o.product === 'ice-motion' ? 'No ice here' : 'No retrieval here');
  else if (Number.isNaN(pr.value)) v = p.surface === 'ocean' && pr.land ? 'Land' : p.surface === 'land' && !pr.land ? 'Ocean' : product0(pr.o.product);
  else if (p.kind === 'categories') v = p.classes[pr.value - 1].label;
  else if (pr.o.product === 'sic' && pr.value < 15) v = `Open water<small>${pr.value.toFixed(0)}%</small>`;
  else v = `${pr.value.toFixed(pr.o.product === 'ice-thickness' ? 2 : pr.o.product === 'ice-temp' ? 1 : 0)}<small>${p.unit}</small>`;
  const level = p.kind === 'vectors' && pr.vector ? ` · ${p.classes[pr.vector.level].label.split(' · ')[0]}` : '';
  return `<div class="probe__v">${v}</div><div class="probe__ll">${lonLat(pr.lon, pr.lat)}${level}</div>`;
}
const product0 = (id) => (id === 'snow-depth' ? 'No snow' : 'Open water');

const SECOND = '#8a5cd6'; // the Antarctic, when both poles share a chart
function sparkline(canvas, values, { current = null, med = null, gaps = [], color = '#2b6de8', fill = true, axis = false, extra = null } = {}) {
  const r = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const W = r.width, H = r.height, padY = axis ? 22 : 6, padB = axis ? 22 : 4;
  const vals = values.filter((v) => v != null);
  if (!vals.length) return;
  let all = med ? vals.concat(med.filter((v) => v != null)) : vals;
  if (extra) all = all.concat(extra.filter((v) => v != null));
  let lo = Math.min(...all), hi = Math.max(...all);
  if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.18; lo -= pad; hi += pad;
  const x = (i) => (values.length === 1 ? W / 2 : (i / (values.length - 1)) * (W - 12) + 6);
  const y = (v) => padY + (1 - (v - lo) / (hi - lo)) * (H - padY - padB);
  gaps.forEach((i) => {
    ctx.fillStyle = 'rgba(138,146,155,0.14)';
    ctx.fillRect(x(i) - 4, padY - 4, 8, H - padY - padB + 8);
  });
  if (med) {
    ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(89,98,109,0.55)'; ctx.lineWidth = 1;
    ctx.beginPath(); med.forEach((v, i) => (i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)))); ctx.stroke(); ctx.setLineDash([]);
  }
  const pts = values.map((v, i) => (v == null ? null : [x(i), y(v)]));
  if (fill) {
    const g = ctx.createLinearGradient(0, padY, 0, H);
    g.addColorStop(0, 'rgba(43,109,232,0.16)'); g.addColorStop(1, 'rgba(43,109,232,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    let started = false;
    pts.forEach((p) => { if (!p) return; if (!started) { ctx.moveTo(p[0], H - padB); started = true; } ctx.lineTo(p[0], p[1]); });
    const lastP = [...pts].reverse().find(Boolean);
    if (lastP) ctx.lineTo(lastP[0], H - padB);
    ctx.fill();
  }
  ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
  ctx.beginPath();
  let pen = false;
  pts.forEach((p) => { if (!p) { pen = false; return; } if (pen) ctx.lineTo(p[0], p[1]); else { ctx.moveTo(p[0], p[1]); pen = true; } });
  ctx.stroke();
  if (extra) {
    ctx.strokeStyle = SECOND; ctx.lineWidth = 1.6;
    ctx.beginPath();
    let pen2 = false;
    extra.forEach((v, i) => { if (v == null) { pen2 = false; return; } if (pen2) ctx.lineTo(x(i), y(v)); else { ctx.moveTo(x(i), y(v)); pen2 = true; } });
    ctx.stroke();
    if (current != null && extra[current] != null) {
      ctx.fillStyle = '#fff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x(current), y(extra[current]), 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }
  if (current != null && pts[current]) {
    ctx.fillStyle = '#fff'; ctx.strokeStyle = color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(pts[current][0], pts[current][1], 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  if (axis) {
    ctx.fillStyle = '#8a929b'; ctx.font = '500 10.5px "Geist Mono", monospace'; ctx.textBaseline = 'alphabetic';
    values.forEach((_, i) => {
      if (i % 5 !== 4 && i !== 0) return;
      const label = i === LAST ? 'TODAY' : fmtDay(i).toUpperCase();
      const w = ctx.measureText(label).width;
      ctx.fillText(label, Math.min(W - w, Math.max(0, x(i) - w / 2)), H - 4);
    });
  }
}

// ---------- Views ----------
let current = null; // the mounted view: { update(), destroy() }

function render() {
  current?.destroy?.();
  stopPlay();
  closeOverlays();
  const stage = $('[data-stage]');
  stage.scrollTop = 0;
  current = { today: mountToday, explore: mountExplore, compare: mountCompare, history: mountHistory }[state.view](stage);
  renderRail();
  syncHash();
}
function refresh() {
  current?.update?.();
  syncHash();
}
function go(view, over = {}) {
  Object.assign(state, over);
  if (view !== state.view) pushNext = true;
  state.view = view;
  render();
}

// ----- Today -----
function mountToday(stage) {
  const r = oneRegion();
  const d = new Date(DAYS[LAST]);
  const sicSrc = sourceOf('sic');
  const ice = metric({ product: 'sic', region: r, day: LAST, source: sicSrc });
  const iceY = metric({ product: 'sic', region: r, day: LAST - 1, source: sicSrc });
  const med = median('sic', r, LAST);
  const delayed = Object.keys(DELAYS).map(sourceLabel);
  const lead = `${regionLabel(r)} sea ice ${ice >= iceY ? 'grew' : 'shrank'} by ${fmt(Math.abs(ice - iceY) * 1000, 0)} thousand km² since yesterday and sits ${fmt(Math.abs(ice - med), 2)} M km² ${ice < med ? 'below' : 'above'} the 1991–2020 median.${delayed.length ? ` ${delayed.join(', ')} winds are running late.` : ''}`;

  const card = (id) => {
    const p = PRODUCTS[id];
    const src = sourceOf(id);
    const day = latestDay(src);
    const v = metric({ product: id, region: r, day, source: src });
    const prev = metric({ product: id, region: r, day: day - 1, source: src });
    const st = statusOf(src);
    const delta = v != null && prev != null ? v - prev : null;
    return `<button class="card pcard" data-open="${id}">
      <canvas data-tthumb="${id}" aria-hidden="true"></canvas>
      <span>
        <span class="pcard__name">${p.name}</span>
        <span class="pcard__src">${sourceLabel(src)}</span>
        <span class="pcard__num num">${fmt(v, p.metric.digits)}<small>${p.metric.unit}</small></span>
        <span class="pcard__delta">${p.metric.label} · <b class="num">${signed(delta, p.metric.digits)}</b> since ${fmtDay(day - 1)}</span>
      </span>
      <span class="pcard__foot"><span class="chip" style="box-shadow:none;padding:0;height:auto">${dotFor(st.kind)} <span class="mono">${st.kind === 'warn' ? `Delayed · showing ${fmtDay(day)}` : `${fmtDoy(day)} · 06:00 UTC`}</span></span><span class="mono" style="color:var(--ink-2)">Open →</span></span>
    </button>`;
  };
  // The three doors of the original platform: Snow, Sea ice, Polar winds, each with what it holds.
  const groups = GROUPS.map((g) => `<section class="tgroup" aria-labelledby="tg-${g.id}">
      <div class="tgroup__head">
        <h2 id="tg-${g.id}" class="tgroup__title">${g.label}</h2>
        <p class="tgroup__blurb">${g.blurb}</p>
      </div>
      <div class="cards">${productsIn(g.id).map(card).join('')}</div>
    </section>`).join('');

  const pipeline = Object.keys(SOURCES).map((s) => {
    const st = DELAYS[s] ? 'warn' : GAPS[s] ? 'gap' : 'ok';
    const note = DELAYS[s] ? `Running about 6 h late since ${DELAYS[s].since.replace('Today ', '')}` : GAPS[s] ? `Missing ${Object.keys(GAPS[s]).map((x) => fmtDay(+x)).join(', ')}` : `On time · latency ${SOURCES[s].latency}`;
    return `<li>${dotFor(st)}<span class="grow">${sourceLabel(s)}<small>${note}</small></span></li>`;
  }).join('');

  stage.innerHTML = `
    <header class="head">
      <div>
        <p class="head__kicker mono">${WEEKDAYS[d.getUTCDay()]}, ${fmtDate(LAST)} · ${fmtDoy(LAST)}</p>
        <h1 class="head__title">Today at the poles</h1>
        <p class="head__lead">${lead}</p>
      </div>
      <div class="head__tools">${regionSeg(r)}</div>
    </header>
    <div class="today">
      <div class="tgroups">${groups}</div>
      <div class="side">
        <section class="card panel">
          <div class="panel__head"><span class="mono">Saved views</span><span class="mono">${savedViews().length}</span></div>
          <ul class="list">${savedViews().map((v, i) => `<li><button class="saved" data-saved="${i}"><span class="saved__name">${esc(v.name)}</span><small>${esc(v.note)}</small></button></li>`).join('')}</ul>
        </section>
        <section class="card panel">
          <div class="panel__head"><span class="mono">Data pipeline</span><span class="tag ${delayed.length ? 'tag--warn' : ''}">${delayed.length ? `${delayed.length} delayed` : 'All on time'}</span></div>
          <ul class="list">${pipeline}</ul>
        </section>
      </div>
    </div>`;
  $$('[data-tthumb]', stage).forEach((c) => {
    const id = c.dataset.tthumb;
    const src = sourceOf(id);
    queueThumb(c, { product: id, region: r, day: latestDay(src), source: src, palette: 'auto' });
  });
  return {};
}

// ----- Explore -----
// One product, on one or both poles, on one day. From the original platform it keeps the
// parameter switch (SIC, THK, AGE, IST, MOT as tabs under the title), the satellite choice on show
// beside the map rather than in a menu, both poles side by side, days of the year, and the image
// toolbar (zoom, download, share, full screen); from the redesign, the live timeline, read-outs,
// provenance and missing-data states.
function mountExplore(stage) {
  const p = P();
  const src = sourceOf();
  const group = GROUPS.find((g) => g.id === p.group).label;
  const both = state.region === 'both';
  const regions = both ? ['arctic', 'antarctic'] : [state.region];
  const tabs = siblings();
  const pane = (r) => `<div class="mappane" data-pane="${r}">
      <canvas role="img" aria-label="${p.name}, ${regionLabel(r)}"></canvas>
      ${both ? `<span class="chip chip--glass mappane__label"><span class="dot" style="background:${r === 'arctic' ? 'var(--accent)' : SECOND};box-shadow:none"></span>${regionLabel(r)}</span>` : ''}
    </div>`;
  const srcRow = (s) => {
    const st = DELAYS[s] ? 'warn' : gapNote(s, state.day) ? 'gap' : 'ok';
    const note = DELAYS[s] ? 'Running about 6 h late' : gapNote(s, state.day) ? `No data on ${fmtDay(state.day)}` : SOURCES[s].note ?? `${SOURCES[s].algorithm} · latency ${SOURCES[s].latency}`;
    return `<button class="srcpick" role="radio" aria-checked="${s === src}" data-usesource="${s}">
      ${dotFor(st)}<span><b>${sourceLabel(s)}</b><small>${note}</small></span><span class="srcpick__tick" aria-hidden="true">${ICON.check}</span>
    </button>`;
  };

  stage.innerHTML = `
    <header class="head">
      <div>
        <p class="head__kicker mono">${group} · ${p.cadence}</p>
        <h1 class="head__title">${p.name}</h1>
        ${tabs.length > 1 ? `<div class="params" role="tablist" aria-label="Parameter">${tabs.map((id) => {
          const t = PRODUCTS[id];
          return `<button role="tab" class="param" data-param="${id}" aria-selected="${id === state.product}">${t.code ? `<span class="param__code">${t.code}</span>` : ''}${t.tab ?? t.name}</button>`;
        }).join('')}</div>` : ''}
      </div>
      <div class="head__tools">
        ${regionSeg(state.region, { both: true })}
        ${paletteSelect()}
        <button class="pill pill--icon" data-save title="Save this view">${ICON.bookmark}<span class="visually-hidden">Save view</span></button>
        <button class="pill" data-go="compare">${ICON.compare}Compare</button>
        <button class="pill pill--dark" data-share>${ICON.share}Share</button>
      </div>
    </header>
    <div class="explore">
      <div class="card mapcard ${both ? 'mapcard--both' : ''}" data-mapcard>
        <div class="mappanes">${regions.map(pane).join('')}</div>
        <div class="mapcard__tl" data-status></div>
        <div class="mapcard__tr">
          <button data-zoom="in" title="Zoom in">${ICON.plus}</button>
          <button data-zoom="out" title="Zoom out">${ICON.minus}</button>
          <button data-zoom="fit" title="Fit the map (double-click)">${ICON.fit}</button>
          <span class="mapcard__sep" aria-hidden="true"></span>
          <button data-download title="Download this map as a figure">${ICON.download}</button>
          <button data-share title="Share">${ICON.share}</button>
          <button data-fullscreen title="Full screen">${ICON.expand}</button>
          <button data-details title="Data details">${ICON.info}</button>
        </div>
        <div class="mapcard__bl" data-legend>${legendHTML(state.product, state.palette)}</div>
        <div class="probe" data-probe hidden></div>
        <div class="empty" data-empty hidden></div>
      </div>
      <aside class="inspector">
        <section class="card panel" data-stat></section>
        <section class="card panel">
          <div class="panel__head"><span class="mono">${p.sources.length > 1 ? 'Satellite and instrument' : 'Source'}</span><span class="mono">${p.sources.length}</span></div>
          <div class="srcpicks" role="radiogroup" aria-label="Satellite and instrument">${p.sources.map(srcRow).join('')}</div>
          <dl class="facts" style="margin-top:12px">
            <div><dt>Algorithm</dt><dd>${SOURCES[src].algorithm}</dd></div>
            <div><dt>Resolution</dt><dd>${RESOLUTION[SOURCES[src].instrument]}</dd></div>
            <div><dt>Latency</dt><dd>${SOURCES[src].latency}</dd></div>
          </dl>
          <button class="link" data-details>Data details and known issues ${ICON.arrow.replace('<svg', '<svg width="14" height="14"')}</button>
        </section>
        <div class="keys"><span><kbd>Space</kbd> Play</span><span><kbd>←</kbd><kbd>→</kbd> Day</span><span><kbd>R</kbd> Region</span><span><kbd>S</kbd> Share</span></div>
      </aside>
      <div class="card timeline">
        <div class="play">
          <button class="pill pill--icon" data-step="-1" title="Previous day">${ICON.prev}</button>
          <button class="play__main" data-play title="Play (Space)">${ICON.play}</button>
          <button class="pill pill--icon" data-step="1" title="Next day">${ICON.next}</button>
        </div>
        <div class="track" data-track aria-label="Timeline" role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="${LAST}">
          <canvas data-trackcanvas></canvas>
          <div class="track__handle" data-handle><span class="track__label" data-handlelabel></span></div>
        </div>
        <div class="timeline__opts">
          <div class="seg" role="group" aria-label="Playback"><button data-mode="loop" aria-pressed="${state.mode === 'loop'}">Loop</button><button data-mode="rock" aria-pressed="${state.mode === 'rock'}">Rock</button></div>
          <label class="select"><span class="visually-hidden">Speed</span><select data-speed>${[0.5, 1, 2, 4].map((s) => `<option value="${s}" ${state.speed === s ? 'selected' : ''}>${s}×</option>`).join('')}</select></label>
        </div>
      </div>
    </div>`;

  const card = $('[data-mapcard]', stage);
  const probe = $('[data-probe]', stage);
  const maps = regions.map((r) => {
    const paneEl = $(`[data-pane="${r}"]`, stage);
    const m = new MapView($('canvas', paneEl), {
      view: exploreView,
      onProbe: (pr, x, y) => {
        if (!pr) { probe.hidden = true; return; }
        probe.hidden = false;
        probe.innerHTML = probeHTML(pr);
        const off = paneEl.offsetLeft;
        probe.style.left = `${Math.min(off + x, card.clientWidth - 190)}px`;
        probe.style.top = `${Math.min(y, card.clientHeight - 80)}px`;
      },
    });
    m.region = r;
    m.onView = () => { card.classList.toggle('is-zoomed', exploreView.k > 1); syncHash(); };
    return m;
  });
  card.classList.toggle('is-zoomed', exploreView.k > 1);

  // The headline numbers for each pole shown, and the timeline drawn with them.
  const seriesFor = (r) => series(here({ day: 0, region: r }));
  const vals = seriesFor(regions[0]);
  const vals2 = both ? seriesFor('antarctic') : null;
  const med = state.product === 'sic' && !both ? DAYS.map((_, d) => median('sic', regions[0], d)) : null;
  const gaps = DAYS.map((_, d) => d).filter((d) => noData(here({ day: d })));

  const drawTrack = () => {
    const tc = $('[data-trackcanvas]', stage);
    const r = tc.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    tc.width = Math.round(r.width * dpr); tc.height = Math.round(r.height * dpr);
    const ctx = tc.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = r.width, H = r.height - 18;
    const x = (i) => 6 + (i / LAST) * (W - 12);
    gaps.forEach((i) => {
      ctx.save();
      ctx.beginPath(); ctx.rect(x(i) - 5, 2, 10, H - 2); ctx.clip();
      ctx.strokeStyle = 'rgba(138,146,155,0.45)'; ctx.lineWidth = 1;
      for (let k = -H; k < 20; k += 4) { ctx.beginPath(); ctx.moveTo(x(i) - 5 + k, H); ctx.lineTo(x(i) - 5 + k + H, 0); ctx.stroke(); }
      ctx.restore();
    });
    // Each pole's number over the month, as a soft wave scaled to itself: the shape is the change.
    const wave = (series_, rgb) => {
      const nums = series_.filter((v) => v != null);
      if (!nums.length) return;
      const lo = Math.min(...nums), hi = Math.max(...nums);
      const y = (v) => 8 + (1 - (v - lo) / (hi - lo || 1)) * (H - 22);
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, `rgba(${rgb},0.16)`); g.addColorStop(1, `rgba(${rgb},0.02)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x(0), H);
      series_.forEach((v, i) => { if (v != null) ctx.lineTo(x(i), y(v)); });
      ctx.lineTo(x(LAST), H); ctx.fill();
      ctx.strokeStyle = `rgba(${rgb},0.85)`; ctx.lineWidth = 1.4; ctx.beginPath();
      let pen = false;
      series_.forEach((v, i) => { if (v == null) { pen = false; return; } if (pen) ctx.lineTo(x(i), y(v)); else { ctx.moveTo(x(i), y(v)); pen = true; } });
      ctx.stroke();
    };
    wave(vals, '43,109,232');
    if (vals2) wave(vals2, '138,92,214');
    ctx.fillStyle = '#c3c8ce';
    for (let i = 0; i <= LAST; i += 1) ctx.fillRect(x(i) - 0.5, H - (i % 5 === 4 || i === 0 ? 7 : 4), 1, i % 5 === 4 || i === 0 ? 7 : 4);
    ctx.fillStyle = '#8a929b'; ctx.font = '500 10.5px "Geist Mono", monospace'; ctx.textBaseline = 'top';
    for (let i = 0; i <= LAST; i += 1) {
      if (i % 5 !== 4 && i !== 0) continue;
      const label = i === LAST ? 'TODAY' : fmtDay(i).toUpperCase();
      const w = ctx.measureText(label).width;
      ctx.fillText(label, Math.min(W - w, Math.max(0, x(i) - w / 2)), H + 5);
    }
  };

  const track = $('[data-track]', stage);
  const dayAt = (clientX) => {
    const r = track.getBoundingClientRect();
    return Math.max(0, Math.min(LAST, Math.round(((clientX - r.left - 6) / (r.width - 12)) * LAST)));
  };
  let scrubbing = false;
  track.addEventListener('pointerdown', (e) => { scrubbing = true; track.setPointerCapture(e.pointerId); stopPlay(); setDay(dayAt(e.clientX)); });
  track.addEventListener('pointermove', (e) => { if (scrubbing) setDay(dayAt(e.clientX)); });
  track.addEventListener('pointerup', () => { scrubbing = false; });

  const update = () => {
    maps.forEach((m) => m.set({ a: here({ region: m.region }) }));
    const o = here();
    $('[data-handle]', stage).style.left = `calc(6px + ${(state.day / LAST)} * (100% - 12px))`;
    $('[data-handlelabel]', stage).textContent = `${state.day === LAST ? 'TODAY · ' : ''}${fmtDay(state.day).toUpperCase()} · ${fmtDoy(state.day).toUpperCase()}`;
    track.setAttribute('aria-valuenow', state.day); track.setAttribute('aria-valuetext', `${fmtDate(state.day)}, ${fmtDoy(state.day)}`);
    $('[data-play]', stage).innerHTML = state.playing ? ICON.pause : ICON.play;
    const st = statusOf(sourceOf(), state.day);
    $('[data-status]', stage).innerHTML = `<span class="chip chip--glass">${dotFor(st.kind)}<span>${st.text}</span></span>${exploreView.k > 1 ? `<span class="chip chip--glass"><span class="mono">Zoom ${exploreView.k.toFixed(1)}×</span></span>` : ''}`;
    // Missing data: say what happened, and where to go instead.
    const gap = noData(o);
    const empty = $('[data-empty]', stage);
    empty.hidden = !gap;
    if (gap) {
      const delayed = DELAYS[sourceOf()] && state.day === LAST;
      const alt = P().sources.find((s) => s !== sourceOf() && !DELAYS[s] && !gapNote(s, state.day));
      empty.innerHTML = `<span class="tag ${delayed ? 'tag--warn' : 'tag--plain'}">${delayed ? 'Delayed' : 'Data gap'}</span>
        <h3>${delayed ? `Today’s ${sourceLabel(sourceOf())} pass hasn’t landed yet` : `No data for ${fmtDate(state.day)}, ${fmtDoy(state.day)}`}</h3>
        <p>${esc(gap)}</p>
        <div class="empty__row">
          ${delayed ? `<button class="pill pill--white" data-step="-1">Show yesterday</button>` : `<button class="pill pill--white" data-step="-1">${ICON.prev}Previous day</button><button class="pill pill--white" data-step="1">Next day${ICON.next}</button>`}
          ${alt ? `<button class="pill pill--dark" data-usesource="${alt}">Use ${sourceLabel(alt)}</button>` : ''}
        </div>`;
    }
    // The satellite list: which ones have data on this day.
    $$('.srcpick', stage).forEach((b) => {
      const s = b.dataset.usesource;
      const kind = DELAYS[s] && state.day === LAST ? 'warn' : gapNote(s, state.day) ? 'gap' : 'ok';
      b.querySelector('.dot').className = `dot ${kind === 'warn' ? 'dot--warn' : kind === 'gap' ? 'dot--gap' : ''}`;
      b.querySelector('small').textContent = kind === 'warn' ? 'Running about 6 h late' : kind === 'gap' ? `No data on ${fmtDay(state.day)}` : SOURCES[s].note ?? `${SOURCES[s].algorithm} · latency ${SOURCES[s].latency}`;
    });
    // The headline numbers.
    const m = P().metric;
    const row = (label, v, ref) => {
      const dd = v != null && ref != null ? v - ref : null;
      return `<div class="delta"><span>${label}</span><b class="num ${dd > 0 ? 'up' : dd < 0 ? 'down' : ''}">${signed(dd, m.digits)} ${m.unit}</b></div>`;
    };
    if (both) {
      const pole = (r, series_, color) => `<div class="pole">
          <span class="pole__name"><span class="dot" style="background:${color};box-shadow:none"></span>${regionLabel(r)}</span>
          <span class="pole__value num">${fmt(series_[state.day], m.digits)}<small>${m.unit}</small></span>
          ${row('Since the day before', series_[state.day], series_[state.day - 1])}
        </div>`;
      $('[data-stat]', stage).innerHTML = `
        <div class="panel__head"><span class="mono">${m.label}</span><span class="mono">${fmtDoy(state.day)}</span></div>
        <div class="poles">${pole('arctic', vals, 'var(--accent)')}${pole('antarctic', vals2, SECOND)}</div>
        <canvas class="spark" data-spark aria-hidden="true"></canvas>`;
      sparkline($('[data-spark]', stage), vals, { current: state.day, gaps, extra: vals2, fill: false });
    } else {
      const v = vals[state.day];
      const medNow = state.product === 'sic' ? median('sic', regions[0], state.day) : null;
      $('[data-stat]', stage).innerHTML = `
        <div class="panel__head"><span class="mono">${m.label} · ${regionLabel(regions[0])}</span><span class="mono">${fmtDoy(state.day)}</span></div>
        <div class="stat__value num">${fmt(v, m.digits)}<small>${m.unit}</small></div>
        <div class="deltas">
          ${row('Since the day before', v, vals[state.day - 1])}
          ${row('Since a week before', v, vals[state.day - 7])}
          ${medNow != null ? row('Against the 1991–2020 median', v, medNow) : ''}
        </div>
        <canvas class="spark" data-spark aria-hidden="true"></canvas>`;
      sparkline($('[data-spark]', stage), vals, { current: state.day, med, gaps });
    }
  };

  const ro = new ResizeObserver(drawTrack);
  ro.observe(track);
  update();
  return {
    update,
    map: maps[0],
    maps,
    card,
    destroy() { maps.forEach((m) => m.destroy()); ro.disconnect(); },
  };
}

// ----- Compare -----
function mountCompare(stage) {
  const p = P();
  const c = state.cmp;
  const single = c.mode !== 'side';
  if (single) c.b.region = c.a.region;              // swipe and difference need one projection
  const canDiff = p.kind === 'continuous';
  if (c.mode === 'diff' && !canDiff) c.mode = 'side';
  const slotSrc = (s) => s.source ?? sourceOf();
  const slot = (k) => {
    const s = c[k];
    return `<div class="card slot">
      <span class="slot__tag ${k === 'b' ? 'slot__tag--b' : ''}">${k.toUpperCase()}</span>
      <label class="select"><span class="visually-hidden">Day for ${k.toUpperCase()}</span><select data-cday="${k}">${DAYS.map((_, d) => `<option value="${d}" ${s.day === d ? 'selected' : ''}>${d === LAST ? `Today · ${fmtDay(d)}` : fmtDate(d)} · ${fmtDoy(d)}${noData({ product: state.product, region: s.region, day: d, source: slotSrc(s) }) ? ' · no data' : ''}</option>`).reverse().join('')}</select></label>
      <div class="seg" role="group" aria-label="Region for ${k.toUpperCase()}">${Object.entries(REGIONS).map(([id, r]) => `<button data-cregion="${k}:${id}" aria-pressed="${s.region === id}" ${single && k === 'b' ? 'disabled title="Swipe and difference compare one region"' : ''}>${r.label}</button>`).join('')}</div>
      ${p.sources.length > 1 ? `<label class="select"><span class="visually-hidden">Source for ${k.toUpperCase()}</span><select data-csource="${k}">${p.sources.map((src) => `<option value="${src}" ${slotSrc(s) === src ? 'selected' : ''}>${sourceLabel(src)}</option>`).join('')}</select></label>` : `<span class="chip">${sourceLabel(slotSrc(s))}</span>`}
    </div>`;
  };
  const presets = [
    ['week', 'Today and a week ago'],
    ['month', 'Today and 30 days ago'],
    ['poles', 'Arctic and Antarctic'],
    ...(p.sources.length > 1 ? [['sats', `${SOURCES[p.sources[0]].instrument} and ${SOURCES[p.sources[1]].instrument}`]] : []),
  ];
  const mapCard = (k, label) => `<div class="card mapcard" data-cmap="${k}">
      <canvas role="img" aria-label="${label}"></canvas>
      <div class="mapcard__tl" data-clabel="${k}"></div>
      <div class="mapcard__bl">${legendHTML(state.product, state.palette, { diff: c.mode === 'diff' })}</div>
      ${k === 'a' ? `<div class="mapcard__tr"><button data-czoom="in" title="Zoom in">${ICON.plus}</button><button data-czoom="out" title="Zoom out">${ICON.minus}</button><button data-czoom="fit" title="Fit">${ICON.fit}</button></div>` : ''}
      <div class="probe" hidden></div>
      ${c.mode === 'swipe' ? `<div class="swipe" data-swipe title="Drag to compare">${ICON.swipe}</div>` : ''}
    </div>`;

  stage.innerHTML = `
    <header class="head">
      <div>
        <p class="head__kicker mono">${p.name} · ${GROUPS.find((g) => g.id === p.group).label}</p>
        <h1 class="head__title">Compare</h1>
        <p class="head__lead">Two days, two regions or two satellites, side by side, swiped across, or subtracted to show only what changed.</p>
      </div>
      <div class="head__tools">
        <label class="select"><span class="visually-hidden">Product</span><select data-cproduct>${Object.entries(PRODUCTS).map(([id, x]) => `<option value="${id}" ${id === state.product ? 'selected' : ''}>${x.name}</option>`).join('')}</select></label>
        <div class="seg" role="group" aria-label="Comparison"><button data-cmode="side" aria-pressed="${c.mode === 'side'}">Side by side</button><button data-cmode="swipe" aria-pressed="${c.mode === 'swipe'}">Swipe</button><button data-cmode="diff" aria-pressed="${c.mode === 'diff'}" ${canDiff ? '' : 'disabled title="Difference needs a product with values, not classes or vectors"'}>Difference</button></div>
        <button class="pill pill--dark" data-share>${ICON.share}Share</button>
      </div>
    </header>
    <div class="compare">
      <div>
        <div class="slots">${slot('a')}${slot('b')}</div>
        <div class="presets" style="margin-top:12px"><span class="mono">Quick picks</span>${presets.map(([id, l]) => `<button class="pill" data-preset="${id}">${l}</button>`).join('')}</div>
      </div>
      <div class="maps ${single ? 'maps--one' : ''}">${single ? mapCard('a', 'Comparison') : mapCard('a', 'A') + mapCard('b', 'B')}</div>
      <div class="card cstats" data-cstats></div>
    </div>`;

  const oA = () => ({ product: state.product, region: c.a.region, day: c.a.day, source: slotSrc(c.a), palette: state.palette });
  const oB = () => ({ product: state.product, region: c.b.region, day: c.b.day, source: slotSrc(c.b), palette: state.palette });
  const maps = [];
  let split = 0.5;
  $$('[data-cmap]', stage).forEach((card) => {
    const probe = $('.probe', card);
    const m = new MapView($('canvas', card), {
      view: compareView,
      onProbe: (pr, x, y) => {
        if (!pr) { probe.hidden = true; return; }
        probe.hidden = false;
        probe.innerHTML = probeHTML(pr);
        probe.style.left = `${Math.min(x, card.clientWidth - 190)}px`;
        probe.style.top = `${Math.min(y, card.clientHeight - 80)}px`;
      },
    });
    m.slot = card.dataset.cmap;
    maps.push(m);
  });
  const swipe = $('[data-swipe]', stage);
  if (swipe) {
    const card = swipe.parentElement;
    const place = () => { swipe.style.left = `${split * 100}%`; };
    swipe.addEventListener('pointerdown', (e) => {
      swipe.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const r = card.getBoundingClientRect();
        split = Math.max(0.02, Math.min(0.98, (ev.clientX - r.left) / r.width));
        place(); update();
      };
      swipe.addEventListener('pointermove', move);
      swipe.addEventListener('pointerup', () => swipe.removeEventListener('pointermove', move), { once: true });
    });
    place();
  }

  const label = (o) => `${fmtDay(o.day)}${o.day === LAST ? ' · today' : ''} · ${regionLabel(o.region)} · ${sourceLabel(o.source)}`;
  const update = () => {
    const a = oA(), b = oB();
    if (c.mode === 'side') {
      maps[0].set({ a }); maps[1].set({ a: b });
      $('[data-clabel="a"]', stage).innerHTML = `<span class="chip chip--glass"><span class="slot__tag" style="width:20px;height:20px;border-radius:6px;font-size:10px">A</span>${label(a)}</span>`;
      $('[data-clabel="b"]', stage).innerHTML = `<span class="chip chip--glass"><span class="slot__tag slot__tag--b" style="width:20px;height:20px;border-radius:6px;font-size:10px">B</span>${label(b)}</span>`;
    } else if (c.mode === 'swipe') {
      maps[0].set({ a, b, split });
      $('[data-clabel="a"]', stage).innerHTML = `<span class="chip chip--glass"><span class="slot__tag" style="width:20px;height:20px;border-radius:6px;font-size:10px">A</span>${label(a)}</span><span class="chip chip--glass"><span class="slot__tag slot__tag--b" style="width:20px;height:20px;border-radius:6px;font-size:10px">B</span>${label(b)}</span>`;
    } else {
      maps[0].set({ a, b, diff: true });
      $('[data-clabel="a"]', stage).innerHTML = `<span class="chip chip--glass"><span class="mono">B − A</span>${fmtDay(b.day)} minus ${fmtDay(a.day)} · ${regionLabel(a.region)}</span>`;
    }
    const m = P().metric;
    const va = metric(a), vb = metric(b);
    const dd = va != null && vb != null ? vb - va : null;
    const pct = dd != null && va ? (dd / va) * 100 : null;
    $('[data-cstats]', stage).innerHTML = `
      <div class="cstat"><span class="mono">A · ${m.label}</span><div class="cstat__v num">${fmt(va, m.digits)}<small>${m.unit}</small></div></div>
      <div class="cstat"><span class="mono">B · ${m.label}</span><div class="cstat__v num">${fmt(vb, m.digits)}<small>${m.unit}</small></div></div>
      <div class="cstat"><span class="mono">Change, B − A</span><div class="cstat__v num" style="color:${dd > 0 ? 'var(--accent)' : dd < 0 ? 'var(--bad)' : 'inherit'}">${signed(dd, m.digits)}<small>${m.unit}${pct != null ? ` · ${signed(pct, 1)}%` : ''}</small></div></div>`;
  };
  update();
  return { update, destroy() { maps.forEach((m) => m.destroy()); }, maps };
}

// ----- History -----
function mountHistory(stage) {
  const p = P();
  const src = sourceOf();
  const base = here({ day: 0 });
  const vals = series(base);
  const gaps = DAYS.map((_, d) => d).filter((d) => noData({ ...base, day: d }));
  const med = state.product === 'sic' ? DAYS.map((_, d) => median('sic', oneRegion(), d)) : null;
  const m = p.metric;
  const first = vals.find((v) => v != null), last = [...vals].reverse().find((v) => v != null);
  stage.innerHTML = `
    <header class="head">
      <div>
        <p class="head__kicker mono">${p.name} · ${sourceLabel(src)}</p>
        <h1 class="head__title">History</h1>
        <p class="head__lead">Thirty days of ${p.name.toLowerCase()} in the ${regionLabel(oneRegion())}: ${m.label.toLowerCase()} went from ${fmt(first, m.digits)} to ${fmt(last, m.digits)} ${m.unit}. Pick a day to open it.</p>
      </div>
      <div class="head__tools">${regionSeg(oneRegion())}${sourceSelect(state.product, src)}<button class="pill pill--dark" data-share>${ICON.share}Share</button></div>
    </header>
    <div class="history">
      <section class="card chart">
        <div class="panel__head"><span class="mono">${m.label} · ${m.unit}</span><span class="mono">${med ? '— — 1991–2020 median' : ''}</span></div>
        <canvas data-chart aria-label="${m.label} over 30 days" role="img"></canvas>
      </section>
      <section class="grid" aria-label="Days">${DAYS.map((_, d) => LAST - d).map((d) => {
        const gap = gaps.includes(d);
        return `<button class="card tile ${gap ? 'tile--gap' : ''}" data-day="${d}" ${d === state.day ? 'aria-current="true"' : ''}>
          <canvas data-hthumb="${d}" aria-hidden="true"></canvas>
          <span class="tile__row"><b>${d === LAST ? 'Today' : fmtDay(d)}</b><span class="mono num">${gap ? 'No data' : `${fmt(vals[d], m.digits)} ${m.unit}`}</span></span>
          <span class="tile__doy mono">${fmtDoy(d)}</span>
        </button>`;
      }).join('')}</section>
    </div>`;
  const draw = () => sparkline($('[data-chart]', stage), vals, { current: state.day, med, gaps, axis: true });
  const ro = new ResizeObserver(draw);
  ro.observe($('[data-chart]', stage));
  $$('[data-hthumb]', stage).forEach((cv) => queueThumb(cv, { ...base, day: +cv.dataset.hthumb }));
  return { destroy() { ro.disconnect(); } };
}

// ---------- Playback ----------
let timer = 0;
function setDay(d) {
  state.day = Math.max(0, Math.min(LAST, d));
  refresh();
}
function tick() {
  let d = state.day + state.dir;
  if (state.mode === 'loop') { if (d > LAST) d = 0; }
  else if (d > LAST || d < 0) { state.dir *= -1; d = state.day + state.dir; }
  setDay(d);
  // Work out the next frame while this one shows.
  const next = state.day + state.dir;
  if (next >= 0 && next <= LAST) (window.requestIdleCallback ?? setTimeout)(() => { if (state.playing) frame(here({ day: next })); });
}
function startPlay() {
  if (state.view !== 'explore') return;
  state.playing = true;
  clearInterval(timer);
  timer = setInterval(tick, 650 / state.speed);
  refresh();
}
function stopPlay() {
  if (!state.playing) return;
  state.playing = false;
  clearInterval(timer);
  current?.update?.();
}

// ---------- Saved views ----------
const SAVED = 'ssec-saved-views';
const SEED = [
  { name: 'Morning check · Arctic sea ice', note: 'Sea ice concentration · AMSR2 · today', hash: `#/explore?p=sic&r=arctic&d=${isoDay(LAST)}` },
  { name: 'Hudson Bay freeze-up', note: 'Ice concentration, zoomed to the bay', hash: `#/explore?p=sic&r=arctic&d=${isoDay(LAST)}&z=2.6,-48,-210` },
  { name: 'Weddell Sea, a week apart', note: 'Difference · Antarctic sea ice', hash: `#/compare?p=sic&m=diff&a=${isoDay(LAST - 7)}.antarctic.amsr2&b=${isoDay(LAST)}.antarctic.amsr2` },
];
function savedViews() {
  try { const v = JSON.parse(localStorage.getItem(SAVED)); if (Array.isArray(v) && v.length) return v; } catch { /* fine */ }
  return SEED;
}
function saveView() {
  const list = savedViews().slice();
  const p = P();
  list.unshift({ name: `${p.name} · ${regionLabel(state.region)}`, note: `${sourceLabel(sourceOf())} · ${fmtDate(state.day)}`, hash: toHash() });
  try { localStorage.setItem(SAVED, JSON.stringify(list.slice(0, 8))); } catch { /* fine */ }
  toast('Saved. It’s on Today, under Saved views.');
}
function openHash(h) {
  location.hash = h;
}

// ---------- Share sheet ----------
function citation() {
  const p = P();
  const s = SOURCES[sourceOf()];
  return `Space Science and Engineering Center (2026). ${p.name}, ${regionLabel(state.region)}, ${fmtDate(state.day)}. ${s.instrument} on ${s.platform}, ${s.algorithm}. University of Wisconsin–Madison. Accessed ${fmtDate(LAST)}. ${location.origin}${location.pathname}${toHash()}`;
}
function openShare(tab = 'link') {
  const sheet = $('[data-sheet]');
  const p = P();
  const o = state.view === 'compare' ? { product: state.product, region: state.cmp.b.region, day: state.cmp.b.day, source: state.cmp.b.source ?? sourceOf(), palette: state.palette } : here();
  const url = `${location.origin}${location.pathname}${toHash()}`;
  const tabs = [['link', 'Link'], ['image', 'Figure'], ['data', 'Data'], ['cite', 'Cite']];
  const body = {
    link: `<div class="field">${ICON.link.replace('<svg', '<svg width="16" height="16"')}<input readonly value="${esc(url)}" aria-label="Link to this view"><button class="pill pill--dark" data-copy="url">${ICON.copy}Copy link</button></div>
      <p class="mono" style="margin:0">The link reopens this exact view: product, region, day, source${exploreView.k > 1 ? ', zoom' : ''} and colour scheme.</p>`,
    image: `<div class="card preview"><img alt="Preview of the exported figure" data-figprev><div><b>${p.name}</b><p class="mono" style="margin:6px 0 12px">PNG · 1600 × 1800 · title, legend and source line</p><button class="pill pill--dark" data-download>${ICON.download}Download figure</button></div></div>`,
    data: `<div class="formats">${[
      ['GeoTIFF', 'For GIS tools. Polar stereographic, one band.', '6.4 MB'],
      ['NetCDF-4', 'For Python, MATLAB and R, with full metadata.', '9.1 MB'],
      ['CSV', `${p.metric.label}, all 30 days, for a quick chart.`, '2 KB'],
    ].map(([f, d, s]) => `<div class="card format"><span><b>${f}</b><small>${d}</small></span><button class="pill" data-format="${f}">${ICON.download}${s}</button></div>`).join('')}</div>`,
    cite: `<div class="card cite" data-citation>${esc(citation())}</div><div><button class="pill pill--dark" data-copy="cite">${ICON.copy}Copy citation</button></div>`,
  };
  sheet.innerHTML = `
    <div class="sheet__head"><h2 id="sheet-title">Share this view</h2><button class="pill pill--icon" data-close title="Close">${ICON.close}</button></div>
    <div class="seg" role="tablist">${tabs.map(([id, l]) => `<button role="tab" data-tab="${id}" aria-pressed="${id === tab}">${l}</button>`).join('')}</div>
    <div class="sheet__body">${body[tab]}</div>`;
  if (tab === 'image') {
    requestAnimationFrame(() => {
      const fig = makeFigure(o);
      const img = $('[data-figprev]', sheet);
      if (img) img.src = fig.toDataURL('image/png');
    });
  }
  sheet.classList.add('is-open');
  $('[data-scrim]').classList.add('is-open');
  sheet.dataset.tab = tab;
  $('[data-close]', sheet).focus();
}
function makeFigure(o) {
  const p = PRODUCTS[o.product];
  return figure(o, {
    title: `${p.name} · ${regionLabel(o.region)}`,
    subtitle: `${fmtDate(o.day)} · ${sourceLabel(o.source)} · ${SOURCES[o.source].algorithm}`,
    credit: `SSEC · UW–Madison · prototype, simulated data · ${isoDay(o.day)}`,
    legend: (ctx, x, y, w) => {
      ctx.font = '500 26px "Geist Mono", monospace'; ctx.fillStyle = '#59626d';
      if (p.kind === 'continuous') {
        for (let i = 0; i < w; i += 2) { ctx.fillStyle = cssColor(o.product, o.palette, i / w); ctx.fillRect(x + i, y, 2, 26); }
        ctx.fillStyle = '#59626d';
        ctx.fillText(`${o.product === 'sic' ? 15 : p.min}`, x, y + 66);
        const t = `${p.max} ${p.unit}`; ctx.fillText(t, x + w - ctx.measureText(t).width, y + 66);
      } else {
        let cx = x;
        p.classes.forEach((cl) => { ctx.fillStyle = cl.color; ctx.fillRect(cx, y, 26, 26); ctx.fillStyle = '#59626d'; ctx.fillText(cl.label, cx + 38, y + 22); cx += 60 + ctx.measureText(cl.label).width; });
      }
    },
  });
}
function openDetails() {
  const p = P();
  const drawer = $('[data-drawer]');
  const issues = [];
  p.sources.forEach((s) => {
    Object.entries(GAPS[s] ?? {}).forEach(([d, note]) => issues.push({ kind: 'gap', title: `${sourceLabel(s)} · ${fmtDate(+d)}`, note }));
    if (DELAYS[s]) issues.push({ kind: 'warn', title: `${sourceLabel(s)} · today`, note: DELAYS[s].note });
  });
  drawer.innerHTML = `
    <div class="sheet__head"><h2 id="drawer-title">${p.name}</h2><button class="pill pill--icon" data-close title="Close">${ICON.close}</button></div>
    <p>${p.about}</p>
    <section><h3 class="mono">Sources</h3><div class="card">${p.sources.map((s) => {
      const st = DELAYS[s] ? 'warn' : GAPS[s] ? 'gap' : 'ok';
      return `<div class="srcrow">${dotFor(st)}<span><b>${sourceLabel(s)}</b><small>${SOURCES[s].algorithm} · ${RESOLUTION[SOURCES[s].instrument]} · latency ${SOURCES[s].latency}</small></span>${s === sourceOf() ? '<span class="tag">In view</span>' : `<button class="pill" data-usesource="${s}">Use</button>`}</div>`;
    }).join('')}</div></section>
    <section><h3 class="mono">Coverage and cadence</h3><dl class="card facts" style="padding:14px 16px">
      <div><dt>Regions</dt><dd>Arctic, north of 45°N · Antarctic, south of 54°S</dd></div>
      <div><dt>Cadence</dt><dd>${p.cadence}</dd></div>
      <div><dt>Projection</dt><dd>Polar azimuthal equal-area</dd></div>
      <div><dt>Archive</dt><dd>Since 2012 (AMSR2), 2023 (NOAA-21)</dd></div>
    </dl></section>
    <section><h3 class="mono">Known issues · last 30 days</h3><div class="card">${issues.length ? issues.map((x) => `<div class="issue">${dotFor(x.kind)}<span><b>${x.title}</b><p style="margin-top:3px">${esc(x.note)}</p></span></div>`).join('') : '<div class="issue"><span class="dot"></span><span>No known issues.</span></div>'}</div></section>`;
  drawer.classList.add('is-open');
  $('[data-scrim]').classList.add('is-open');
  $('[data-close]', drawer).focus();
}
function closeOverlays() {
  $('[data-sheet]').classList.remove('is-open');
  $('[data-drawer]').classList.remove('is-open');
  $('[data-scrim]').classList.remove('is-open');
}

// ---------- Events ----------
document.addEventListener('click', async (e) => {
  const t = e.target.closest('button, [data-scrim]');
  if (!t) return;
  const d = t.dataset;
  if (t.matches('[data-scrim]') || d.close != null) return closeOverlays();
  if (d.go) return go(d.go);
  if (d.product) {
    const v = state.view === 'today' ? 'explore' : state.view;
    state.product = d.product; state.day = Math.min(state.day, latestDay(sourceOf()));
    if (v !== state.view) pushNext = true;
    state.view = v;
    return render();
  }
  if (d.open) { state.product = d.open; state.day = latestDay(sourceOf()); return go('explore'); }
  if (d.region) { state.region = d.region; if (state.view !== 'explore') return render(); exploreView.k = 1; exploreView.x = 0; exploreView.y = 0; return render(); }
  if (d.param) { state.product = d.param; state.day = Math.min(state.day, latestDay(sourceOf())); if (P().kind !== 'continuous') state.palette = 'auto'; return render(); }
  if (d.fullscreen != null) {
    const el = current?.card;
    if (!el) return undefined;
    if (document.fullscreenElement) return document.exitFullscreen();
    return el.requestFullscreen?.();
  }
  if (d.step) { stopPlay(); return setDay(state.day + Number(d.step)); }
  if (d.play != null) return state.playing ? stopPlay() : startPlay();
  if (d.mode) { state.mode = d.mode; state.dir = 1; $$('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === d.mode)); return undefined; }
  if (d.zoom) { const m = current?.map; if (!m) return undefined; if (d.zoom === 'fit') m.zoomTo(1); else m.zoomBy(d.zoom === 'in' ? 1.6 : 1 / 1.6); return refresh(); }
  if (d.czoom) { const m = current?.maps?.[0]; if (!m) return undefined; if (d.czoom === 'fit') m.zoomTo(1); else m.zoomBy(d.czoom === 'in' ? 1.6 : 1 / 1.6); return undefined; }
  if (d.details != null) return openDetails();
  if (d.share != null) { stopPlay(); return openShare(); }
  if (d.tab) return openShare(d.tab);
  if (d.save != null) return saveView();
  if (d.saved) { const v = savedViews()[+d.saved]; if (v) openHash(v.hash); return undefined; }
  if (d.usesource) { state.sources[state.product] = d.usesource; closeOverlays(); return render(); }
  if (d.cmode) { state.cmp.mode = d.cmode; return render(); }
  if (d.cregion) { const [k, r] = d.cregion.split(':'); state.cmp[k].region = r; if (state.cmp.mode !== 'side') state.cmp.b.region = state.cmp.a.region; return render(); }
  if (d.preset) {
    const c = state.cmp;
    const s0 = sourceOf();
    if (d.preset === 'week') Object.assign(c, { a: { day: LAST - 7, region: c.a.region, source: s0 }, b: { day: LAST, region: c.a.region, source: s0 } });
    if (d.preset === 'month') Object.assign(c, { a: { day: 0, region: c.a.region, source: s0 }, b: { day: LAST, region: c.a.region, source: s0 } });
    if (d.preset === 'poles') Object.assign(c, { mode: 'side', a: { day: LAST, region: 'arctic', source: s0 }, b: { day: LAST, region: 'antarctic', source: s0 } });
    if (d.preset === 'sats') Object.assign(c, { a: { day: LAST, region: c.a.region, source: P().sources[0] }, b: { day: LAST, region: c.a.region, source: P().sources[1] } });
    return render();
  }
  if (d.day) { state.day = +d.day; return go('explore'); }
  if (d.copy) {
    const text = d.copy === 'url' ? `${location.origin}${location.pathname}${toHash()}` : citation();
    try { await navigator.clipboard.writeText(text); } catch { /* the field is selectable too */ }
    return toast(d.copy === 'url' ? 'Link copied' : 'Citation copied');
  }
  if (d.download != null) {
    const o = state.view === 'compare' ? { product: state.product, region: state.cmp.b.region, day: state.cmp.b.day, source: state.cmp.b.source ?? sourceOf(), palette: state.palette } : here();
    const a = document.createElement('a');
    a.download = `ssec-${o.product}-${o.region}-${isoDay(o.day)}.png`;
    a.href = makeFigure(o).toDataURL('image/png');
    a.click();
    return toast('Figure downloaded');
  }
  if (d.format) {
    t.disabled = true;
    const was = t.innerHTML;
    t.textContent = 'Preparing…';
    setTimeout(() => { t.innerHTML = was; t.disabled = false; toast(`${d.format} ready. In the product, it downloads from SSEC’s archive.`); }, 900);
    return undefined;
  }
  return undefined;
});

document.addEventListener('change', (e) => {
  const t = e.target;
  const d = t.dataset;
  if (d.source != null) { state.sources[state.product] = t.value; state.day = Math.min(state.day, LAST); return render(); }
  if (d.palette != null) { state.palette = t.value; return render(); }
  if (d.speed != null) { state.speed = Number(t.value); if (state.playing) startPlay(); return undefined; }
  if (d.cday) { state.cmp[d.cday].day = Number(t.value); return refresh(); }
  if (d.csource) { state.cmp[d.csource].source = t.value; return render(); }
  if (d.cproduct != null) { state.product = t.value; ['a', 'b'].forEach((k) => { state.cmp[k].source = null; }); return render(); }
  return undefined;
});

$('[data-search]').addEventListener('input', renderRail);
$('[data-search]').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { const b = $('[data-product]'); if (b) b.click(); }
  if (e.key === 'Escape') { e.target.value = ''; renderRail(); e.target.blur(); }
});

document.addEventListener('keydown', (e) => {
  if ((e.target instanceof Element && e.target.closest('input, select, textarea')) || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Escape') return closeOverlays();
  if ($('[data-sheet]').classList.contains('is-open') || $('[data-drawer]').classList.contains('is-open')) return;
  const views = { 1: 'today', 2: 'explore', 3: 'compare', 4: 'history' };
  if (views[e.key]) return go(views[e.key]);
  if (e.key === '/') { e.preventDefault(); return $('[data-search]').focus(); }
  if (state.view !== 'explore') return;
  if (e.key === ' ') { e.preventDefault(); return state.playing ? stopPlay() : startPlay(); }
  if (e.key === 'ArrowRight') { e.preventDefault(); stopPlay(); return setDay(state.day + 1); }
  if (e.key === 'ArrowLeft') { e.preventDefault(); stopPlay(); return setDay(state.day - 1); }
  if (e.key === 'r' || e.key === 'R') { state.region = { arctic: 'antarctic', antarctic: 'both', both: 'arctic' }[state.region]; exploreView.k = 1; exploreView.x = 0; exploreView.y = 0; return render(); }
  if (e.key === 's' || e.key === 'S') return openShare();
  if (e.key === 'c' || e.key === 'C') return go('compare');
  return undefined;
});

// Back, forward and opened links: render whatever the address now says (once, however it arrived).
const onNav = () => { if (location.hash === toHash()) return; fromHash(); render(); };
window.addEventListener('popstate', onNav);
window.addEventListener('hashchange', onNav);

// ---------- Start ----------
fromHash();
render();
