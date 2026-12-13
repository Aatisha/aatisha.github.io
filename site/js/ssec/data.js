// The SSEC Polar Data prototype's data: what products exist, where each comes from, and a simulated
// daily field for each one, so the timeline, comparison and value read-outs genuinely work.
//
// The fields are not real measurements. They're shaped like the real ones (an Arctic ice edge that
// advances through November, an Antarctic one that retreats, snow spreading south over the land,
// wind retrievals only inside satellite swaths) and are labelled "simulated" in the interface.

// ---------- Dates: the last 30 days, ending today ----------
export const TODAY = new Date(Date.UTC(2026, 10, 29));
export const DAYS = Array.from({ length: 30 }, (_, i) => new Date(TODAY.getTime() - (29 - i) * 86400000));
export const LAST = DAYS.length - 1;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const fmtDay = (i) => `${DAYS[i].getUTCDate()} ${MONTHS[DAYS[i].getUTCMonth()]}`;
export const fmtDate = (i) => `${fmtDay(i)} ${DAYS[i].getUTCFullYear()}`;
export const isoDay = (i) => DAYS[i].toISOString().slice(0, 10);
export const dayFromIso = (s) => Math.max(0, DAYS.findIndex((d) => d.toISOString().slice(0, 10) === s));
export const dayOfYear = (i) => Math.round((DAYS[i] - Date.UTC(DAYS[i].getUTCFullYear(), 0, 0)) / 86400000);
// Scientists at SSEC count days of the year, as the old product pages did ("Day 045, 0–24 UTC").
export const fmtDoy = (i) => `Day ${String(dayOfYear(i)).padStart(3, '0')}`;

// ---------- Sources: an instrument on a satellite, with its own health ----------
export const SOURCES = {
  'amsr2': { instrument: 'AMSR2', platform: 'GCOM-W1', algorithm: 'NASA Team 2 · v2.1', latency: '3 h', seed: 0 },
  'viirs-n21': { instrument: 'VIIRS', platform: 'NOAA-21', algorithm: 'Enterprise Ice · v1.3', latency: '5 h', seed: 11, note: 'Added 14 Feb 2024' },
  'viirs-n20': { instrument: 'VIIRS', platform: 'NOAA-20', algorithm: 'Enterprise Ice · v1.3', latency: '5 h', seed: 23 },
  'viirs-snpp': { instrument: 'VIIRS', platform: 'Suomi NPP', algorithm: 'Enterprise Ice · v1.2', latency: '6 h', seed: 37 },
  'modis-terra': { instrument: 'MODIS', platform: 'Terra', algorithm: 'Polar Winds · v4.0', latency: '4 h', seed: 41 },
  'modis-aqua': { instrument: 'MODIS', platform: 'Aqua', algorithm: 'Polar Winds · v4.0', latency: '4 h', seed: 53 },
  'avhrr-noaa': { instrument: 'AVHRR', platform: 'NOAA-19', algorithm: 'Polar Winds · v3.2', latency: '3 h', seed: 59 },
  'avhrr-metop': { instrument: 'AVHRR', platform: 'MetOp-C', algorithm: 'Polar Winds · v3.2', latency: '3 h', seed: 61 },
  'leogeo': { instrument: 'LEO-GEO', platform: 'Composite', algorithm: 'LEO-GEO Winds · v2.0', latency: '2 h', seed: 71 },
  'viirs-winds': { instrument: 'VIIRS', platform: 'NOAA-21', algorithm: 'Polar Winds · v1.1', latency: '4 h', seed: 83 },
  'airs': { instrument: 'AIRS', platform: 'Aqua', algorithm: 'Water Vapor Winds · v1.4', latency: '5 h', seed: 89 },
};
export const sourceLabel = (id) => `${SOURCES[id].instrument} · ${SOURCES[id].platform}`;

// What's wrong right now, per source: a day with no pass, a product running late.
export const GAPS = {
  'amsr2': { 19: 'No AMSR2 passes received: ground station outage at Svalbard.' },
  'viirs-n20': { 24: 'NOAA-20 in safe mode for 31 hours: no VIIRS retrievals.' },
};
export const DELAYS = {
  'modis-terra': { since: 'Today 06:10 UTC', note: 'Terra downlink is running about 6 hours late. Today’s winds will appear when it lands.' },
};
export const latestDay = (source) => (DELAYS[source] ? LAST - 1 : LAST);
export const gapNote = (source, day) => GAPS[source]?.[day] ?? null;

