// The map: a polar view of one product on one day, drawn on a canvas.
//
// The projection is azimuthal equal-area around the pole, so every pixel covers the same area of
// the Earth, which is what lets the panel add up sea ice extent or snow-covered land by counting
// pixels. Coastlines are Natural Earth 1:50m. Each day's field is computed once into an image and
// cached; panning, zooming and comparing only redraw that image and the vector lines over it.
import { geoAzimuthalEqualArea, geoPath, geoGraticule } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import land50 from 'world-atlas/land-50m.json';
import { interpolateViridis, interpolateCividis, interpolateTurbo, interpolateRdBu } from 'd3-scale-chromatic';
import { interpolateRgbBasis } from 'd3-interpolate';
import { PRODUCTS, value, swaths, inSwath, wind, cloud, drift, gapNote, DELAYS, LAST } from './data.js';

const LAND = feature(land50, land50.objects.land);
const COAST = mesh(land50, land50.objects.land);
const EARTH_R = 6371; // km

export const SIZE = 420;      // the field's own resolution, in pixels across
const METRIC_SIZE = 150;      // a coarser grid, plenty for adding up areas

export const REGIONS = {
  arctic: { label: 'Arctic', rotate: [45, -90], radius: 45 },     // north of 45°N
  antarctic: { label: 'Antarctic', rotate: [0, 90], radius: 36 }, // south of 54°S
};

const projection = (region, size) => geoAzimuthalEqualArea()
  .rotate(REGIONS[region].rotate)
  .clipAngle(REGIONS[region].radius)
  .precision(0.2)
  .fitExtent([[1, 1], [size - 1, size - 1]], { type: 'Sphere' });

// ---------- Colour ----------
export const PALETTES = {
  auto: { label: 'Product default' },
  viridis: { label: 'Viridis', fn: interpolateViridis, safe: true },
  cividis: { label: 'Cividis', fn: interpolateCividis, safe: true },
  classic: { label: 'Classic rainbow', fn: interpolateTurbo },
};
const OWN = {
  ice: interpolateRgbBasis(['#5f8fbd', '#9fc2e2', '#d9e9f6', '#ffffff']),
  snow: interpolateRgbBasis(['#cdbf9f', '#ddd8ca', '#e9eef2', '#fbfdff']),
  // Ice surface temperature: deep cold in navy, through ice-white, to the warm orange of ice near melting.
  temp: interpolateRgbBasis(['#1d2f6b', '#3f6fb5', '#9cc3e6', '#eef3f6', '#f6c58f']),
};
const BASE = {
  ice: { ocean: [61, 104, 146], land: [233, 229, 220] },
  temp: { ocean: [61, 104, 146], land: [233, 229, 220] },
  snow: { ocean: [176, 199, 219], land: [205, 191, 159] },
  winds: { ocean: [226, 232, 238], land: [238, 235, 229] },
};
const rgb = (s) => {
  if (s.startsWith('#')) return [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  return s.match(/\d+/g).slice(0, 3).map(Number);
};
const luts = new Map();
export function lut(product, palette) {
  const key = `${product}|${palette}`;
  if (luts.has(key)) return luts.get(key);
  const P = PRODUCTS[product];
  const fn = palette !== 'auto' && PALETTES[palette]?.fn ? PALETTES[palette].fn : OWN[P.palette] ?? interpolateViridis;
  const table = Array.from({ length: 256 }, (_, i) => rgb(fn(i / 255)));
  luts.set(key, table);
  return table;
}
export const cssColor = (product, palette, t) => `rgb(${lut(product, palette)[Math.round(Math.max(0, Math.min(1, t)) * 255)].join(',')})`;
export const diffColor = (t) => interpolateRdBu(t);

// ---------- Each region's geometry, worked out once per resolution ----------
const geoms = new Map();
function geometry(region, size) {
  const key = `${region}|${size}`;
  if (geoms.has(key)) return geoms.get(key);
  const proj = projection(region, size);
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#000';
  ctx.beginPath(); geoPath(proj, ctx)(LAND); ctx.fill();
  const landPx = ctx.getImageData(0, 0, size, size).data;
  ctx.clearRect(0, 0, size, size);
  ctx.beginPath(); geoPath(proj, ctx)({ type: 'Sphere' }); ctx.fill();
  const discPx = ctx.getImageData(0, 0, size, size).data;

  const n = size * size;
  const lon = new Float32Array(n), lat = new Float32Array(n);
  const px = new Float32Array(n), py = new Float32Array(n), pz = new Float32Array(n);
  const land = new Uint8Array(n), inside = new Uint8Array(n);
  let count = 0;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = y * size + x;
      if (discPx[i * 4 + 3] < 128) continue;
      const ll = proj.invert([x + 0.5, y + 0.5]);
      if (!ll) continue;
      inside[i] = 1; count += 1;
      lon[i] = ll[0]; lat[i] = ll[1];
      const la = (ll[1] * Math.PI) / 180, lo = (ll[0] * Math.PI) / 180;
      px[i] = Math.cos(la) * Math.cos(lo); py[i] = Math.cos(la) * Math.sin(lo); pz[i] = Math.sin(la);
      land[i] = landPx[i * 4 + 3] > 128 ? 1 : 0;
    }
  }
  // Equal-area: the cap's true area shared evenly between the pixels inside it.
  const cap = 2 * Math.PI * EARTH_R * EARTH_R * (1 - Math.cos((REGIONS[region].radius * Math.PI) / 180));
  const g = { size, proj, lon, lat, px, py, pz, land, inside, pixelKm2: cap / count, count };
  geoms.set(key, g);
  return g;
}

