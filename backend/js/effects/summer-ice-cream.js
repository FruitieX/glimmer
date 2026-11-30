export const meta = {
  name: "Summer ice cream",
  description: "Scoops of strawberry, pistachio, mango and blueberry slowly swirling together like melting ice cream.",
  category: "Seasonal",
  season: "Summer",
  colors: [
    { id: "a", label: "Flavour 1", default: "#ff3070" },
    { id: "b", label: "Flavour 2", default: "#70e040" },
    { id: "c", label: "Flavour 3", default: "#ffb020" },
    { id: "d", label: "Flavour 4", default: "#6040ff" },
  ],
  params: {
    speed: { type: "number", label: "Speed", min: 0.1, max: 3, step: 0.01, default: 1 },
    swirl: { type: "number", label: "Swirl", min: 0, max: 2, step: 0.01, default: 1 },
    size: { type: "number", label: "Scoop size", min: 0.5, max: 2, step: 0.01, default: 1 },
  },
  looks: [
    { name: "Sorbet", params: { swirl: 1.5 }, colors: ["#ff2040", "#ff8000", "#ffe020", "#ff40c0"] },
    { name: "Mint choc", params: { size: 1.4 }, colors: ["#30ffb0", "#80ffe0", "#ff9040", "#20c080"] },
    { name: "Berries", params: { speed: 0.6 }, colors: ["#ff1060", "#a020ff", "#4040ff", "#ff40a0"] },
  ],
};

const PERIOD = 40;

export function loop(params) {
  return PERIOD / params.speed;
}

export function setup(ctx) {
  const { n, x, y, u, aspect } = ctx;
  const wide = aspect > 2.5;
  const s = { a: new Float32Array(n), b: new Float32Array(n) };
  const k = wide ? Math.max(1.5, n / 60) : 1.3;
  for (let i = 0; i < n; i++) {
    s.a[i] = (wide ? u[i] : x[i] * Math.min(aspect, 1)) * k;
    s.b[i] = wide ? 0.4 : y[i] * 1.5;
  }
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const cs = [colors[0] || [1, 0.19, 0.44], colors[1] || [0.44, 0.88, 0.25], colors[2] || [1, 0.69, 0.13], colors[3] || [0.38, 0.25, 1]];
  const p = (t * params.speed) / PERIOD;
  const cx = Math.cos(TAU * p), cy = Math.sin(TAU * p);
  const sw = params.swirl;
  const sz = 1 / params.size;
  for (let i = 0; i < n; i++) {
    const a = s.a[i] * sz, b = s.b[i] * sz;
    // Domain-warped noise: the flavours fold into one another.
    const w1 = noise(a + cx * 0.6, b + cy * 0.6, 1.1);
    const w2 = noise(a - cy * 0.5, b + cx * 0.5, 4.4);
    const v = noise(a + w1 * sw * 0.8, b + w2 * sw * 0.8, 7.7 + cx * 0.3);
    const q = fract(v * 0.7 + 0.5 + w1 * 0.1) * 4;
    const j = Math.floor(q);
    const f = q - j;
    // Mostly solid scoops, with short creamy blends between them.
    const m = smoothstep(0.7, 1, f);
    const c0 = cs[j % 4], c1 = cs[(j + 1) % 4];
    // A little light on the folds, as if glossy.
    const gloss = 0.85 + 0.15 * smoothstep(0.2, 0.6, w2);
    const o = i * 3;
    out[o] = (c0[0] + (c1[0] - c0[0]) * m) * gloss;
    out[o + 1] = (c0[1] + (c1[1] - c0[1]) * m) * gloss;
    out[o + 2] = (c0[2] + (c1[2] - c0[2]) * m) * gloss;
  }
}
