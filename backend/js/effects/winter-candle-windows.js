export const meta = {
  name: "Winter candlelit windows",
  description: "Warm candles flickering in the windows of a snowy village on a cold blue evening.",
  category: "Seasonal",
  season: "Winter",
  colors: [
    { id: "flame", label: "Candles", default: "#ffa040" },
    { id: "night", label: "Evening", default: "#0a1650" },
  ],
  params: {
    candles: { type: "number", label: "Candles", min: 0.1, max: 1, step: 0.01, default: 0.5 },
    flicker: { type: "number", label: "Flicker", min: 0, max: 1, step: 0.01, default: 0.5 },
    size: { type: "number", label: "Glow size", min: 0.5, max: 3, step: 0.01, default: 1.3 },
  },
  looks: [
    { name: "Many", params: { candles: 0.8, size: 1 }, colors: ["#ffb050", "#081040"] },
    { name: "Still", params: { flicker: 0.12, size: 1.5 }, colors: ["#ff9030", "#060a30"] },
    { name: "Lanterns", params: { candles: 0.3, size: 2.2 }, colors: ["#ff7a20", "#101860"] },
    { name: "Moonlit", params: { flicker: 0.3 }, colors: ["#fff0d0", "#1a2a90"] },
  ],
};

const PERIOD = 120;

export function loop() {
  return PERIOD;
}

const NEAR = 3;

export function setup(ctx) {
  const { n, x, y, u, aspect } = ctx;
  const wide = aspect > 2.5;
  // Candles sit in a coarse grid of "windows", a little off centre; each LED
  // knows its nearest few and how many LEDs away they are.
  const sm = sampler(ctx);
  const gx = Math.max(wide ? sm.su : sm.sx, 1e-3), gy = Math.max(sm.sy, 1e-3);
  const cols = wide ? Math.max(8, Math.round(n / 6)) : 4;
  const rows = wide ? 1 : 6;
  const cx = [], cy = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const id = r * cols + c;
      cx.push((c + 0.25 + 0.5 * hash(id, 1)) / cols);
      cy.push(wide ? 0.5 : (r + 0.25 + 0.5 * hash(id, 2)) / rows);
    }
  const s = { near: new Int32Array(n * NEAR), d: new Float32Array(n * NEAR).fill(99), sky: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    const px = wide ? u[i] : tile(x[i]), py = wide ? 0.5 : tile(y[i]);
    for (let c = 0; c < cx.length; c++) {
      const d = Math.hypot((px - cx[c]) / gx, (py - cy[c]) / gy);
      // Keep the nearest few, sorted.
      let k = NEAR - 1;
      if (d >= s.d[i * NEAR + k]) continue;
      while (k > 0 && s.d[i * NEAR + k - 1] > d) {
        s.d[i * NEAR + k] = s.d[i * NEAR + k - 1];
        s.near[i * NEAR + k] = s.near[i * NEAR + k - 1];
        k--;
      }
      s.d[i * NEAR + k] = d;
      s.near[i * NEAR + k] = c;
    }
    s.sky[i] = wide ? 0.6 + 0.4 * noise(u[i] * 4, 2.2) : 0.45 + 0.55 * y[i];
  }
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const flame = colors[0] || [1, 0.63, 0.25];
  const night = colors[1] || [0.04, 0.09, 0.31];
  const p = t / PERIOD;
  const fl = params.flicker;
  const size = params.size;
  for (let i = 0; i < n; i++) {
    let r = night[0] * s.sky[i] * 0.5, g = night[1] * s.sky[i] * 0.5, b = night[2] * s.sky[i] * 0.5;
    let k = 0;
    for (let j = 0; j < NEAR; j++) {
      const c = s.near[i * NEAR + j];
      const d = s.d[i * NEAR + j] / size;
      if (d > 2.5) continue;
      // Each window is lit for its share of the loop, and slowly goes dark
      // and lights up again at its own time.
      let on = 1;
      if (params.candles < 0.97) {
        const ph = fract(hash(c, 5) + p);
        on = smoothstep(0, 0.03, ph) * smoothstep(params.candles, params.candles - 0.03, ph);
        if (on <= 0) continue;
      }
      // Flicker: a few slow and quick wobbles, whole numbers per loop.
      const a = TAU * (p + hash(c, 6));
      const w =
        Math.sin(a * (20 + Math.floor(hash(c, 7) * 16))) * 0.5 +
        Math.sin(a * (70 + Math.floor(hash(c, 8) * 36))) * 0.3 +
        Math.sin(a * (170 + Math.floor(hash(c, 9) * 80))) * 0.2;
      const lvl = 0.8 + 0.2 * hash(c, 10) - fl * 0.35 * (0.5 + 0.5 * w);
      k += Math.exp(-d * d * 2.2) * lvl * on;
    }
    if (k > 0) {
      k = Math.min(k, 1.2);
      // The core runs a little whiter, the halo redder.
      const hot = k * k;
      r += flame[0] * k + (1 - flame[0]) * hot * 0.25;
      g += flame[1] * k * (0.75 + 0.25 * k) + (1 - flame[1]) * hot * 0.15;
      b += flame[2] * hot + (1 - flame[2]) * hot * 0.05;
    }
    const o = i * 3;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
  }
}