// ---------- Products: what a scientist asks for first ----------
// kind: 'continuous' (a value per pixel), 'categories' (a class per pixel) or 'vectors' (arrows).
// The three doors of the original platform, kept as the groups, each with its one-line description.
// `code` is the short name scientists use for a parameter (SIC, THK, AGE, IST), shown on its tab.
export const GROUPS = [
  { id: 'snow', label: 'Snow', blurb: 'Snow cover and depth over land, every day, from AMSR2 on GCOM-W1.' },
  { id: 'ice', label: 'Sea ice', blurb: 'Concentration, thickness, age, temperature and drift, from VIIRS on three satellites and AMSR2.' },
  { id: 'winds', label: 'Polar winds', blurb: 'Winds from clouds and water vapour tracked between passes of VIIRS, MODIS, AVHRR, AIRS and LEO-GEO.' },
];
export const PRODUCTS = {
  'snow-cover': {
    group: 'snow', name: 'Snow cover', tab: 'Cover', unit: '%', min: 0, max: 100, kind: 'continuous', surface: 'land',
    sources: ['amsr2'], palette: 'snow', cadence: 'Daily, 0–24 UTC',
    about: 'The share of each 10 km cell covered by snow, from passive microwave brightness temperatures.',
    metric: { label: 'Snow-covered land', unit: 'M km²', digits: 2, threshold: 50 },
  },
  'snow-depth': {
    group: 'snow', name: 'Snow depth', tab: 'Depth', unit: 'cm', min: 0, max: 80, kind: 'continuous', surface: 'land',
    sources: ['amsr2'], palette: 'snow', cadence: 'Daily, 0–24 UTC',
    about: 'Estimated snow depth over land, where snow cover is above 50%.',
    metric: { label: 'Mean depth', unit: 'cm', digits: 1, mean: true },
  },
  'sic': {
    group: 'ice', name: 'Sea ice concentration', code: 'SIC', tab: 'Concentration', unit: '%', min: 0, max: 100, kind: 'continuous', surface: 'ocean',
    sources: ['amsr2', 'viirs-n21', 'viirs-n20', 'viirs-snpp'], palette: 'ice', cadence: 'Daily, 0–24 UTC',
    about: 'The share of each ocean cell covered by ice. Extent counts every cell with at least 15% ice.',
    metric: { label: 'Sea ice extent', unit: 'M km²', digits: 2, threshold: 15 },
  },
  'ice-thickness': {
    group: 'ice', name: 'Ice thickness', code: 'THK', tab: 'Thickness', unit: 'm', min: 0, max: 4, kind: 'continuous', surface: 'ocean',
    sources: ['viirs-n21', 'viirs-n20', 'viirs-snpp'], palette: 'ice', cadence: 'Daily composite',
    about: 'Ice thickness from VIIRS surface temperature and an energy-balance model. Most reliable below 1.5 m.',
    metric: { label: 'Mean thickness', unit: 'm', digits: 2, mean: true },
  },
  'ice-age': {
    group: 'ice', name: 'Ice age', code: 'AGE', tab: 'Age', unit: '', kind: 'categories', surface: 'ocean',
    sources: ['viirs-n21', 'viirs-n20', 'viirs-snpp'], cadence: 'Daily composite',
    classes: [
      { label: 'New ice', color: '#cfe3f4' },
      { label: 'Young ice', color: '#93bde3' },
      { label: 'First-year ice', color: '#4f86c2' },
      { label: 'Multiyear ice', color: '#1d3f75' },
    ],
    about: 'The stage of development of the ice, from new ice to ice that has survived at least one summer.',
    metric: { label: 'Multiyear share', unit: '%', digits: 1, share: 4 },
  },
  'ice-temp': {
    group: 'ice', name: 'Ice surface temperature', code: 'IST', tab: 'Temperature', unit: '°C', min: -40, max: 0, kind: 'continuous', surface: 'ocean',
    sources: ['viirs-n21', 'viirs-n20', 'viirs-snpp'], palette: 'temp', cadence: 'Daily composite',
    about: 'The skin temperature of the ice, from VIIRS thermal channels under clear skies. Colder ice is usually thicker and older.',
    metric: { label: 'Mean temperature', unit: '°C', digits: 1, mean: true },
  },
  'ice-motion': {
    group: 'ice', name: 'Ice motion', code: 'MOT', tab: 'Motion', unit: 'cm/s', min: 0, max: 30, kind: 'vectors', surface: 'ocean',
    sources: ['amsr2'], cadence: 'Daily, 0–24 UTC',
    classes: [
      { label: 'Under 5 cm/s', color: '#55657a' },
      { label: '5–15 cm/s', color: '#1f5fbf' },
      { label: 'Over 15 cm/s', color: '#c2417c' },
    ],
    about: 'How far the ice moved in a day, from tracking features between AMSR2 images: the Beaufort Gyre turning and the Transpolar Drift heading for Fram Strait.',
    metric: { label: 'Mean drift', unit: 'cm/s', digits: 1, drift: true },
  },
  'winds': {
    group: 'winds', name: 'Polar winds', unit: 'm/s', min: 0, max: 40, kind: 'vectors', surface: 'all',
    sources: ['viirs-winds', 'modis-terra', 'modis-aqua', 'avhrr-noaa', 'avhrr-metop', 'leogeo', 'airs'], default: 'modis-terra', cadence: 'Every pass',
    classes: [
      { label: 'High · 100–400 hPa', color: '#c2417c' },
      { label: 'Mid · 400–700 hPa', color: '#1597a8' },
      { label: 'Low · 700–1000 hPa', color: '#d79a1e' },
    ],
    about: 'Wind vectors from tracking cloud and water-vapour features between overlapping satellite passes.',
    metric: { label: 'Wind vectors', unit: 'k', digits: 1, vectors: true },
  },
};
export const productsIn = (group) => Object.entries(PRODUCTS).filter(([, p]) => p.group === group).map(([id]) => id);

