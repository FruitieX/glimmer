export const meta = {
  name: "Spring thaw",
  description: "Meltwater dripping from the eaves and a bright brook running free under the March sun.",
  category: "Seasonal",
  season: "Spring",
  colors: [
    { id: "water", label: "Water", default: "#40c8ff" },
    { id: "glint", label: "Glints", default: "#ffffff" },
    { id: "ground", label: "Ground", default: "#06203a" },
  ],
  params: {
    speed: { type: "number", label: "Speed", min: 0.1, max: 3, step: 0.01, default: 1 },
    drips: { type: "number", label: "Drips", min: 0, max: 1, step: 0.01, default: 0.5 },
    brook: { type: "number", label: "Brook height", min: 0.1, max: 0.6, step: 0.01, default: 0.3 },
  },
  looks: [
    { name: "Sunny", params: { drips: 0.8 }, colors: ["#20e0ff", "#fff8d0", "#082a30"] },
    { name: "Glacier", params: { brook: 0.45, speed: 0.6 }, colors: ["#30ffe0", "#e0ffff", "#021a2a"] },
    { name: "Dusk", params: { drips: 0.3 }, colors: ["#6080ff", "#ffc0e0", "#0a0a30"] },
  ],
};

const PERIOD = 24;

export function loop(params) {
  return PERIOD / params.speed;
}

export function setup(ctx) {
  const { n, x, y, u, aspect } = ctx;
  const wide = aspect > 2.5;
  const sm = sampler(ctx);
  const gx = Math.max(wide ? sm.su : sm.sx, 1e-3), gy = Math.max(sm.sy, 1e-3);
  const s = { wide, a: new Float32Array(n), h: new Float32Array(n), col: new Int32Array(n), row: new Float32Array(n), rows: wide ? 1 : Math.round(1 / gy) + 1 };
  for (let i = 0; i < n; i++) {
    s.a[i] = wide ? u[i] * Math.max(1, n / 60) : x[i];
    s.h[i] = wide ? 0 : y[i];
    s.col[i] = Math.round((wide ? u[i] : x[i]) / gx);
    s.row[i] = wide ? 0 : y[i] / gy;
  }
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const water = colors[0] || [0.25, 0.78, 1];
  const glint = colors[1] || [1, 1, 1];
  const ground = colors[2] || [0.02, 0.13, 0.23];
  const p = (t * params.speed) / PERIOD;
  const top = params.brook;
  for (let i = 0; i < n; i++) {
    const h = s.h[i];
    let r = ground[0] * 0.6, g = ground[1] * 0.6, b = ground[2] * 0.6;
    // The brook: ripples running sideways, brightest on the crests.
    const inBrook = s.wide ? 1 : smoothstep(top + 0.05, top - 0.05, h);
    if (inBrook > 0) {
      const ang = TAU * (s.a[i] - p * 3);
      const rip = noise(Math.cos(ang) * 0.8, Math.sin(ang) * 0.8, h * 6 + 2.1);
      const fast = Math.sin(TAU * (s.a[i] * 6 - p * 18) + rip * 4);
      const k = (0.45 + 0.35 * rip + 0.15 * fast) * inBrook;
      r += (water[0] - r) * k;
      g += (water[1] - g) * k;
      b += (water[2] - b) * k;
      const sp = smoothstep(0.72, 0.95, 0.5 + 0.5 * fast) * smoothstep(0.05, 0.3, rip) * inBrook;
      r += (glint[0] - r) * sp;
      g += (glint[1] - g) * sp;
      b += (glint[2] - b) * sp;
    }
    // Drips from the top, each column at its own pace.
    const c = s.col[i];
    if (params.drips > 0 && hash(c, 7) < params.drips) {
      const rate = 3 + Math.floor(hash(c, 8) * 4);
      const ph = fract(p * rate + hash(c, 9));
      if (s.wide) {
        // Along a string a drip is a glint that swells and drops away.
        const e = ph < 0.7 ? (ph / 0.7) * 0.5 : Math.max(0, 1 - (ph - 0.7) / 0.1);
        const k = e * 0.55 * (hash(i, 11) < 0.5 ? 1 : 0);
        r += (water[0] * 0.5 + glint[0] * 0.5 - r) * k;
        g += (water[1] * 0.5 + glint[1] * 0.5 - g) * k;
        b += (water[2] * 0.5 + glint[2] * 0.5 - b) * k;
      } else {
        // A drop gathers at the top, then falls quickly to the brook.
        const rows = s.rows;
        let head, k = 0;
        if (ph < 0.6) {
          head = rows - 1;
          const d = Math.abs(s.row[i] - head);
          k = d < 1 ? (ph / 0.6) * 0.6 * (1 - d) : 0;
        } else {
          const f = (ph - 0.6) / 0.4;
          head = rows - 1 - f * f * rows * (1 - top);
          const d = s.row[i] - head;
          k = d >= 0 && d < 2 ? 1 - d / 2 : 0;
          if (h < top) k = 0;
        }
        r += (glint[0] * 0.6 + water[0] * 0.4 - r) * k;
        g += (glint[1] * 0.6 + water[1] * 0.4 - g) * k;
        b += (glint[2] * 0.6 + water[2] * 0.4 - b) * k;
      }
    }
    const o = i * 3;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
  }
}
