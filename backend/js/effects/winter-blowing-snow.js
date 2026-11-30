export const meta = {
  name: "Winter blowing snow",
  description: "Gusts of powder snow sweeping sideways across the fells under a dark blue sky.",
  category: "Seasonal",
  season: "Winter",
  colors: [
    { id: "snow", label: "Snow", default: "#d8e8ff" },
    { id: "sky", label: "Sky", default: "#0a1a6a" },
  ],
  params: {
    speed: { type: "number", label: "Wind", min: 0.1, max: 3, step: 0.01, default: 1 },
    amount: { type: "number", label: "Snow", min: 0, max: 1, step: 0.01, default: 0.5 },
    direction: {
      type: "select",
      label: "Direction",
      options: ["right", "left"],
      labels: ["To the right", "To the left"],
      default: "right",
    },
  },
  looks: [
    { name: "Blizzard", params: { speed: 2, amount: 0.85 }, colors: ["#ffffff", "#102080"] },
    { name: "Breeze", params: { speed: 0.5, amount: 0.3 }, colors: ["#c0d8ff", "#060e40"] },
    { name: "Polar night", params: { direction: "left" }, colors: ["#a0f0e0", "#04104a"] },
  ],
};

const PERIOD = 12;

export function loop(params) {
  return PERIOD / params.speed;
}

export function setup(ctx) {
  const { n, x, y, u, aspect } = ctx;
  const wide = aspect > 2.5;
  // Around a cylinder, so the snow wraps from one side to the other and
  // the loop is seamless.
  const reps = wide ? Math.max(2, n / 40) : 1;
  const s = { a: new Float32Array(n), b: new Float32Array(n), h: new Float32Array(n), reps };
  for (let i = 0; i < n; i++) {
    s.a[i] = wide ? u[i] : x[i];
    s.h[i] = wide ? 0.5 : y[i];
    s.b[i] = wide ? 0.3 : 1 - y[i];
  }
  return s;
}

function band(a, h, phase, k, seed) {
  const ang = TAU * (a - phase);
  return noise(Math.cos(ang) * k, Math.sin(ang) * k, h + seed);
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const snow = colors[0] || [0.85, 0.91, 1];
  const sky = colors[1] || [0.04, 0.1, 0.42];
  const p = (t * params.speed) / PERIOD;
  const dir = params.direction === "left" ? -1 : 1;
  const amt = params.amount;
  const gust = 0.6 + 0.4 * Math.sin(TAU * p);
  // Long, low streaks: slow change sideways, quick change up and down.
  const r1 = 0.22 * s.reps, r2 = 0.4 * s.reps;
  for (let i = 0; i < n; i++) {
    const a = s.a[i];
    const h = s.h[i];
    // Two layers: big slow drifts and quicker, finer streaks.
    const big = band(a, h * 6, dir * p, r1, 1.7);
    const fine = band(a, h * 13, dir * p * 2, r2, 8.1);
    let k = smoothstep(0.55 - amt * 0.6, 0.95 - amt * 0.4, big * 0.9 + fine * 0.6 + 0.35);
    // Most snow low down, close to the ground.
    k *= (0.45 + 0.55 * s.b[i]) * (0.65 + 0.35 * gust);
    const base = 0.22 + 0.25 * s.b[i];
    const o = i * 3;
    out[o] = sky[0] * base + (snow[0] - sky[0] * base) * k;
    out[o + 1] = sky[1] * base + (snow[1] - sky[1] * base) * k;
    out[o + 2] = sky[2] * base + (snow[2] - sky[2] * base) * k;
  }
}
