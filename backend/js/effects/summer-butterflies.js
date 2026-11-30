export const meta = {
  name: "Summer butterflies",
  description: "Colourful butterflies fluttering lazily over a sunny meadow, wings flashing as they beat.",
  category: "Seasonal",
  season: "Summer",
  colors: [
    { id: "a", label: "Butterflies 1", default: "#ffb000" },
    { id: "b", label: "Butterflies 2", default: "#40a0ff" },
    { id: "c", label: "Butterflies 3", default: "#ff40c0" },
    { id: "meadow", label: "Meadow", default: "#0a3a0a" },
  ],
  params: {
    count: { type: "number", label: "Butterflies", min: 1, max: 16, step: 1, default: 6 },
    speed: { type: "number", label: "Speed", min: 0.1, max: 3, step: 0.01, default: 1 },
    size: { type: "number", label: "Size", min: 0.5, max: 3, step: 0.01, default: 1.3 },
  },
  looks: [
    { name: "Brimstone", params: { count: 8 }, colors: ["#ffe020", "#fff060", "#ffa000", "#062a08"] },
    { name: "Blues", params: { size: 1 }, colors: ["#3080ff", "#60d0ff", "#a060ff", "#04200c"] },
    { name: "Swarm", params: { count: 14, speed: 1.5, size: 0.9 }, colors: ["#ff8000", "#ff3080", "#ffe040", "#0a3010"] },
  ],
};

const PERIOD = 60;

export function loop(params) {
  return PERIOD / params.speed;
}

export function setup(ctx) {
  const { n, x, y, u, aspect } = ctx;
  const wide = aspect > 2.5;
  const sm = sampler(ctx);
  const s = { wide, px: new Float32Array(n), py: new Float32Array(n), gx: Math.max(wide ? sm.su : sm.sx, 1e-3), gy: Math.max(sm.sy, 1e-3) };
  for (let i = 0; i < n; i++) {
    s.px[i] = wide ? u[i] : x[i];
    s.py[i] = wide ? 0.5 : y[i];
  }
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const meadow = colors[3] || [0.04, 0.23, 0.04];
  const p = (t * params.speed) / PERIOD;
  for (let i = 0; i < n; i++) {
    const k = s.wide ? 0.5 : 0.25 + 0.6 * (1 - s.py[i]);
    out[i * 3] = meadow[0] * k;
    out[i * 3 + 1] = meadow[1] * k;
    out[i * 3 + 2] = meadow[2] * k;
  }
  const size = params.size;
  for (let f = 0; f < params.count; f++) {
    // A wandering path: sums of slow loops, whole numbers per cycle.
    const a = TAU * p;
    const h1 = hash(f, 1), h2 = hash(f, 2), h3 = hash(f, 3), h4 = hash(f, 4);
    let bx = 0.5 + 0.3 * Math.sin(a * (1 + Math.floor(h1 * 3)) + h2 * TAU) + 0.15 * Math.sin(a * (4 + Math.floor(h3 * 4)) + h4 * TAU);
    let by = 0.5 + 0.28 * Math.cos(a * (2 + Math.floor(h2 * 2)) + h1 * TAU) + 0.12 * Math.sin(a * (5 + Math.floor(h4 * 3)) + h3 * TAU);
    if (s.wide) bx = fract(h1 + p * (1 + Math.floor(h3 * 2)) * (h2 < 0.5 ? 1 : -1) + 0.05 * Math.sin(a * 7 + h4 * TAU));
    // Wings beat a few times a second: wide and bright, then edge-on.
    const beat = Math.abs(Math.sin(a * (180 + Math.floor(h3 * 60))));
    const col = colors[f % 3] || [1, 0.7, 0];
    const wx = (0.45 + 0.75 * beat) * size, wy = 0.8 * size;
    const lum = 0.55 + 0.45 * beat;
    for (let i = 0; i < n; i++) {
      let dx = (s.px[i] - bx) / s.gx;
      if (s.wide) dx -= Math.round((s.px[i] - bx)) / s.gx;
      if (dx > 4 * size || dx < -4 * size) continue;
      const dy = s.wide ? 0 : (s.py[i] - by) / s.gy;
      const e = (dx * dx) / (wx * wx) + (dy * dy) / (wy * wy);
      if (e > 6) continue;
      const kk = Math.exp(-e) * lum;
      const o = i * 3;
      out[o] += (col[0] - out[o]) * kk;
      out[o + 1] += (col[1] - out[o + 1]) * kk;
      out[o + 2] += (col[2] - out[o + 2]) * kk;
    }
  }
}
