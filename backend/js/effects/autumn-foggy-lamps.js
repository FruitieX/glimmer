export const meta = {
  name: "Autumn foggy lamps",
  description: "Street lamps glowing through slow banks of November fog that drift past and thin out again.",
  category: "Seasonal",
  season: "Autumn",
  colors: [
    { id: "lamp", label: "Lamps", default: "#ff9a30" },
    { id: "fog", label: "Fog", default: "#506080" },
    { id: "night", label: "Night", default: "#060a1a" },
  ],
  params: {
    speed: { type: "number", label: "Fog drift", min: 0.1, max: 3, step: 0.01, default: 1 },
    fog: { type: "number", label: "Fog", min: 0, max: 1, step: 0.01, default: 0.6 },
    lamps: { type: "number", label: "Lamps", min: 1, max: 6, step: 1, default: 2 },
  },
  looks: [
    { name: "Sodium", params: { fog: 0.75 }, colors: ["#ff7a00", "#604030", "#0a0604"] },
    { name: "Moonlit", params: { lamps: 1, fog: 0.5 }, colors: ["#e0ecff", "#4060a0", "#02040e"] },
    { name: "Harbour", params: { lamps: 4, speed: 0.6 }, colors: ["#ffc060", "#307080", "#020a10"] },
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
  const s = { wide, a: new Float32Array(n), h: new Float32Array(n), reps: wide ? Math.max(1, n / 60) : 1, gx: Math.max(wide ? sm.su : sm.sx, 1e-3), gy: Math.max(sm.sy, 1e-3) };
  for (let i = 0; i < n; i++) {
    s.a[i] = wide ? u[i] : x[i];
    s.h[i] = wide ? 0.5 : y[i];
  }
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const lamp = colors[0] || [1, 0.6, 0.19];
  const fogC = colors[1] || [0.31, 0.38, 0.5];
  const night = colors[2] || [0.02, 0.04, 0.1];
  const p = (t * params.speed) / PERIOD;
  const nl = params.lamps;
  for (let i = 0; i < n; i++) {
    const a = s.a[i], h = s.h[i];
    // Fog: wide soft banks drifting sideways around a loop.
    const ang = TAU * (a - p);
    const r1 = 0.35 * s.reps;
    const f = noise(Math.cos(ang) * r1, Math.sin(ang) * r1, h * 2.5 + 1.3) + 0.5 * noise(Math.cos(ang * 2) * r1 * 1.5, Math.sin(ang * 2) * r1 * 1.5, h * 4 + 7.2);
    const dens = params.fog * clamp(0.45 + 0.7 * f);
    // Lamps at staggered heights; their halos grow in the fog. Distances
    // in LEDs.
    let lk = 0;
    for (let l = 0; l < nl; l++) {
      const lx = (l + 0.5) / nl;
      const ly = 0.72 - 0.3 * hash(l, 4);
      const dx = (a - lx) / s.gx;
      const dy = s.wide ? 0 : (h - ly) / s.gy;
      const d2 = dx * dx + dy * dy;
      const core = Math.exp(-d2 * 0.8);
      const halo = Math.exp(-d2 / (2 + dens * 10)) * (0.3 + 0.6 * dens);
      // The pool of light on the ground below.
      const pool = s.wide ? 0 : Math.exp(-dx * dx * 0.15) * smoothstep(0.25, 0, h) * 0.3;
      lk += core * 0.9 + halo * 0.6 + pool;
    }
    lk = Math.min(lk, 1.3);
    const o = i * 3;
    out[o] = night[0] + fogC[0] * dens * 0.5 + lamp[0] * lk * (1 - dens * 0.25);
    out[o + 1] = night[1] + fogC[1] * dens * 0.5 + lamp[1] * lk * (1 - dens * 0.25);
    out[o + 2] = night[2] + fogC[2] * dens * 0.5 + lamp[2] * lk * (1 - dens * 0.25);
  }
}
