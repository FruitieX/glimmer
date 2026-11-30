export const meta = {
  name: "Halloween toxic ooze",
  description: "Glowing slime dripping slowly down from the top and bubbling in a pool below.",
  category: "Seasonal",
  season: "Halloween",
  colors: [
    { id: "slime", label: "Slime", default: "#50ff10" },
    { id: "glow", label: "Glow", default: "#a020ff" },
    { id: "dark", label: "Dark", default: "#06020c" },
  ],
  params: {
    speed: { type: "number", label: "Speed", min: 0.1, max: 3, step: 0.01, default: 1 },
    drips: { type: "number", label: "Drips", min: 0, max: 1, step: 0.01, default: 0.5 },
    pool: { type: "number", label: "Pool depth", min: 0, max: 0.5, step: 0.01, default: 0.2 },
  },
  looks: [
    { name: "Radioactive", params: { drips: 0.8 }, colors: ["#c0ff00", "#20ff80", "#020600"] },
    { name: "Witch brew", params: { pool: 0.35 }, colors: ["#c020ff", "#ff2080", "#06000c"] },
    { name: "Blood", params: { speed: 0.6, drips: 0.7 }, colors: ["#ff0a00", "#800020", "#060000"] },
  ],
};

const PERIOD = 30;

export function loop(params) {
  return PERIOD / params.speed;
}

export function setup(ctx) {
  const { n, x, y, u, aspect } = ctx;
  const wide = aspect > 2.5;
  const sm = sampler(ctx);
  const gx = Math.max(wide ? sm.su : sm.sx, 1e-3);
  const s = { wide, col: new Int32Array(n), h: new Float32Array(n), a: new Float32Array(n), cx: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    const a = wide ? u[i] : x[i];
    s.a[i] = a * (wide ? Math.max(2, n / 30) : 3);
    s.h[i] = wide ? 0.5 : y[i];
    // Drips run down columns about two LEDs apart.
    const c = a / gx / 2;
    s.col[i] = Math.round(c);
    s.cx[i] = c - Math.round(c);
  }
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const slime = colors[0] || [0.31, 1, 0.06];
  const glow = colors[1] || [0.63, 0.13, 1];
  const dark = colors[2] || [0.02, 0.01, 0.05];
  const p = (t * params.speed) / PERIOD;
  const pool = params.pool;
  for (let i = 0; i < n; i++) {
    const h = s.h[i];
    let k = 0;
    if (s.wide) {
      // Along a string: slow blobs of slime oozing to and fro.
      const ang = TAU * (s.a[i] / Math.max(2, s.a.length / 30) - p);
      const v = noise(Math.cos(ang) * 1.2, Math.sin(ang) * 1.2, 3.3);
      k = smoothstep(-0.05, 0.3, v);
    } else {
      // A ragged ooze along the top edge.
      const lip = 0.88 + 0.06 * noise(s.a[i] * 1.5, Math.cos(TAU * p) * 0.4, Math.sin(TAU * p) * 0.4);
      k = smoothstep(lip - 0.03, lip + 0.03, h);
      // Drips: each column grows a drip that stretches down, then falls.
      const c = s.col[i];
      if (hash(c, 1) < params.drips) {
        const ph = fract(p * (1 + Math.floor(hash(c, 2) * 3)) + hash(c, 3));
        const len = ph < 0.8 ? (ph / 0.8) * 0.45 : 0.45;
        const tip = lip - len;
        const fall = ph < 0.8 ? 0 : (ph - 0.8) / 0.2;
        // The stretching string of slime, thin, with a fat tip.
        const wdt = Math.abs(s.cx[i]);
        if (ph < 0.8) {
          const str = smoothstep(0.35, 0.15, wdt) * smoothstep(tip - 0.02, tip + 0.04, h) * (h < lip ? 1 : 0);
          const blob = Math.exp(-((h - tip) * (h - tip)) / 0.002) * smoothstep(0.55, 0.2, wdt);
          k = Math.max(k, Math.max(str * 0.8, blob));
        } else {
          // The tip drops to the pool.
          const y0 = tip - fall * fall * (tip - pool);
          const blob = Math.exp(-((h - y0) * (h - y0)) / 0.002) * smoothstep(0.55, 0.2, wdt);
          k = Math.max(k, blob);
        }
      }
      // The pool, bubbling.
      if (pool > 0) {
        const surf = pool + 0.03 * noise(s.a[i] * 2, p * 0 + Math.cos(TAU * p * 2) * 0.5, Math.sin(TAU * p * 2) * 0.5);
        const pk = smoothstep(surf + 0.03, surf - 0.03, h);
        k = Math.max(k, pk * 0.85);
      }
    }
    // Bubbles glowing up inside the slime.
    const bub = noise(s.a[i] * 2.5, h * 6 + Math.cos(TAU * p * 3) * 0.6, Math.sin(TAU * p * 3) * 0.6);
    const g = smoothstep(0.25, 0.6, bub) * k;
    const o = i * 3;
    out[o] = dark[0] + glow[0] * 0.12 + (slime[0] - dark[0]) * k * (0.75 + 0.25 * bub) + glow[0] * g * 0.5;
    out[o + 1] = dark[1] + glow[1] * 0.12 + (slime[1] - dark[1]) * k * (0.75 + 0.25 * bub) + glow[1] * g * 0.5;
    out[o + 2] = dark[2] + glow[2] * 0.12 + (slime[2] - dark[2]) * k * (0.75 + 0.25 * bub) + glow[2] * g * 0.5;
  }
}
