export const meta = {
  name: "Christmas baubles",
  description: "Big glossy baubles in red, gold and green swaying gently, a highlight gliding across each as it turns.",
  category: "Seasonal",
  season: "Christmas",
  colors: [
    { id: "a", label: "Baubles 1", default: "#ff1020" },
    { id: "b", label: "Baubles 2", default: "#ffb000" },
    { id: "c", label: "Baubles 3", default: "#10c040" },
    { id: "bg", label: "Background", default: "#020a04" },
  ],
  params: {
    count: { type: "number", label: "Baubles", min: 1, max: 10, step: 1, default: 4 },
    speed: { type: "number", label: "Speed", min: 0.1, max: 3, step: 0.01, default: 1 },
    size: { type: "number", label: "Size", min: 1, max: 4, step: 0.1, unit: "LEDs", default: 2 },
  },
  looks: [
    { name: "Silver & blue", params: {}, colors: ["#2060ff", "#c0d8ff", "#8040ff", "#02040c"] },
    { name: "Candy", params: { count: 6, size: 1.6 }, colors: ["#ff2060", "#ffffff", "#ff80c0", "#0a0206"] },
    { name: "Gold", params: { count: 3, size: 2.8 }, colors: ["#ffa000", "#ffd040", "#ff6010", "#060300"] },
  ],
};

const PERIOD = 30;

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
  const bg = colors[3] || [0.01, 0.04, 0.02];
  const p = (t * params.speed) / PERIOD;
  for (let i = 0; i < n; i++) {
    out[i * 3] = bg[0];
    out[i * 3 + 1] = bg[1];
    out[i * 3 + 2] = bg[2];
  }
  const cnt = params.count;
  const R = params.size;
  for (let k = 0; k < cnt; k++) {
    // Spread out evenly (along the string, or in a loose zigzag down a
    // curtain), each swinging on its own string.
    const sw = Math.sin(TAU * (p * (2 + (k % 2)) + hash(k, 1))) * 0.6;
    const cx = s.wide ? ((k + 0.5) / cnt) * s.w + sw : (k % 2 ? 0.68 : 0.32) * s.w + (hash(k, 2) - 0.5) * s.w * 0.25 + sw;
    const cy = s.wide ? 0 : s.h * (1 - (k + 0.6) / (cnt + 0.2)) + 0.4 * Math.sin(TAU * (p * 2 + hash(k, 3)));
    const col = colors[k % 3] || [1, 0.1, 0.1];
    // The highlight circles round as the bauble turns.
    const ha = TAU * (p * (3 + (k % 3)) + hash(k, 4));
    const hx = cx + Math.cos(ha) * R * 0.5, hy = cy + R * 0.35;
    const hv = 0.5 + 0.5 * Math.sin(ha);
    for (let i = 0; i < n; i++) {
      const dx = s.lx[i] - cx;
      if (dx > R + 2 || dx < -R - 2) continue;
      const dy = s.ly[i] - cy;
      const d = Math.hypot(dx, dy);
      if (d > R + 1.5) continue;
      // A solid ball, darker at the rim, with a soft edge.
      const body = smoothstep(R + 0.8, R - 0.4, d);
      const shade = 0.55 + 0.45 * (1 - clamp(d / R)) ;
      const hd = Math.hypot(s.lx[i] - hx, s.wide ? 0 : s.ly[i] - hy);
      const shine = Math.exp(-hd * hd * 1.2) * (0.35 + 0.65 * hv) * body;
      const o = i * 3;
      out[o] = out[o] * (1 - body) + col[0] * shade * body + (1 - col[0] * shade) * shine;
      out[o + 1] = out[o + 1] * (1 - body) + col[1] * shade * body + (1 - col[1] * shade) * shine;
      out[o + 2] = out[o + 2] * (1 - body) + col[2] * shade * body + (1 - col[2] * shade) * shine;
    }
  }
}
