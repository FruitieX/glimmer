export const meta = {
  name: "Spring rainbow shower",
  description: "An April shower passes and a soft rainbow comes and goes, with raindrops still glinting in the sun.",
  category: "Seasonal",
  season: "Spring",
  colors: [
    { id: "sky", label: "Sky", default: "#103070" },
    { id: "drops", label: "Raindrops", default: "#c0e0ff" },
  ],
  params: {
    speed: { type: "number", label: "Speed", min: 0.1, max: 3, step: 0.01, default: 1 },
    rain: { type: "number", label: "Rain", min: 0, max: 1, step: 0.01, default: 0.5 },
    width: { type: "number", label: "Rainbow width", min: 0.1, max: 0.6, step: 0.01, default: 0.3 },
  },
  looks: [
    { name: "Sunny", params: { rain: 0.2, width: 0.4 }, colors: ["#1850b0", "#ffffff"] },
    { name: "Downpour", params: { rain: 0.9, speed: 1.6 }, colors: ["#0a1a48", "#90c0ff"] },
    { name: "Evening", params: { width: 0.2 }, colors: ["#301050", "#ffd0e0"] },
  ],
};

const PERIOD = 40;

export function loop(params) {
  return PERIOD / params.speed;
}

export function setup(ctx) {
  const { n, x, y, u, aspect } = ctx;
  const wide = aspect > 2.5;
  const sm = sampler(ctx);
  const s = { r: new Float32Array(n), col: new Int32Array(n), row: new Float32Array(n), off: new Float32Array(n), cols: 1 };
  const gx = Math.max(wide ? sm.su : sm.sx, 1e-3), gy = Math.max(sm.sy, 1e-3);
  for (let i = 0; i < n; i++) {
    if (wide) {
      // Along a string the bow repeats as a slow spectrum.
      s.r[i] = fract(u[i] * Math.max(1, n / 120));
      s.col[i] = Math.round(u[i] / gx);
      s.row[i] = 0;
    } else {
      // Distance from a point below the middle: the bow's radius.
      const dx = (x[i] - 0.5) * aspect, dy = y[i] + 0.25;
      s.r[i] = Math.hypot(dx, dy);
      s.col[i] = Math.round(x[i] / gx);
      s.row[i] = y[i] / gy;
    }
    s.off[i] = hash(s.col[i], 4);
  }
  s.wide = wide;
  s.rows = wide ? 1 : Math.round(1 / gy) + 1;
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const sky = colors[0] || [0.06, 0.19, 0.44];
  const drop = colors[1] || [0.75, 0.88, 1];
  const p = (t * params.speed) / PERIOD;
  // The bow fades in after the shower, holds, and fades as the next comes.
  const bow = smoothstep(0.15, 0.4, Math.sin(PI * p) * Math.sin(PI * p));
  const shower = 1 - bow * 0.7;
  const w = params.width;
  for (let i = 0; i < n; i++) {
    let r = sky[0] * (0.35 + 0.35 * bow), g = sky[1] * (0.35 + 0.35 * bow), b = sky[2] * (0.35 + 0.35 * bow);
    let k, hue;
    if (s.wide) {
      hue = s.r[i];
      k = 0.75;
    } else {
      const d = (s.r[i] - 0.95) / w;
      k = smoothstep(0.7, 0.45, Math.abs(d));
      hue = 0.5 - d * 1.05;
    }
    if (k > 0 && bow > 0) {
      const c = hsv(clamp(hue, 0, 1) * 0.75, 0.9, 1);
      const a = k * bow;
      r += c[0] * a;
      g += c[1] * a;
      b += c[2] * a;
    }
    // Drops falling down each column, lit as they cross the bow's light.
    const fall = fract(p * 24 * (0.8 + 0.4 * s.off[i]) + s.off[i]);
    const head = s.wide ? 0 : (1 - fall) * (s.rows + 4) - 2;
    let dk;
    if (s.wide) {
      dk = hash(i * 31 + Math.floor(p * 96 + s.off[i] * 96), 2) < params.rain * 0.15 * shower ? 0.8 : 0;
    } else {
      const dd = s.row[i] - head;
      dk = dd >= 0 && dd < 2.5 ? (1 - dd / 2.5) * (hash(s.col[i] * 7 + Math.floor(p * 24 * (0.8 + 0.4 * s.off[i]) + s.off[i]), 3) < params.rain * shower ? 1 : 0) : 0;
    }
    if (dk > 0) {
      r += (drop[0] - r) * dk * 0.8;
      g += (drop[1] - g) * dk * 0.8;
      b += (drop[2] - b) * dk * 0.8;
    }
    const o = i * 3;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
  }
}
