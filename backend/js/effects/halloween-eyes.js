export const meta = {
  name: "Halloween eyes in the dark",
  description: "Pairs of glowing eyes open in the darkness, blink, glance around and vanish again.",
  category: "Seasonal",
  season: "Halloween",
  colors: [
    { id: "a", label: "Eyes 1", default: "#ff8a00" },
    { id: "b", label: "Eyes 2", default: "#60ff20" },
    { id: "c", label: "Eyes 3", default: "#ff1010" },
    { id: "dark", label: "Darkness", default: "#08020e" },
  ],
  params: {
    count: { type: "number", label: "Eyes", min: 1, max: 10, step: 1, default: 4 },
    speed: { type: "number", label: "Speed", min: 0.1, max: 3, step: 0.01, default: 1 },
    gap: { type: "number", label: "Eye spacing", min: 2, max: 4, step: 1, unit: "LEDs", default: 2 },
  },
  looks: [
    { name: "Cats", params: { count: 3 }, colors: ["#ffe020", "#80ff40", "#ffc000", "#02020a"] },
    { name: "Wolves", params: { count: 6, gap: 3 }, colors: ["#ffd060", "#ff9020", "#ffffff", "#040208"] },
    { name: "Demons", params: { speed: 1.6 }, colors: ["#ff0000", "#ff3000", "#ff00a0", "#0a0000"] },
  ],
};

const PERIOD = 40;

export function loop(params) {
  return PERIOD / params.speed;
}

export function setup(ctx) {
  const { n, x, y, u, aspect } = ctx;
  const wide = aspect > 2.5;
  const sm = sampler(ctx);
  // Positions in LEDs.
  const s = { wide, lx: new Float32Array(n), ly: new Float32Array(n), w: 0, h: 0 };
  const gx = Math.max(wide ? sm.su : sm.sx, 1e-3), gy = Math.max(sm.sy, 1e-3);
  for (let i = 0; i < n; i++) {
    s.lx[i] = (wide ? u[i] : x[i]) / gx;
    s.ly[i] = wide ? 0 : y[i] / gy;
    s.w = Math.max(s.w, s.lx[i]);
    s.h = Math.max(s.h, s.ly[i]);
  }
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const dark = colors[3] || [0.03, 0.01, 0.05];
  const p = (t * params.speed) / PERIOD;
  for (let i = 0; i < n; i++) {
    out[i * 3] = dark[0];
    out[i * 3 + 1] = dark[1];
    out[i * 3 + 2] = dark[2];
  }
  const gap = params.gap;
  for (let e = 0; e < params.count; e++) {
    // Each pair appears a few times a loop, somewhere new each time.
    const visits = 3 + Math.floor(hash(e, 1) * 3);
    const q = p * visits + hash(e, 2);
    const visit = Math.floor(q);
    const f = q - visit;
    const life = 0.55;
    if (f > life) continue;
    const id = e * 97 + (((visit % visits) + visits) % visits);
    const fade = smoothstep(0, 0.08, f) * smoothstep(life, life - 0.08, f);
    // Blinks: quick closings at two moments in each visit.
    const b1 = Math.abs(f - (0.15 + 0.1 * hash(id, 3)));
    const b2 = Math.abs(f - (0.35 + 0.1 * hash(id, 4)));
    const open = Math.min(smoothstep(0, 0.015, b1), smoothstep(0, 0.015, b2));
    // A glance to one side halfway through.
    const look = smoothstep(0.22, 0.28, f) * smoothstep(0.45, 0.4, f) * (hash(id, 5) < 0.5 ? -0.6 : 0.6);
    const cx = 1 + hash(id, 6) * Math.max(0, s.w - gap - 2) + look;
    const cy = s.wide ? 0 : 2 + hash(id, 7) * Math.max(0, s.h - 4);
    const col = colors[Math.floor(hash(id, 8) * 3)] || [1, 0.5, 0];
    const k0 = fade * open;
    if (k0 <= 0) continue;
    for (let i = 0; i < n; i++) {
      const dy = s.ly[i] - cy;
      if (dy > 2 || dy < -2) continue;
      for (let side = 0; side < 2; side++) {
        const dx = s.lx[i] - (cx + side * gap);
        if (dx > 2 || dx < -2) continue;
        // Slightly wider than tall; squashed as the eye closes.
        const d2 = dx * dx * 1.4 + (dy * dy) / Math.max(0.05, open * open) * 1.6;
        const k = Math.exp(-d2 * 1.6) * k0;
        const o = i * 3;
        out[o] += (col[0] - out[o]) * k;
        out[o + 1] += (col[1] - out[o + 1]) * k;
        out[o + 2] += (col[2] - out[o + 2]) * k;
      }
    }
  }
}
