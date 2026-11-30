export const meta = {
  name: "Summer white night",
  description: "A nightless Nordic summer night: the sun skims just below the horizon, painting the sky in slowly shifting peach, rose and pale blue.",
  category: "Seasonal",
  season: "Summer",
  colors: [
    { id: "sky", label: "Sky", default: "#3060d0" },
    { id: "rose", label: "Rose", default: "#ff5080" },
    { id: "sun", label: "Sun glow", default: "#ffa040" },
  ],
  params: {
    speed: { type: "number", label: "Speed", min: 0.1, max: 3, step: 0.01, default: 1 },
    glow: { type: "number", label: "Glow", min: 0, max: 1, step: 0.01, default: 0.7 },
    clouds: { type: "number", label: "Clouds", min: 0, max: 1, step: 0.01, default: 0.4 },
  },
  looks: [
    { name: "Lapland", params: { glow: 0.9, clouds: 0.2 }, colors: ["#2050c0", "#ff3a6a", "#ffc030"] },
    { name: "Lilac", params: { clouds: 0.6 }, colors: ["#5040d0", "#d050ff", "#ff7090"] },
    { name: "Calm sea", params: { speed: 0.5, clouds: 0 }, colors: ["#2080e0", "#ff6070", "#ffb060"] },
  ],
};

const PERIOD = 90;

export function loop(params) {
  return PERIOD / params.speed;
}

export function setup(ctx) {
  const { n, x, y, u, aspect } = ctx;
  const wide = aspect > 2.5;
  const s = { a: new Float32Array(n), h: new Float32Array(n), wide };
  for (let i = 0; i < n; i++) {
    s.a[i] = wide ? u[i] : x[i];
    s.h[i] = wide ? 0.35 + 0.3 * noise(u[i] * Math.max(2, n / 60), 0.7) : y[i];
  }
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t, aspect } = ctx;
  const sky = colors[0] || [0.19, 0.38, 0.82];
  const rose = colors[1] || [1, 0.31, 0.5];
  const sun = colors[2] || [1, 0.63, 0.25];
  const p = (t * params.speed) / PERIOD;
  // The hidden sun slides along the horizon and back.
  const sunX = 0.5 + 0.45 * Math.sin(TAU * p);
  const lift = 0.85 + 0.15 * Math.cos(TAU * p * 2);
  const cx = Math.cos(TAU * p), cy = Math.sin(TAU * p);
  const glow = params.glow * lift;
  for (let i = 0; i < n; i++) {
    const h = s.h[i];
    const dx = (s.a[i] - sunX) * (s.wide ? 1.5 : Math.max(aspect, 0.4));
    const near = Math.exp(-dx * dx * 2.5);
    // Warm band low down, rose above it, pale blue sky on top.
    const warm = glow * Math.exp(-h * h * 9) * (0.45 + 0.55 * near);
    const pink = glow * Math.exp(-(h - 0.35) * (h - 0.35) * 10) * (0.4 + 0.4 * near);
    const top = 0.25 + 0.45 * h;
    let r = sky[0] * top + rose[0] * pink + sun[0] * warm;
    let g = sky[1] * top + rose[1] * pink + sun[1] * warm;
    let b = sky[2] * top + rose[2] * pink + sun[2] * warm;
    // Thin clouds lit from below.
    if (params.clouds > 0) {
      const c = noise(s.a[i] * 2.2 + cx * 0.4, h * 5 + cy * 0.4, 3.3);
      const k = params.clouds * smoothstep(0.1, 0.5, c) * smoothstep(0.05, 0.3, h);
      const lit = 0.6 + 0.4 * near;
      r += (rose[0] * 0.5 + sun[0] * 0.5) * lit * k * 0.7;
      g += (rose[1] * 0.5 + sun[1] * 0.5) * lit * k * 0.7;
      b += (rose[2] * 0.5 + sun[2] * 0.5) * lit * k * 0.7;
    }
    const o = i * 3;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
  }
}
