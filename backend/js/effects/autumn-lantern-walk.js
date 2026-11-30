export const meta = {
  name: "Autumn lantern walk",
  description: "Paper lanterns bobbing gently as they're carried along a dark autumn path.",
  category: "Seasonal",
  season: "Autumn",
  colors: [
    { id: "a", label: "Lanterns 1", default: "#ff8a20" },
    { id: "b", label: "Lanterns 2", default: "#ff3a10" },
    { id: "c", label: "Lanterns 3", default: "#ffc840" },
    { id: "night", label: "Night", default: "#0a0618" },
  ],
  params: {
    count: { type: "number", label: "Lanterns", min: 1, max: 10, step: 1, default: 3 },
    speed: { type: "number", label: "Walking speed", min: 0.1, max: 3, step: 0.01, default: 1 },
    size: { type: "number", label: "Size", min: 0.5, max: 3, step: 0.01, default: 1 },
  },
  looks: [
    { name: "Festival", params: { count: 6, size: 0.8 }, colors: ["#ff2040", "#ffa020", "#ff40a0", "#08040e"] },
    { name: "Candlelit", params: { speed: 0.5 }, colors: ["#ffb060", "#ff8030", "#ffd890", "#060302"] },
    { name: "Moon", params: { count: 1, size: 2 }, colors: ["#fff0c0", "#ffd060", "#e0f0ff", "#02041a"] },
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
  const night = colors[3] || [0.04, 0.02, 0.09];
  const p = (t * params.speed) / PERIOD;
  for (let i = 0; i < n; i++) {
    const k = s.wide ? 0.6 : 0.4 + 0.6 * s.py[i];
    out[i * 3] = night[0] * k;
    out[i * 3 + 1] = night[1] * k;
    out[i * 3 + 2] = night[2] * k;
  }
  const size = params.size;
  const cnt = params.count;
  for (let l = 0; l < cnt; l++) {
    // Evenly spaced along the path, walking slowly across and around.
    const laps = 2;
    const lx = fract(l / cnt + p * laps + 0.04 * hash(l, 1));
    const bob = Math.sin(TAU * (p * 60 + hash(l, 2)));
    const ly = 0.25 + 0.5 * ((l * 0.618 + hash(l, 3) * 0.2) % 1) + 0.03 * bob;
    const sway = 0.15 * Math.sin(TAU * (p * 30 + hash(l, 4)));
    const fl = 0.88 + 0.08 * Math.sin(TAU * (p * 420 + hash(l, 5))) + 0.04 * Math.sin(TAU * (p * 1020 + hash(l, 6)));
    const col = colors[l % 3] || [1, 0.54, 0.13];
    for (let i = 0; i < n; i++) {
      let dxn = s.px[i] - lx;
      dxn -= Math.round(dxn);
      const dx = dxn / s.gx + sway;
      if (dx > 5 * size || dx < -5 * size) continue;
      const dy = s.wide ? 0 : (s.py[i] - ly) / s.gy;
      // A round paper body, taller than wide, with a soft halo.
      const e = (dx * dx) / (size * size * 0.8) + (dy * dy) / (size * size * 1.3);
      const body = Math.exp(-e * 1.2);
      const halo = Math.exp(-e * 0.18) * 0.18;
      const k = (body + halo) * fl;
      const hot = body * body * 0.3;
      const o = i * 3;
      out[o] += col[0] * k + hot * (1 - col[0]);
      out[o + 1] += col[1] * k + hot * (1 - col[1]) * 0.6;
      out[o + 2] += col[2] * k + hot * (1 - col[2]) * 0.2;
    }
  }
}
