export const meta = {
  name: "Valentine's rose petals",
  description: "Rose petals drifting down slowly, turning as they fall through soft candlelight.",
  category: "Seasonal",
  season: "Valentine's",
  colors: [
    { id: "red", label: "Red petals", default: "#ff0a30" },
    { id: "pink", label: "Pink petals", default: "#ff50a0" },
    { id: "glow", label: "Candlelight", default: "#ff8040" },
    { id: "bg", label: "Background", default: "#1a0208" },
  ],
  params: {
    count: { type: "number", label: "Petals", min: 2, max: 30, step: 1, default: 10 },
    speed: { type: "number", label: "Fall speed", min: 0.1, max: 3, step: 0.01, default: 0.8 },
    glow: { type: "number", label: "Candlelight", min: 0, max: 1, step: 0.01, default: 0.4 },
  },
  looks: [
    { name: "Blush", params: { count: 14 }, colors: ["#ff6090", "#ffa0c0", "#ffb070", "#14040c"] },
    { name: "Velvet", params: { speed: 0.5, glow: 0.2 }, colors: ["#c00018", "#ff0040", "#ff4020", "#0a0004"] },
    { name: "Shower", params: { count: 24, speed: 1.5 }, colors: ["#ff1040", "#ff80b0", "#ffd080", "#10020a"] },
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
  const s = { wide, px: new Float32Array(n), py: new Float32Array(n), gx: Math.max(wide ? sm.su : sm.sx, 1e-3), gy: Math.max(sm.sy, 1e-3) };
  for (let i = 0; i < n; i++) {
    s.px[i] = wide ? u[i] : x[i];
    s.py[i] = wide ? 0.5 : y[i];
  }
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const glow = colors[2] || [1, 0.5, 0.25];
  const bg = colors[3] || [0.1, 0.01, 0.03];
  const p = (t * params.speed) / PERIOD;
  const flick = 0.85 + 0.1 * Math.sin(TAU * p * 37) + 0.05 * Math.sin(TAU * p * 91);
  for (let i = 0; i < n; i++) {
    // Candlelight from below.
    const g = params.glow * flick * (s.wide ? 0.4 + 0.2 * Math.sin(TAU * s.px[i] * 3) : smoothstep(0.7, 0, s.py[i]));
    out[i * 3] = bg[0] + glow[0] * g * 0.4;
    out[i * 3 + 1] = bg[1] + glow[1] * g * 0.4;
    out[i * 3 + 2] = bg[2] + glow[2] * g * 0.4;
  }
  for (let l = 0; l < params.count; l++) {
    const laps = 2 + Math.floor(hash(l, 1) * 3);
    const life = fract(p * laps + hash(l, 2));
    const turn = Math.cos(TAU * (p * laps * 4 + hash(l, 3)));
    const shade = 0.5 + 0.5 * Math.abs(turn);
    const col = colors[hash(l, 4) < 0.6 ? 0 : 1] || [1, 0.04, 0.19];
    let lx, ly, fade;
    if (s.wide) {
      lx = fract(hash(l, 5) + 0.04 * Math.sin(TAU * (p * laps * 2 + hash(l, 6))));
      ly = 0.5;
      fade = Math.sin(PI * life);
    } else {
      ly = 1.1 - life * 1.2;
      lx = hash(l, 5) + 0.08 * Math.sin(TAU * (p * laps * 2 + hash(l, 6)));
      fade = 1;
    }
    const rx = (0.9 + 0.5 * Math.abs(turn)) * 1.1, ry = 0.9;
    for (let i = 0; i < n; i++) {
      let dxn = s.px[i] - lx;
      dxn -= Math.round(dxn);
      const dx = dxn / s.gx;
      if (dx > 3 || dx < -3) continue;
      const dy = s.wide ? 0 : (s.py[i] - ly) / s.gy;
      const e = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
      if (e > 6) continue;
      const k = Math.exp(-e * 1.4) * fade;
      const o = i * 3;
      out[o] += (col[0] * shade - out[o]) * k;
      out[o + 1] += (col[1] * shade - out[o + 1]) * k;
      out[o + 2] += (col[2] * shade - out[o + 2]) * k;
    }
  }
}