// Vector overlays, as paths in the field's pixel space.
const overlays = new Map();
function overlay(region) {
  if (overlays.has(region)) return overlays.get(region);
  const path = geoPath(projection(region, SIZE));
  const o = {
    coast: new Path2D(path(COAST)),
    land: new Path2D(path(LAND)),
    grid: new Path2D(path(geoGraticule().step([30, 10]).precision(1)())),
    sphere: new Path2D(path({ type: 'Sphere' })),
  };
  overlays.set(region, o);
  return o;
}

// ---------- One day's field ----------
const frames = new Map();
const frameKey = (o, size) => `${o.product}|${o.region}|${o.day}|${o.source}|${size}`;

function computeValues(o, size) {
  const g = geometry(o.region, size);
  const P = PRODUCTS[o.product];
  const vals = new Float32Array(g.size * g.size).fill(NaN);
  const p = [0, 0, 0];
  for (let i = 0; i < vals.length; i += 1) {
    if (!g.inside[i]) continue;
    p[0] = g.px[i]; p[1] = g.py[i]; p[2] = g.pz[i];
    vals[i] = P.kind === 'vectors' ? NaN : value(o.product, o.region, g.lon[i], g.lat[i], p, g.land[i] === 1, o.day, o.source);
  }
  return vals;
}

export const noData = (o) => gapNote(o.source, o.day) || (DELAYS[o.source] && o.day === LAST ? DELAYS[o.source].note : null);

