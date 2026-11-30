export const meta = {
  name: "Autumn ruska",
  description: "A forest in full autumn colour: patches of crimson, orange and gold rippling as the wind moves through the trees.",
  category: "Seasonal",
  season: "Autumn",
  colors: [
    { id: "red", label: "Crimson", default: "#e01008" },
    { id: "orange", label: "Orange", default: "#ff5a00" },
    { id: "gold", label: "Gold", default: "#ffb000" },
    { id: "spruce", label: "Spruce", default: "#0a3010" },
  ],
  params: {
    speed: { type: "number", label: "Wind", min: 0.1, max: 3, step: 0.01, default: 1 },
    spruce: { type: "number", label: "Spruces", min: 0, max: 1, step: 0.01, default: 0.25 },
    size: { type: "number", label: "Patch size", min: 0.5, max: 2, step: 0.01, default: 1 },
  },
  looks: [
    { name: "Fell", params: { spruce: 0.1, size: 1.4 }, colors: ["#ff2000", "#ff4000", "#ff8000", "#200a02"] },
    { name: "Birch grove", params: { spruce: 0 }, colors: ["#ff8000", "#ffb000", "#ffe020", "#301000"] },
    { name: "Stormy", params: { speed: 2.2, size: 0.7 }, colors: ["#d00010", "#ff3000", "#ffa000", "#041808"] },
  ],
};

const PERIOD = 40;

export function loop(params) {
  return PERIOD / params.speed;
}

export function setup(ctx) {
  const { n, x, y, u, aspect } = ctx;
  const wide = aspect > 2.5;
  const s = { a: new Float32Array(n), b: new Float32Array(n), sp: new Float32Array(n) };
  const k = wide ? Math.max(2, n / 30) : 2;
  for (let i = 0; i < n; i++) {
    s.a[i] = (wide ? u[i] : x[i] * Math.min(aspect, 1)) * k;
    s.b[i] = wide ? 0.5 : y[i] * 2.4;
    // Where the dark spruces stand among the leaf trees.
    s.sp[i] = noise(s.a[i] * 1.6 + 11, s.b[i] * 0.9, 3.7);
  }
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const cs = [colors[0] || [0.88, 0.06, 0.03], colors[1] || [1, 0.35, 0], colors[2] || [1, 0.69, 0]];
  const spruce = colors[3] || [0.04, 0.19, 0.06];
  const p = (t * params.speed) / PERIOD;
  const c1 = Math.cos(TAU * p), s1 = Math.sin(TAU * p);
  const c3 = Math.cos(TAU * p * 3), s3 = Math.sin(TAU * p * 3);
  const sz = 1 / params.size;
  const sThr = 0.42 - params.spruce * 0.85;
  for (let i = 0; i < n; i++) {
    const a = s.a[i] * sz, b = s.b[i] * sz;
    // Colour patches drift a little; gusts brighten and shake the leaves.
    const hue = clamp(0.5 + 1.5 * noise(a + c1 * 0.25, b + s1 * 0.25, 1.9));
    const gust = noise(a * 0.5, b * 0.5 + c1 * 0.8, 6.6 + s1 * 0.8);
    const shake = noise(a * 2.2 + c3 * 0.3, b * 2.2 + s3 * 0.3, 8.8);
    const lum = clamp(0.55 + 0.45 * gust + 0.35 * shake, 0.15, 1);
    const c = palette(cs, hue);
    const sk = smoothstep(sThr, sThr + 0.12, s.sp[i]);
    const o = i * 3;
    out[o] = (c[0] * lum) * (1 - sk) + spruce[0] * sk;
    out[o + 1] = (c[1] * lum) * (1 - sk) + spruce[1] * sk;
    out[o + 2] = (c[2] * lum) * (1 - sk) + spruce[2] * sk;
  }
}