// ---------- Noise: smooth, repeatable randomness on the sphere ----------
const PERM = new Uint8Array(512);
{
  let s = 1234567;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i -= 1) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i += 1) PERM[i] = p[i & 255];
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const grad = (h, x, y, z) => {
  const u = (h & 15) < 8 ? x : y;
  const v = (h & 15) < 4 ? y : (h & 15) === 12 || (h & 15) === 14 ? x : z;
  return ((h & 1) ? -u : u) + ((h & 2) ? -v : v);
};
// Perlin noise in 3D, roughly -1…1.
export function noise3(x, y, z) {
  const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
  x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
  const u = fade(x), v = fade(y), w = fade(z);
  const A = PERM[X] + Y, AA = PERM[A] + Z, AB = PERM[A + 1] + Z;
  const B = PERM[X + 1] + Y, BA = PERM[B] + Z, BB = PERM[B + 1] + Z;
  const l = (a, b, t) => a + t * (b - a);
  return l(
    l(l(grad(PERM[AA], x, y, z), grad(PERM[BA], x - 1, y, z), u), l(grad(PERM[AB], x, y - 1, z), grad(PERM[BB], x - 1, y - 1, z), u), v),
    l(l(grad(PERM[AA + 1], x, y, z - 1), grad(PERM[BA + 1], x - 1, y, z - 1), u), l(grad(PERM[AB + 1], x, y - 1, z - 1), grad(PERM[BB + 1], x - 1, y - 1, z - 1), u), v),
    w,
  );
}
// Noise at a point on the sphere (unit vector p), at a scale, drifting slowly with time t.
const sn = (p, scale, t = 0, seed = 0) => noise3(p[0] * scale + t * 0.09 + seed * 3.1, p[1] * scale + seed * 1.7, p[2] * scale + t * 0.05);
const fbm = (p, scale, t, seed) => sn(p, scale, t, seed) * 0.6 + sn(p, scale * 2.3, t, seed + 5) * 0.28 + sn(p, scale * 5.1, t, seed + 9) * 0.12;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const inLon = (lon, a, b) => (a <= b ? lon >= a && lon <= b : lon >= a || lon <= b);
// 1 within `half` degrees of longitude `centre`, easing smoothly to 0 over another `soft` degrees,
// so regional effects blend in instead of starting at a straight line from the pole.
const lonWeight = (lon, centre, half, soft = 20) => {
  const d = Math.abs(((lon - centre + 540) % 360) - 180);
  const t = clamp01((half + soft - d) / soft);
  return t * t * (3 - 2 * t);
};

