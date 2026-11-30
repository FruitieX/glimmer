export const meta = {
  name: "Spring new leaves",
  description: "Fresh young leaves rustling in a breeze, with spring sunshine dappling through them.",
  category: "Seasonal",
  season: "Spring",
  colors: [
    { id: "leaf", label: "Leaves", default: "#30d020" },
    { id: "young", label: "Young leaves", default: "#a8ff30" },
    { id: "sun", label: "Sunlight", default: "#fff0a0" },
    { id: "shade", label: "Shade", default: "#043a10" },
  ],
  params: {
    speed: { type: "number", label: "Breeze", min: 0.1, max: 3, step: 0.01, default: 1 },
    sun: { type: "number", label: "Sunshine", min: 0, max: 1, step: 0.01, default: 0.5 },
    size: { type: "number", label: "Leaf size", min: 0.5, max: 2, step: 0.01, default: 1 },
  },
  looks: [
    { name: "Birch", params: { sun: 0.7 }, colors: ["#60e020", "#d0ff40", "#ffffc0", "#0a3008"] },
    { name: "Overcast", params: { sun: 0.15, speed: 0.6 }, colors: ["#20b030", "#80e040", "#e0f0c0", "#022a0c"] },
    { name: "Windy", params: { speed: 2.2, size: 0.7 }, colors: ["#20e040", "#b0ff20", "#ffe080", "#043010"] },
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
  const k = wide ? Math.max(3, n / 25) : 3;
  for (let i = 0; i < n; i++) {
    s.a[i] = (wide ? u[i] : x[i]) * k;
    s.b[i] = wide ? 0.5 : y[i] * 5;
  }
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const leaf = colors[0] || [0.19, 0.82, 0.13];
  const young = colors[1] || [0.66, 1, 0.19];
  const sun = colors[2] || [1, 0.94, 0.63];
  const shade = colors[3] || [0.02, 0.23, 0.06];
  const p = (t * params.speed) / PERIOD;
  const c1 = Math.cos(TAU * p), s1 = Math.sin(TAU * p);
  const c3 = Math.cos(TAU * p * 3), s3 = Math.sin(TAU * p * 3);
  const sz = 1 / params.size;
  for (let i = 0; i < n; i++) {
    const a = s.a[i] * sz, b = s.b[i] * sz;
    // Clumps of leaves sway slowly; single leaves flutter quicker.
    const sway = noise(a * 0.7 + c1 * 0.5, b * 0.7 + s1 * 0.5, 1.3);
    const flutter = noise(a * 1.8 + c3 * 0.35 + sway, b * 1.8 + s3 * 0.35, 6.2);
    const v = clamp(0.5 + 0.6 * sway + 0.35 * flutter);
    const tint = clamp(0.5 + 0.9 * flutter);
    let r = shade[0] + (leaf[0] + (young[0] - leaf[0]) * tint - shade[0]) * v;
    let g = shade[1] + (leaf[1] + (young[1] - leaf[1]) * tint - shade[1]) * v;
    let bl = shade[2] + (leaf[2] + (young[2] - leaf[2]) * tint - shade[2]) * v;
    // Sun flecks where gaps open between the leaves.
    const gap = noise(a * 1.2 - c1 * 0.6, b * 1.2 + s1 * 0.6 + flutter * 0.4, 9.7);
    const fleck = params.sun * smoothstep(0.25, 0.55, gap);
    r += (sun[0] - r) * fleck;
    g += (sun[1] - g) * fleck;
    bl += (sun[2] - bl) * fleck;
    const o = i * 3;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = bl;
  }
}
