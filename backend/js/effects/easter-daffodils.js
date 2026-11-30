export const meta = {
  name: "Easter daffodils",
  description: "Bright yellow daffodils nodding in the spring sunshine above fresh green leaves.",
  category: "Seasonal",
  season: "Easter",
  colors: [
    { id: "petal", label: "Petals", default: "#ffd800" },
    { id: "trumpet", label: "Trumpets", default: "#ff8a00" },
    { id: "leaves", label: "Leaves", default: "#20b020" },
    { id: "sky", label: "Sky", default: "#0a2a60" },
  ],
  params: {
    speed: { type: "number", label: "Breeze", min: 0.1, max: 3, step: 0.01, default: 1 },
    flowers: { type: "number", label: "Flowers", min: 1, max: 12, step: 1, default: 3 },
    size: { type: "number", label: "Flower size", min: 1, max: 3, step: 0.1, unit: "LEDs", default: 1.4 },
  },
  looks: [
    { name: "Narcissus", params: {}, colors: ["#fff8e0", "#ffb000", "#30c030", "#081a40"] },
    { name: "Meadow", params: { flowers: 6, size: 1.1 }, colors: ["#ffe020", "#ffc000", "#40d020", "#103a70"] },
    { name: "Windy", params: { speed: 2.2 }, colors: ["#ffd000", "#ff6000", "#10a030", "#0a2050"] },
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
  const gx = Math.max(wide ? sm.su : sm.sx, 1e-3), gy = Math.max(sm.sy, 1e-3);
  const s = { wide, lx: new Float32Array(n), ly: new Float32Array(n), w: 0, h: 0 };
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
  const petal = colors[0] || [1, 0.85, 0];
  const trumpet = colors[1] || [1, 0.54, 0];
  const leaves = colors[2] || [0.13, 0.69, 0.13];
  const sky = colors[3] || [0.04, 0.16, 0.38];
  const p = (t * params.speed) / PERIOD;
  const cnt = params.flowers;
  const R = params.size;
  // Background: sky above, a bed of leaves swaying below.
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    if (s.wide) {
      const k = 0.3 + 0.15 * Math.sin(TAU * (p * 2 - s.lx[i] * 0.15));
      out[o] = leaves[0] * k;
      out[o + 1] = leaves[1] * k;
      out[o + 2] = leaves[2] * k;
    } else {
      const hy = s.ly[i] / Math.max(s.h, 1);
      const blade = 0.5 + 0.5 * Math.sin(s.lx[i] * 2.2 + Math.sin(TAU * p * 2 + s.lx[i] * 0.4) * hy * 2);
      const leaf = smoothstep(0.45, 0.2, hy) * (0.35 + 0.4 * blade);
      const skyk = smoothstep(0.3, 1, hy) * 0.5 + 0.12;
      out[o] = sky[0] * skyk * (1 - leaf) + leaves[0] * leaf;
      out[o + 1] = sky[1] * skyk * (1 - leaf) + leaves[1] * leaf;
      out[o + 2] = sky[2] * skyk * (1 - leaf) + leaves[2] * leaf;
    }
  }
  for (let f = 0; f < cnt; f++) {
    const nod = Math.sin(TAU * (p * (2 + (f % 2)) + hash(f, 1)));
    const cx = s.wide ? ((f + 0.5) / cnt) * s.w + nod * 0.5 : ((f + 0.5) / cnt) * s.w + nod * 0.6;
    const cy = s.wide ? 0 : s.h * (0.32 + 0.4 * ((f * 0.618 + hash(f, 2) * 0.3) % 1)) + nod * nod * -0.3;
    for (let i = 0; i < n; i++) {
      const dx = s.lx[i] - cx;
      if (dx > R + 2 || dx < -R - 2) continue;
      const dy = s.ly[i] - cy;
      const d = Math.hypot(dx, dy);
      if (d > R + 1.5) continue;
      // Petals all round, an orange trumpet in the middle.
      const pk = smoothstep(R + 0.7, R - 0.3, d);
      const tk = smoothstep(R * 0.55, R * 0.15, d);
      const o = i * 3;
      const cr = petal[0] + (trumpet[0] - petal[0]) * tk;
      const cg = petal[1] + (trumpet[1] - petal[1]) * tk;
      const cb = petal[2] + (trumpet[2] - petal[2]) * tk;
      out[o] += (cr - out[o]) * pk;
      out[o + 1] += (cg - out[o + 1]) * pk;
      out[o + 2] += (cb - out[o + 2]) * pk;
    }
  }
}