// ---------- The fields ----------
// Each returns the value at (lon, lat) on a day, for a source, or NaN where it doesn't apply.
// `p` is the point as a unit vector, `land` whether it's land.
function arcticEdge(p, lon, day, s) {
  let edge = 73.2 - 0.15 * day + 3.6 * fbm(p, 1.4, day * 0.25, 2 + s);
  edge += 6.5 * lonWeight(lon, 16, 40, 25);       // the warm Atlantic keeps the Barents and Norwegian Seas open
  edge += 1.5 * lonWeight(lon, -175, 20);          // the Bering side freezes a little later
  if (day > 8) edge -= Math.min(14, (day - 8) * 0.9) * lonWeight(lon, -82, 10, 22); // Hudson Bay freezes up through November
  return edge;
}
function antarcticEdge(p, lon, day, s) {
  let edge = -61.5 - 0.1 * day + 2.6 * fbm(p, 1.4, day * 0.25, 4 + s);
  edge += 4.5 * lonWeight(lon, -25, 25, 25);       // the Weddell Sea gyre holds ice further north
  return edge;
}

export function value(product, region, lon, lat, p, land, day, source) {
  const s = SOURCES[source].seed;
  const north = region === 'arctic';
  const P = PRODUCTS[product];
  if (P.surface === 'land' && !land) return NaN;
  if (P.surface === 'ocean' && land) return NaN;

  if (product === 'sic' || product === 'ice-thickness' || product === 'ice-age' || product === 'ice-temp') {
    const edge = north ? arcticEdge(p, lon, day, s * 0.03) : antarcticEdge(p, lon, day, s * 0.03);
    const into = north ? lat - edge : edge - lat;        // degrees inside the pack
    let c = clamp01(into / 3.2 + 0.18 * fbm(p, 4, day * 0.4, 7 + s));
    if (into > 1) {
      // Inside the pack, ice is never quite solid: floes, cracks and leads that open and close.
      c -= 0.1 * clamp01(0.5 + fbm(p, 9, day * 0.5, 13 + s));
      c -= 0.22 * Math.max(0, sn(p, 22, day * 0.8, 19 + s) - 0.18) * 3;
    }
    c = clamp01(c);
    if (product === 'sic') return c * 100;
    if (c < 0.15) return NaN;                             // open water: no ice to describe
    if (product === 'ice-temp') {
      // Colder deep in the pack and in the polar night; near the edge the ocean warms the ice.
      const night = north ? 1 : 0.55;
      return Math.min(-1.8, -3 - (26 * night) * clamp01(into / 9) - 4 * clamp01((Math.abs(lat) - 80) / 8) + 3.5 * fbm(p, 4, day * 0.6, 43 + s));
    }
    if (product === 'ice-thickness') {
      const old = north ? clamp01((lat - 79) / 6) * (0.45 + 0.55 * lonWeight(lon, -70, 60, 35)) : clamp01((-lat - 68) / 6) * lonWeight(lon, -50, 12, 15);
      return Math.max(0.05, 0.15 + 1.6 * clamp01(into / 12) + 1.9 * old + 0.25 * fbm(p, 5, day * 0.3, 17 + s));
    }
    // Ice age, as a class 1–4. Ice that survived the summer sits against Greenland and the Canadian
    // islands, where the drift piles it up; the youngest ice is the band just formed at the edge.
    const multi = north
      ? (lat - 78.5) / 4 + 0.9 * lonWeight(lon, -70, 55, 40) - 0.6 + 0.55 * fbm(p, 3.5, day * 0.05, 19)
      : (-lat - 69) / 3 + lonWeight(lon, -50, 10, 14) - 0.6 + 0.5 * fbm(p, 4, 0, 19);
    if (multi > 0.35) return 4;
    const band = into + 1.4 * fbm(p, 7, day * 0.4, 21 + s);
    if (band < 1.4) return 1;
    if (band < 3.4) return 2;
    return 3;
  }

  if (product === 'snow-cover' || product === 'snow-depth') {
    let cover;
    if (!north) cover = 100 - 6 * clamp01(fbm(p, 6, day, 23));
    else {
      const greenland = inLon(lon, -73, -12) && lat > 60;
      const line = 63 - 0.22 * day + 6 * fbm(p, 1.3, day * 0.2, 29 + s) - 5 * lonWeight(lon, 100, 40, 25);
      cover = greenland ? 100 : clamp01((lat - line) / 3.5 + 0.1 * fbm(p, 6, day, 31)) * 100;
    }
    if (product === 'snow-cover') return cover;
    if (cover < 50) return NaN;
    const depth = north ? 8 + 0.9 * Math.max(0, lat - 55) + 22 * clamp01(fbm(p, 3, day * 0.3, 37) + 0.4) : 45 + 25 * fbm(p, 2, 0, 41);
    return Math.min(80, depth);
  }
  return NaN;
}

