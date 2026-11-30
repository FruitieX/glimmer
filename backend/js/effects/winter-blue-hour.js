export const meta = {
  name: "Winter blue hour",
  description: "The deep blue twilight of a northern winter afternoon: an indigo sky over a faint rose glow on the horizon, and snow catching the last light.",
  category: "Seasonal",
  season: "Winter",
  colors: [
    { id: "sky", label: "Sky", default: "#1028a0" },
    { id: "glow", label: "Horizon glow", default: "#ff4a7a" },
    { id: "snow", label: "Snow", default: "#a8c4ff" },
  ],
  params: {
    speed: { type: "number", label: "Speed", min: 0.1, max: 3, step: 0.01, default: 1 },
    glow: { type: "number", label: "Horizon glow", min: 0, max: 1, step: 0.01, default: 0.6 },
    glints: { type: "number", label: "Glints", min: 0, max: 1, step: 0.01, default: 0.4 },
  },
  looks: [
    { name: "Kaamos", params: { glow: 0.3, glints: 0.25 }, colors: ["#081a80", "#a03aff", "#7a9aff"] },
    { name: "Golden", params: { glow: 0.85 }, colors: ["#1a30b0", "#ff8a20", "#ffd8a0"] },
    { name: "Frosty", params: { speed: 1.8, glints: 0.8 }, colors: ["#0a40c0", "#40c0ff", "#e0f0ff"] },
  ],
};

const PERIOD = 60;
const SLOTS = 48;

export function loop(params) {
  return PERIOD / params.speed;
}

export function setup(ctx) {
  const { n, x, y, u, aspect } = ctx;
  const wide = aspect > 2.5;
  const s = { h: new Float32Array(n), ground: new Float32Array(n), off: new Float32Array(n), px: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    if (wide) {
      // Along a string: rolling hills of snow, sky between them.
      const v = u[i] * Math.max(1, n / 100);
      s.h[i] = 0.3 + 0.5 * noise(v * 2.3, 1.3);
      s.ground[i] = smoothstep(0.42, 0.3, s.h[i]);
      s.px[i] = v;
    } else {
      const line = 0.2 + 0.06 * noise(x[i] * 2.5, 4.1);
      s.h[i] = (y[i] - line) / (1 - line);
      s.ground[i] = smoothstep(0.02, -0.08, y[i] - line);
      s.px[i] = x[i];
    }
    s.off[i] = hash(i, 3) * SLOTS;
  }
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const sky = colors[0] || [0.06, 0.16, 0.63];
  const glow = colors[1] || [1, 0.29, 0.48];
  const snow = colors[2] || [0.66, 0.77, 1];
  const p = (t * params.speed) / PERIOD;
  const breath = 0.7 + 0.3 * Math.sin(TAU * p);
  const cx = Math.cos(TAU * p) * 0.6, cy = Math.sin(TAU * p) * 0.6;
  const thr = params.glints * 0.1;
  for (let i = 0; i < n; i++) {
    const h = clamp(s.h[i]);
    // The glow hugs the horizon and wanders a little along it.
    const wander = 0.75 + 0.25 * noise(s.px[i] * 2 + cx, cy, 2.7);
    const g = params.glow * breath * wander * Math.pow(1 - h, 2.5);
    const k = 0.18 + 0.5 * h;
    let r = sky[0] * k + glow[0] * g;
    let gg = sky[1] * k + glow[1] * g;
    let b = sky[2] * k + glow[2] * g;
    const gr = s.ground[i];
    if (gr > 0) {
      // Snow: lit faintly by the sky and a little more by the glow.
      const lit = 0.22 + 0.25 * params.glow * breath;
      r += (snow[0] * lit + glow[0] * g * 0.2 - r) * gr;
      gg += (snow[1] * lit + glow[1] * g * 0.2 - gg) * gr;
      b += (snow[2] * lit + glow[2] * g * 0.2 - b) * gr;
    }
    // Glints in the snow, and the first faint stars high up.
    const q = p * SLOTS + s.off[i];
    const slot = Math.floor(q);
    const where = gr > 0.5 ? 1 : h > 0.6 ? 0.5 : 0;
    if (where > 0 && hash(i * 131 + (slot % SLOTS), 9) < thr * where) {
      const f = q - slot;
      const e = (f < 0.2 ? f / 0.2 : Math.exp(-(f - 0.2) * 5)) * (gr > 0.5 ? 0.9 : 0.45);
      r += (snow[0] * 0.6 + 0.4 - r) * e;
      gg += (snow[1] * 0.6 + 0.4 - gg) * e;
      b += (snow[2] * 0.6 + 0.4 - b) * e;
    }
    const o = i * 3;
    out[o] = r;
    out[o + 1] = gg;
    out[o + 2] = b;
  }
}
