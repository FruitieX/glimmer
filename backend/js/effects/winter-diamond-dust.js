export const meta = {
  name: "Winter diamond dust",
  description: "Ice crystals glittering as they drift through freezing air, lit by a low sun's soft pillar of light.",
  category: "Seasonal",
  season: "Winter",
  colors: [
    { id: "ice", label: "Crystals", default: "#e8f4ff" },
    { id: "sun", label: "Sun pillar", default: "#ffb060" },
    { id: "air", label: "Air", default: "#0a2a80" },
  ],
  params: {
    glitter: { type: "number", label: "Glitter", min: 0, max: 1, step: 0.01, default: 0.5 },
    speed: { type: "number", label: "Speed", min: 0.1, max: 3, step: 0.01, default: 1 },
    pillar: { type: "number", label: "Sun pillar", min: 0, max: 1, step: 0.01, default: 0.5 },
  },
  looks: [
    { name: "Midday", params: { pillar: 0.75, glitter: 0.6 }, colors: ["#ffffff", "#ffc870", "#0a2a90"] },
    { name: "Arctic", params: { pillar: 0.2, glitter: 0.8, speed: 0.6 }, colors: ["#c8f0ff", "#60c0ff", "#041860"] },
    { name: "Rose", params: { pillar: 0.7 }, colors: ["#fff0f8", "#ff6aa0", "#200a60"] },
  ],
};

const PERIOD = 40;
const SLOTS = 80;

export function loop(params) {
  return PERIOD / params.speed;
}

export function setup(ctx) {
  const { n, x, y, u, aspect } = ctx;
  const wide = aspect > 2.5;
  const s = { off: new Float32Array(n), col: new Float32Array(n), pil: new Float32Array(n), hgt: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    s.off[i] = hash(i, 3) * SLOTS;
    if (wide) {
      // Along a string the pillar is a broad glow in the middle.
      const d = u[i] - 0.5;
      s.pil[i] = Math.exp(-d * d * 14);
      s.hgt[i] = 0.5;
      s.col[i] = u[i];
    } else {
      const d = (x[i] - 0.5) * aspect;
      s.pil[i] = Math.exp(-d * d * 10) * (0.35 + 0.65 * smoothstep(1.05, 0.1, y[i]));
      s.hgt[i] = y[i];
      s.col[i] = x[i];
    }
  }
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const ice = colors[0] || [0.91, 0.96, 1];
  const sun = colors[1] || [1, 0.69, 0.38];
  const air = colors[2] || [0.04, 0.16, 0.5];
  const p = (t * params.speed) / PERIOD;
  const thr = params.glitter * 0.14;
  const cx = Math.cos(TAU * p), cy = Math.sin(TAU * p);
  for (let i = 0; i < n; i++) {
    // The pillar shimmers as the crystals in front of the sun turn.
    const sh = 0.8 + 0.2 * noise(s.col[i] * 3 + cx * 0.7, s.hgt[i] * 2 + cy * 0.7, 5.5);
    const pk = s.pil[i] * params.pillar * sh;
    const base = 0.25 + 0.15 * s.hgt[i];
    let r = air[0] * base + sun[0] * pk * 0.8;
    let g = air[1] * base + sun[1] * pk * 0.8;
    let b = air[2] * base + sun[2] * pk * 0.8;
    // Glints: brief, crisp flashes, more of them (and warmer) near the pillar.
    const q = p * SLOTS + s.off[i];
    const slot = Math.floor(q);
    if (hash(i * 211 + (slot % SLOTS), 4) < thr * (0.6 + 0.8 * s.pil[i])) {
      const f = q - slot;
      const e = f < 0.15 ? f / 0.15 : Math.exp(-(f - 0.15) * 6);
      const warm = s.pil[i] * params.pillar * 0.6;
      r += (ice[0] + (sun[0] - ice[0]) * warm - r) * e;
      g += (ice[1] + (sun[1] - ice[1]) * warm - g) * e;
      b += (ice[2] + (sun[2] - ice[2]) * warm - b) * e;
    }
    const o = i * 3;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
  }
}