// ---------- Winds: retrievals along a few satellite swaths per day ----------
// Returns the swaths (in the map's own pixel space, 0…1 across) and a function for the wind at a point.
export function swaths(region, day, source) {
  if (DELAYS[source] && day === LAST) return [];
  const s = SOURCES[source].seed;
  const n = source === 'leogeo' ? 0 : 4;
  const out = [];
  for (let k = 0; k < n; k += 1) {
    const a = ((day * 37 + k * 83 + s * 17 + (region === 'arctic' ? 0 : 29)) % 180) * (Math.PI / 180);
    out.push({ angle: a, offset: (((day * 13 + k * 29 + s) % 40) - 20) / 100, width: 0.2 });
  }
  return out;
}
export const inSwath = (sw, x, y) => {
  // x, y in -0.5…0.5 around the centre of the map.
  if (!sw.length) return true; // LEO-GEO is a composite ring, handled by the caller
  return sw.some((b) => Math.abs(-Math.sin(b.angle) * x + Math.cos(b.angle) * y - b.offset) < b.width / 2);
};
export function wind(p, day, source) {
  const s = SOURCES[source].seed;
  const t = day * 0.5;
  // A smooth flow: direction and speed from separate noise fields.
  const dir = Math.PI * 2 * (0.5 + 0.9 * sn(p, 1.6, t, 51 + s * 0.01));
  const speed = Math.max(2, 9 + 26 * Math.abs(fbm(p, 1.1, t, 57)));
  const lev = sn(p, 3.2, t, 61 + s * 0.01);
  const level = lev > 0.12 ? 0 : lev < -0.12 ? 2 : 1; // high, mid, low
  return { dir, speed, level };
}
export const cloud = (p, day) => clamp01(0.5 + 0.9 * fbm(p, 3.2, day * 0.7, 67));

// Ice drift: a slow, smooth flow, in cm/s. In the Arctic it heads across the pole for Fram Strait
// (between Greenland and Svalbard), with a clockwise gyre in the Beaufort Sea; around Antarctica it
// runs west along the coast. The map works out the direction on screen (it knows where Fram Strait
// and the gyre are); this gives the speed, how much the gyre turns it, and a little wander.
export function drift(p, lon, lat, day, region) {
  const t = day * 0.3;
  const gyre = region === 'arctic' ? lonWeight(lon, -150, 35, 30) * clamp01((84 - lat) / 6) : 0;
  const wobble = 0.55 * sn(p, 2.4, t, 71);
  const speed = Math.max(0.5, 7 + 9 * fbm(p, 1.8, t, 79) + 6 * clamp01(1 - Math.abs(Math.abs(lat) - 72) / 10));
  return { speed, gyre, wobble, level: speed < 5 ? 0 : speed < 15 ? 1 : 2 };
}

// A pretend 1991–2020 median for the headline comparison (sea ice extent only), per region and day.
export function median(product, region, day) {
  if (product !== 'sic') return null;
  return region === 'arctic' ? 10.75 + 0.047 * day : 16.9 - 0.06 * day;
}
