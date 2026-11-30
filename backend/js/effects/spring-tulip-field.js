export const meta = {
  name: "Spring tulip field",
  description: "Rows of red, pink, yellow and violet tulips nodding in the breeze above their green leaves.",
  category: "Seasonal",
  season: "Spring",
  colors: [
    { id: "a", label: "Tulips 1", default: "#ff1830" },
    { id: "b", label: "Tulips 2", default: "#ff40a0" },
    { id: "c", label: "Tulips 3", default: "#ffd010" },
    { id: "d", label: "Tulips 4", default: "#9030ff" },
    { id: "leaves", label: "Leaves", default: "#18a028" },
  ],
  params: {
    speed: { type: "number", label: "Breeze", min: 0.1, max: 3, step: 0.01, default: 1 },
    width: { type: "number", label: "Row width", min: 1, max: 8, step: 0.5, unit: "LEDs", default: 3 },
    height: { type: "number", label: "Flower height", min: 0.2, max: 0.9, step: 0.01, default: 0.55 },
  },
  looks: [
    { name: "Keukenhof", params: { width: 2 }, colors: ["#ff2010", "#ff8000", "#ffe020", "#ff3090", "#10b020"] },
    { name: "Pastel", params: { speed: 0.6 }, colors: ["#ff70a0", "#ffb0d0", "#fff070", "#c080ff", "#40c040"] },
    { name: "Royal", params: { width: 5, height: 0.7 }, colors: ["#8020ff", "#ff20c0", "#4040ff", "#ff2050", "#109030"] },
  ],
};

const PERIOD = 20;

export function loop(params) {
  return PERIOD / params.speed;
}

export function setup(ctx) {
  const { n, x, y, u, aspect } = ctx;
  const wide = aspect > 2.5;
  const sm = sampler(ctx);
  // Position in LEDs across the rows, and height.
  const s = { wide, led: new Float32Array(n), h: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    s.led[i] = wide ? u[i] / Math.max(sm.su, 1e-3) : x[i] / Math.max(sm.sx, 1e-3);
    s.h[i] = wide ? 0.5 : y[i];
  }
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const leaves = colors[4] || [0.09, 0.63, 0.16];
  const p = (t * params.speed) / PERIOD;
  const w = params.width;
  const top = params.height;
  for (let i = 0; i < n; i++) {
    const h = s.h[i];
    // The rows lean with the breeze, more at the top.
    const lean = (Math.sin(TAU * (p * 2 - s.led[i] * 0.04)) * 0.8 + Math.sin(TAU * (p * 5 - s.led[i] * 0.11)) * 0.3) * (s.wide ? 0.5 : h);
    const pos = s.led[i] / w + lean * 0.35;
    const row = Math.floor(pos);
    const f = pos - row;
    const col = colors[((row % 4) + 4) % 4] || [1, 0.1, 0.2];
    // Each row is lit in the middle, darker between rows.
    const mid = Math.sin(PI * f);
    let r, g, b;
    if (s.wide) {
      // Along a string the flowers alternate with glimpses of leaves.
      const k = smoothstep(0.15, 0.6, mid);
      const nod = 0.85 + 0.15 * Math.sin(TAU * (p * 3 + hash(row, 2)));
      r = leaves[0] * 0.35 + (col[0] * nod - leaves[0] * 0.35) * k;
      g = leaves[1] * 0.35 + (col[1] * nod - leaves[1] * 0.35) * k;
      b = leaves[2] * 0.35 + (col[2] * nod - leaves[2] * 0.35) * k;
    } else {
      // Blooms on top, leaves below, the field fading into the distance.
      const flowerTop = top + 0.08 * (hash(row, 3) - 0.5);
      const bloom = smoothstep(flowerTop - 0.25, flowerTop - 0.12, h) * smoothstep(flowerTop + 0.06, flowerTop - 0.04, h);
      const leaf = smoothstep(flowerTop - 0.1, flowerTop - 0.25, h);
      const k = bloom * (0.35 + 0.65 * mid);
      const lk = leaf * (0.25 + 0.35 * mid) * (0.6 + 0.4 * (1 - h));
      const sky = smoothstep(flowerTop, 1, h) * 0.12;
      r = leaves[0] * lk + col[0] * k + 0.25 * sky;
      g = leaves[1] * lk + col[1] * k + 0.45 * sky;
      b = leaves[2] * lk + col[2] * k + 1 * sky;
    }
    const o = i * 3;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
  }
}
