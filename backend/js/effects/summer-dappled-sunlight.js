export const meta = {
  name: "Summer dappled sunlight",
  description: "Warm sunlight dancing through the leaves of a big tree onto the cool shade beneath.",
  category: "Seasonal",
  season: "Summer",
  colors: [
    { id: "sun", label: "Sunlight", default: "#ffd060" },
    { id: "leaf", label: "Leaf light", default: "#60c020" },
    { id: "shade", label: "Shade", default: "#062a14" },
  ],
  params: {
    speed: { type: "number", label: "Breeze", min: 0.1, max: 3, step: 0.01, default: 1 },
    sun: { type: "number", label: "Sunlight", min: 0, max: 1, step: 0.01, default: 0.55 },
    size: { type: "number", label: "Spot size", min: 0.5, max: 2, step: 0.01, default: 1 },
  },
  looks: [
    { name: "Golden hour", params: { sun: 0.7 }, colors: ["#ff9020", "#c08010", "#200a04"] },
    { name: "Forest", params: { sun: 0.35, size: 0.7 }, colors: ["#e0ff80", "#20a020", "#02200a"] },
    { name: "Under water", params: { speed: 0.6, size: 1.4 }, colors: ["#80fff0", "#2080c0", "#021a30"] },
  ],
};

const PERIOD = 30;

export function loop(params) {
  return PERIOD / params.speed;
}

export function setup(ctx) {
  const { n, x, y, u, aspect } = ctx;
  const wide = aspect > 2.5;
  const s = { a: new Float32Array(n), b: new Float32Array(n) };
  const k = wide ? Math.max(2, n / 35) : 2;
  for (let i = 0; i < n; i++) {
    s.a[i] = (wide ? u[i] : x[i] * Math.min(aspect, 1)) * k;
    s.b[i] = wide ? 0.5 : y[i] * 2.2;
  }
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const sun = colors[0] || [1, 0.82, 0.38];
  const leaf = colors[1] || [0.38, 0.75, 0.13];
  const shade = colors[2] || [0.02, 0.16, 0.08];
  const p = (t * params.speed) / PERIOD;
  const c1 = Math.cos(TAU * p), s1 = Math.sin(TAU * p);
  const c4 = Math.cos(TAU * p * 4), s4 = Math.sin(TAU * p * 4);
  const sz = 1 / params.size;
  const thr = 0.35 - params.sun * 0.45;
  for (let i = 0; i < n; i++) {
    const a = s.a[i] * sz, b = s.b[i] * sz;
    // Branches sway slowly; leaves flicker the light on and off quickly.
    const big = noise(a * 0.6 + c1 * 0.5, b * 0.6 + s1 * 0.5, 2.2);
    const small = noise(a * 1.1 + c4 * 0.2 + big * 0.5, b * 1.1 + s4 * 0.2, 5.1);
    const v = big * 0.6 + small * 0.55;
    const spot = smoothstep(thr, thr + 0.25, v);
    const glow = smoothstep(thr - 0.35, thr, v) * 0.4;
    const o = i * 3;
    out[o] = shade[0] + leaf[0] * glow + (sun[0] - shade[0]) * spot;
    out[o + 1] = shade[1] + leaf[1] * glow + (sun[1] - shade[1]) * spot;
    out[o + 2] = shade[2] + leaf[2] * glow + (sun[2] - shade[2]) * spot;
  }
}