// A frame: the colours as an image, the values for read-outs and, for winds, the vectors.
export function frame(o) {
  const key = frameKey(o, SIZE) + `|${o.palette}`;
  if (frames.has(key)) return frames.get(key);
  const g = geometry(o.region, SIZE);
  const P = PRODUCTS[o.product];
  const gap = noData(o);
  const vals = gap ? new Float32Array(SIZE * SIZE).fill(NaN) : computeValues(o, SIZE);
  const motion = o.product === 'ice-motion';
  const base = BASE[motion ? 'ice' : P.kind === 'vectors' ? 'winds' : P.palette ?? 'ice'];
  const iceLut = motion ? lut('sic', 'auto') : null;
  const table = P.kind === 'continuous' ? lut(o.product, o.palette) : null;
  const img = new ImageData(SIZE, SIZE);
  const d = img.data;
  let vectors = [];
  const sw = P.kind === 'vectors' && !gap ? swaths(o.region, o.day, o.source) : [];
  const p = [0, 0, 0];

  for (let i = 0; i < vals.length; i += 1) {
    if (!g.inside[i]) continue;
    const isLand = g.land[i] === 1;
    let c = isLand ? base.land : base.ocean;
    const v = vals[i];
    if (gap) c = isLand ? [236, 236, 234] : [228, 231, 234];
    else if (P.kind === 'continuous' && !Number.isNaN(v)) {
      if (!(o.product === 'sic' && v < 15)) c = table[Math.round(((v - P.min) / (P.max - P.min)) * 255)] ?? table[255];
    } else if (P.kind === 'categories' && !Number.isNaN(v)) c = rgb(P.classes[v - 1].color);
    else if (motion) {
      // Ice motion is drawn over the ice it describes: the day's concentration underneath.
      if (!isLand) {
        p[0] = g.px[i]; p[1] = g.py[i]; p[2] = g.pz[i];
        const sic = value('sic', o.region, g.lon[i], g.lat[i], p, false, o.day, o.source);
        if (sic >= 15) { c = iceLut[Math.round((sic / 100) * 255)]; vals[i] = -1; }
      }
    } else if (P.kind === 'vectors') {
      const x = (i % SIZE) / SIZE - 0.5, y = Math.floor(i / SIZE) / SIZE - 0.5;
      const covered = o.source === 'leogeo' ? Math.abs(g.lat[i]) > 57 && Math.abs(g.lat[i]) < 71 : inSwath(sw, x, y);
      if (covered) {
        p[0] = g.px[i]; p[1] = g.py[i]; p[2] = g.pz[i];
        const k = cloud(p, o.day);
        const grey = 236 - 120 * k;
        c = [grey, grey + 2, grey + 5];
        vals[i] = -1; // marks "covered" for the vector pass below
      }
    }
    d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255;
  }

  if (P.kind === 'vectors' && !gap) {
    const step = motion ? 13 : 11;
    // Where the ice is heading: Fram Strait, and the middle of the Beaufort Gyre, on this map.
    const fram = g.proj([0, 80]), gyreAt = g.proj([-150, 76]);
    for (let y = step / 2; y < SIZE; y += step) {
      for (let x = step / 2 + ((y / step) % 2) * 3; x < SIZE; x += step) {
        const i = Math.floor(y) * SIZE + Math.floor(x);
        if (vals[i] !== -1) continue;
        p[0] = g.px[i]; p[1] = g.py[i]; p[2] = g.pz[i];
        if (motion) {
          const m = drift(p, g.lon[i], g.lat[i], o.day, o.region);
          let dir;
          if (o.region === 'arctic') {
            const toFram = Math.atan2(fram[1] - y, fram[0] - x);
            const round = Math.atan2(y - gyreAt[1], x - gyreAt[0]) + Math.PI / 2; // clockwise
            const vx = (1 - m.gyre) * Math.cos(toFram) + m.gyre * Math.cos(round);
            const vy = (1 - m.gyre) * Math.sin(toFram) + m.gyre * Math.sin(round);
            dir = Math.atan2(vy, vx) + m.wobble;
          } else {
            dir = Math.atan2(y - SIZE / 2, x - SIZE / 2) - Math.PI / 2 + 0.25 + m.wobble; // west along the coast
          }
          vectors.push({ x, y, dir, speed: m.speed, level: m.level, lon: g.lon[i], lat: g.lat[i] });
        } else {
          const w = wind(p, o.day, o.source);
          if ((x * 7 + y * 13 + o.day) % 5 === 0) continue; // not every cell yields a vector
          vectors.push({ x, y, ...w, lon: g.lon[i], lat: g.lat[i] });
        }
      }
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = SIZE; canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  ctx.putImageData(img, 0, 0);
  if (vectors.length) drawVectors(ctx, vectors, P);
  const f = { canvas, vals, vectors, gap, region: o.region };
  frames.set(key, f);
  if (frames.size > 160) frames.delete(frames.keys().next().value);
  return f;
}

function drawVectors(ctx, vectors, P) {
  ctx.lineCap = 'round';
  vectors.forEach((v) => {
    const len = 3 + v.speed * 0.22;
    const dx = Math.cos(v.dir) * len, dy = Math.sin(v.dir) * len;
    ctx.strokeStyle = P.classes[v.level].color;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(v.x - dx / 2, v.y - dy / 2);
    ctx.lineTo(v.x + dx / 2, v.y + dy / 2);
    const a = v.dir, hx = v.x + dx / 2, hy = v.y + dy / 2;
    ctx.moveTo(hx, hy); ctx.lineTo(hx - Math.cos(a - 0.5) * 2.6, hy - Math.sin(a - 0.5) * 2.6);
    ctx.moveTo(hx, hy); ctx.lineTo(hx - Math.cos(a + 0.5) * 2.6, hy - Math.sin(a + 0.5) * 2.6);
    ctx.stroke();
  });
}

// The difference B − A as its own frame, on a red–blue scale centred on zero.
export const DIFF_RANGE = { 'sic': 60, 'snow-cover': 60, 'snow-depth': 25, 'ice-thickness': 1.2, 'ice-temp': 10 };
export function diffFrame(a, b) {
  const key = `diff|${frameKey(a, SIZE)}|${frameKey(b, SIZE)}`;
  if (frames.has(key)) return frames.get(key);
  const fa = frame(a), fb = frame(b);
  const g = geometry(a.region, SIZE);
  const range = DIFF_RANGE[a.product] ?? 1;
  const vals = new Float32Array(SIZE * SIZE).fill(NaN);
  const img = new ImageData(SIZE, SIZE);
  const d = img.data;
  const zeroIce = a.product === 'sic' ? 0 : NaN;
  for (let i = 0; i < vals.length; i += 1) {
    if (!g.inside[i]) continue;
    let va = fa.vals[i], vb = fb.vals[i];
    if (Number.isNaN(va) && !Number.isNaN(vb)) va = zeroIce; if (Number.isNaN(vb) && !Number.isNaN(va)) vb = zeroIce;
    let c = g.land[i] ? [233, 230, 224] : [232, 236, 240];
    if (!Number.isNaN(va) && !Number.isNaN(vb) && !(fa.gap || fb.gap)) {
      const dv = vb - va;
      vals[i] = dv;
      if (Math.abs(dv) > range * 0.02) c = rgb(interpolateRdBu(0.5 + Math.max(-0.5, Math.min(0.5, dv / (2 * range)))));
    }
    d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255;
  }
  const canvas = document.createElement('canvas');
  canvas.width = SIZE; canvas.height = SIZE;
  canvas.getContext('2d').putImageData(img, 0, 0);
  const f = { canvas, vals, vectors: [], gap: fa.gap || fb.gap, region: a.region, diff: true };
  frames.set(key, f);
  return f;
}

// ---------- Headline numbers, from a coarser grid ----------
const metrics = new Map();
export function metric(o) {
  const key = frameKey(o, METRIC_SIZE);
  if (metrics.has(key)) return metrics.get(key);
  const P = PRODUCTS[o.product];
  let out = null;
  if (!noData(o)) {
    const g = geometry(o.region, METRIC_SIZE);
    if (o.product === 'ice-motion') {
      const p = [0, 0, 0];
      let sum = 0, n = 0;
      for (let i = 0; i < g.inside.length; i += 1) {
        if (!g.inside[i] || g.land[i]) continue;
        p[0] = g.px[i]; p[1] = g.py[i]; p[2] = g.pz[i];
        if (value('sic', o.region, g.lon[i], g.lat[i], p, false, o.day, o.source) < 15) continue;
        sum += drift(p, g.lon[i], g.lat[i], o.day, o.region).speed; n += 1;
      }
      out = n ? sum / n : null;
    } else if (P.kind === 'vectors') {
      const sw = swaths(o.region, o.day, o.source);
      let n = 0;
      for (let i = 0; i < g.inside.length; i += 1) {
        if (!g.inside[i]) continue;
        const x = (i % METRIC_SIZE) / METRIC_SIZE - 0.5, y = Math.floor(i / METRIC_SIZE) / METRIC_SIZE - 0.5;
        const covered = o.source === 'leogeo' ? Math.abs(g.lat[i]) > 57 && Math.abs(g.lat[i]) < 71 : inSwath(sw, x, y);
        if (covered) n += 1;
      }
      out = (n / g.count) * 21.5 * (1 + 0.04 * Math.sin(o.day * 1.7)); // thousands of vectors
    } else {
      const vals = computeValues(o, METRIC_SIZE);
      let sum = 0, n = 0, hits = 0;
      for (let i = 0; i < vals.length; i += 1) {
        const v = vals[i];
        if (Number.isNaN(v)) continue;
        n += 1; sum += v;
        if (P.metric.threshold != null && v >= P.metric.threshold) hits += 1;
        if (P.metric.share != null && v === P.metric.share) hits += 1;
      }
      if (P.metric.threshold != null) out = (hits * g.pixelKm2) / 1e6;
      else if (P.metric.share != null) out = n ? (hits / n) * 100 : 0;
      else out = n ? sum / n : 0;
    }
  }
  metrics.set(key, out);
  return out;
}

// ---------- Drawing onto a visible canvas ----------
// A view is shared by every map that should move together (the two sides of a comparison).
export const newView = () => ({ k: 1, x: 0, y: 0, listeners: new Set() });

export class MapView {
  constructor(canvas, { view = newView(), interactive = true, onProbe = null } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.view = view;
    this.view.listeners.add(this);
    this.onProbe = onProbe;
    this.a = null; this.b = null; this.split = null; this.diff = false;
    this.ro = new ResizeObserver(() => this.draw());
    this.ro.observe(canvas);
    if (interactive) this.bind();
  }

  set({ a, b = null, split = null, diff = false }) {
    this.a = a; this.b = b; this.split = split; this.diff = diff;
    this.draw();
  }

  layout() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    const fit = (Math.min(r.width, r.height) * 0.94) / SIZE;
    return { w: r.width, h: r.height, dpr, s: fit * this.view.k, cx: r.width / 2 + this.view.x, cy: r.height / 2 + this.view.y };
  }

  // Field pixel → screen and back.
  toField(L, sx, sy) { return [(sx - L.cx) / L.s + SIZE / 2, (sy - L.cy) / L.s + SIZE / 2]; }

  draw() {
    if (!this.a) return;
    const L = this.layout();
    const { ctx } = this;
    ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    ctx.clearRect(0, 0, L.w, L.h);
    const first = this.diff ? diffFrame(this.a, this.b) : frame(this.a);
    this.paint(L, first, this.a);
    if (this.b && !this.diff && this.split != null) {
      ctx.save();
      ctx.beginPath(); ctx.rect(L.w * this.split, 0, L.w, L.h); ctx.clip();
      this.paint(L, frame(this.b), this.b);
      ctx.restore();
      // The swipe line.
      ctx.fillStyle = '#fff';
      ctx.fillRect(L.w * this.split - 1, 0, 2, L.h);
    }
  }

  paint(L, f, o) {
    const { ctx } = this;
    const ov = overlay(o.region);
    const dark = !f.diff && !f.gap && (['ice', 'temp'].includes(PRODUCTS[o.product].palette) || o.product === 'ice-motion');
    ctx.save();
    ctx.translate(L.cx, L.cy);
    ctx.scale(L.s, L.s);
    ctx.translate(-SIZE / 2, -SIZE / 2);
    // A soft lift under the disc.
    ctx.save();
    ctx.shadowColor = 'rgba(20, 32, 48, 0.16)';
    ctx.shadowBlur = 28 * L.s;
    ctx.shadowOffsetY = 8 * L.s;
    ctx.fillStyle = '#fff';
    ctx.fill(ov.sphere);
    ctx.restore();
    ctx.save();
    ctx.clip(ov.sphere);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(f.canvas, 0, 0);
    if (f.gap) this.hatch(ov);
    ctx.lineWidth = 0.7 / L.s;
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.22)' : 'rgba(30,45,60,0.13)';
    ctx.stroke(ov.grid);
    ctx.lineWidth = 0.8 / L.s;
    ctx.strokeStyle = dark ? 'rgba(40,52,60,0.55)' : 'rgba(70,75,80,0.55)';
    ctx.stroke(ov.coast);
    ctx.restore();
    ctx.lineWidth = 1 / L.s;
    ctx.strokeStyle = 'rgba(20,30,40,0.14)';
    ctx.stroke(ov.sphere);
    ctx.restore();
  }

  hatch(ov) {
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = 'rgba(120,128,138,0.18)';
    ctx.lineWidth = 3;
    for (let x = -SIZE; x < SIZE * 2; x += 14) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + SIZE, SIZE); ctx.stroke(); }
    ctx.fillStyle = 'rgba(232,230,225,0.9)';
    ctx.fill(ov.land);
    ctx.restore();
  }

  // What's under the pointer.
  probe(sx, sy) {
    if (!this.a) return null;
    const L = this.layout();
    const useB = this.b && !this.diff && this.split != null && sx > L.w * this.split;
    const o = useB ? this.b : this.a;
    const f = this.diff ? diffFrame(this.a, this.b) : frame(o);
    const [fx, fy] = this.toField(L, sx, sy);
    const ix = Math.floor(fx), iy = Math.floor(fy);
    if (ix < 0 || iy < 0 || ix >= SIZE || iy >= SIZE) return null;
    const g = geometry(o.region, SIZE);
    const i = iy * SIZE + ix;
    if (!g.inside[i]) return null;
    const out = { lon: g.lon[i], lat: g.lat[i], land: g.land[i] === 1, side: useB ? 'b' : 'a', gap: f.gap, o };
    if (f.vectors.length) {
      let best = null, bd = 64;
      f.vectors.forEach((v) => { const dd = (v.x - fx) ** 2 + (v.y - fy) ** 2; if (dd < bd) { bd = dd; best = v; } });
      out.vector = best;
    } else out.value = f.vals[i];
    out.diff = this.diff;
    return out;
  }

  bind() {
    const c = this.canvas;
    let drag = null;
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = c.getBoundingClientRect();
      const mx = e.clientX - r.left - r.width / 2, my = e.clientY - r.top - r.height / 2;
      const k0 = this.view.k;
      const k = Math.max(1, Math.min(8, k0 * Math.exp(-e.deltaY * 0.0015)));
      this.view.x = mx - ((mx - this.view.x) * k) / k0;
      this.view.y = my - ((my - this.view.y) * k) / k0;
      this.view.k = k;
      if (k === 1) { this.view.x = 0; this.view.y = 0; }
      this.redrawAll();
    }, { passive: false });
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, vx: this.view.x, vy: this.view.y, moved: false };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      const r = c.getBoundingClientRect();
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.hypot(dx, dy) > 3) drag.moved = true;
        if (drag.moved && this.view.k > 1) {
          this.view.x = drag.vx + dx; this.view.y = drag.vy + dy;
          this.redrawAll();
        }
        if (this.split != null && drag.moved && this.view.k === 1) this.onSwipe?.((e.clientX - r.left) / r.width);
      }
      this.onProbe?.(this.probe(e.clientX - r.left, e.clientY - r.top), e.clientX - r.left, e.clientY - r.top);
    });
    const end = () => { drag = null; };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', () => this.onProbe?.(null));
    c.addEventListener('dblclick', () => this.zoomTo(1));
  }

  zoomBy(f) { this.zoomTo(this.view.k * f); }
  zoomTo(k) {
    const k0 = this.view.k;
    k = Math.max(1, Math.min(8, k));
    this.view.x *= k / k0; this.view.y *= k / k0; this.view.k = k;
    if (k === 1) { this.view.x = 0; this.view.y = 0; }
    this.redrawAll();
  }
  redrawAll() { this.view.listeners.forEach((m) => m.draw()); this.onView?.(); }
  destroy() { this.ro.disconnect(); this.view.listeners.delete(this); }
}

