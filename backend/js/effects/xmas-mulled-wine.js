export const meta = {
  name: "Christmas mulled wine",
  description: "Deep red glögi swirling slowly in the pot, with warm glints of spice and orange peel.",
  category: "Seasonal",
  season: "Christmas",
  colors: [
    { id: "wine", label: "Wine", default: "#a00818" },
    { id: "plum", label: "Plum", default: "#500838" },
    { id: "spice", label: "Spice", default: "#ff8a20" },
  ],
  params: {
    speed: { type: "number", label: "Swirl", min: 0.1, max: 3, step: 0.01, default: 1 },
    spice: { type: "number", label: "Spice glints", min: 0, max: 1, step: 0.01, default: 0.4 },
    warmth: { type: "number", label: "Warmth", min: 0, max: 1, step: 0.01, default: 0.5 },
  },
  looks: [
    { name: "White glögi", params: { warmth: 0.7 }, colors: ["#e0a020", "#804010", "#fff0a0"] },
    { name: "Berry", params: { spice: 0.2 }, colors: ["#c00840", "#300850", "#ff4080"] },
    { name: "Simmering", params: { speed: 1.8, spice: 0.7, warmth: 0.8 }, colors: ["#c01010", "#600818", "#ffb030"] },
  ],
};

const PERIOD = 40;
const SLOTS = 40;

export function loop(params) {
  return PERIOD / params.speed;
}

export function setup(ctx) {
  const { n, x, y, u, aspect } = ctx;
  const wide = aspect > 2.5;
  const s = { r: new Float32Array(n), ang: new Float32Array(n), off: new Float32Array(n), wide };
  for (let i = 0; i < n; i++) {
    if (wide) {
      s.r[i] = 0.5;
      s.ang[i] = u[i] * Math.max(1, Math.round(n / 50));
    } else {
      const dx = (x[i] - 0.5) * Math.max(aspect, 0.4), dy = y[i] - 0.5;
      s.r[i] = Math.hypot(dx, dy) * 2;
      s.ang[i] = Math.atan2(dy, dx) / TAU;
    }
    s.off[i] = hash(i, 5) * SLOTS;
  }
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const wine = colors[0] || [0.63, 0.03, 0.09];
  const plum = colors[1] || [0.31, 0.03, 0.22];
  const spice = colors[2] || [1, 0.54, 0.13];
  const p = (t * params.speed) / PERIOD;
  const thr = params.spice * 0.1;
  const wm = params.warmth;
  for (let i = 0; i < n; i++) {
    const r = s.r[i];
    // A slow whirlpool: the angle turns faster near the middle.
    const a = s.ang[i] + p * (s.wide ? 1 : 1 + Math.round(2 * (1 - clamp(r))));
    const ca = Math.cos(TAU * a), sa = Math.sin(TAU * a);
    const v = noise(ca * (0.5 + 0.4 * r), sa * (0.5 + 0.4 * r), r * 1.2 + 4.4);
    const m = clamp(0.5 + v * 1.2);
    // Warm light rising through the middle of the pot.
    const heat = wm * (s.wide ? 0.35 : Math.exp(-r * r * 1.5) * 0.6) * (0.8 + 0.2 * Math.sin(TAU * p * 2));
    let rr = plum[0] + (wine[0] - plum[0]) * m + spice[0] * heat * 0.5;
    let g = plum[1] + (wine[1] - plum[1]) * m + spice[1] * heat * 0.5;
    let b = plum[2] + (wine[2] - plum[2]) * m + spice[2] * heat * 0.5;
    const q = p * SLOTS + s.off[i];
    const slot = Math.floor(q);
    if (hash(i * 53 + (slot % SLOTS), 6) < thr) {
      const f = q - slot;
      const e = Math.sin(PI * f) * 0.8;
      rr += (spice[0] - rr) * e;
      g += (spice[1] - g) * e;
      b += (spice[2] - b) * e;
    }
    const o = i * 3;
    out[o] = rr;
    out[o + 1] = g;
    out[o + 2] = b;
  }
}