// A small, still map for cards and the history grid.
export function thumb(canvas, o, { diff = null } = {}) {
  const r = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
  const m = Object.create(MapView.prototype);
  m.canvas = canvas; m.ctx = canvas.getContext('2d'); m.view = { k: 1, x: 0, y: 0, listeners: new Set() };
  m.a = o; m.b = diff; m.diff = !!diff; m.split = null;
  m.draw();
}

// A finished figure for export: the map, its legend, title and source line.
export function figure(o, { title, subtitle, legend, credit }) {
  const W = 1600, H = 1800;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#14181d'; ctx.font = '600 54px Geist, system-ui, sans-serif';
  ctx.fillText(title, 90, 130);
  ctx.fillStyle = '#5b6470'; ctx.font = '400 32px Geist, system-ui, sans-serif';
  ctx.fillText(subtitle, 90, 184);
  const holder = { getBoundingClientRect: () => ({ width: 1420, height: 1300 }) };
  const m = Object.create(MapView.prototype);
  const mapCanvas = document.createElement('canvas');
  mapCanvas.getBoundingClientRect = holder.getBoundingClientRect;
  m.canvas = mapCanvas; m.ctx = mapCanvas.getContext('2d'); m.view = { k: 1, x: 0, y: 0, listeners: new Set() };
  m.a = o; m.b = null; m.diff = false; m.split = null;
  m.layout = () => { mapCanvas.width = 1420; mapCanvas.height = 1300; return { w: 1420, h: 1300, dpr: 1, s: (1300 * 0.94) / SIZE, cx: 710, cy: 650 }; };
  m.draw();
  ctx.drawImage(mapCanvas, 90, 230);
  legend(ctx, 90, 1580, W - 180);
  ctx.fillStyle = '#8a929c'; ctx.font = '400 26px "Geist Mono", ui-monospace, monospace';
  ctx.fillText(credit, 90, 1730);
  return c;
}
