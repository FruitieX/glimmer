export const meta = {
  name: "Autumn rainy window",
  description: "Raindrops running down a window pane in front of the soft, blurred lights of the town outside.",
  category: "Seasonal",
  season: "Autumn",
  colors: [
    { id: "warm", label: "Warm lights", default: "#ff9030" },
    { id: "cool", label: "Cool lights", default: "#4080ff" },
    { id: "drops", label: "Raindrops", default: "#d0e8ff" },
    { id: "dark", label: "Night", default: "#060812" },
  ],
  params: {
    rain: { type: "number", label: "Rain", min: 0, max: 1, step: 0.01, default: 0.5 },
    speed: { type: "number", label: "Speed", min: 0.1, max: 3, step: 0.01, default: 1 },
    lights: { type: "number", label: "Lights", min: 0, max: 1, step: 0.01, default: 0.6 },
  },
  looks: [
    { name: "City", params: { lights: 0.9 }, colors: ["#ffb040", "#ff3060", "#ffffff", "#08060e"] },
    { name: "Cabin", params: { lights: 0.3, rain: 0.7 }, colors: ["#ff7010", "#ffb050", "#ffe0c0", "#0a0402"] },
    { name: "Neon", params: { speed: 1.4 }, colors: ["#ff20c0", "#20e0ff", "#e0d0ff", "#04020c"] },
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
  const s = { wide, col: new Int32Array(n), row: new Float32Array(n), rows: wide ? 1 : Math.round(1 / gy) + 1 };
  s.px = new Float32Array(n);
  s.py = new Float32Array(n);
  s.gx = gx;
  s.gy = gy;
  for (let i = 0; i < n; i++) {
    s.px[i] = wide ? u[i] : x[i];
    s.py[i] = wide ? 0.5 : y[i];
    s.col[i] = Math.round((wide ? u[i] : x[i]) / gx);
    s.row[i] = wide ? 0 : y[i] / gy;
  }
  // The lights outside: a few soft discs of different sizes.
  s.nb = wide ? Math.max(4, Math.round(n / 14)) : 7;
  s.bx = [];
  s.by = [];
  s.br = [];
  for (let j = 0; j < s.nb; j++) {
    s.bx.push(wide ? (j + hash(j, 1)) / s.nb : 0.1 + 0.8 * hash(j, 1));
    s.by.push(0.15 + 0.7 * hash(j, 2));
    s.br.push(1.2 + 1.8 * hash(j, 3));
  }
  return s;
}

export function render(ctx, s) {
  const { n, out, colors, params, t } = ctx;
  const warm = colors[0] || [1, 0.56, 0.19];
  const cool = colors[1] || [0.25, 0.5, 1];
  const drop = colors[2] || [0.82, 0.91, 1];
  const dark = colors[3] || [0.02, 0.03, 0.07];
  const p = (t * params.speed) / PERIOD;
  for (let i = 0; i < n; i++) {
    // Out of focus lights: soft round blobs, slowly brightening and dimming.
    let r = dark[0], g = dark[1], b = dark[2];
    let k = 0;
    for (let j = 0; j < s.nb; j++) {
      const dx = (s.px[i] - s.bx[j]) / s.gx, dy = s.wide ? 0 : (s.py[i] - s.by[j]) / s.gy;
      const d2 = dx * dx + dy * dy;
      const rad = s.br[j];
      if (d2 > rad * rad * 4) continue;
      const pulse = 0.65 + 0.35 * Math.sin(TAU * (p * (1 + j % 3) + hash(j, 9)));
      // Flat-topped with a soft rim, like a bokeh disc.
      const e = smoothstep(rad * 1.25, rad * 0.55, Math.sqrt(d2)) * pulse * params.lights;
      const c = hash(j, 8) < 0.6 ? warm : cool;
      r += c[0] * e * 0.75;
      g += c[1] * e * 0.75;
      b += c[2] * e * 0.75;
      k = Math.max(k, e);
    }
    // Drops: each column has a drop now and then that slides down,
    // pausing and speeding up, and brightening the light behind it.
    const col = s.col[i];
    const rate = 1 + Math.floor(hash(col, 1) * 3);
    const q = p * rate * 4 + hash(col, 2);
    const run = Math.floor(q);
    if (hash(col * 13 + run, 3) < params.rain) {
      const f = q - run;
      const eased = f + 0.08 * Math.sin(TAU * f * 3);
      let dk = 0;
      if (s.wide) {
        dk = hash(i, 5) < 0.4 ? Math.sin(PI * f) * 0.7 : 0;
      } else {
        const head = (1 - eased) * (s.rows + 3) - 1;
        const d = s.row[i] - head;
        dk = d >= -0.6 && d < 3 ? (d < 0 ? 1 + d / 0.6 : 1 - d / 3) : 0;
      }
      if (dk > 0) {
        const lift = 0.5 + 0.5 * k;
        r += (drop[0] * lift - r) * dk * 0.75;
        g += (drop[1] * lift - g) * dk * 0.75;
        b += (drop[2] * lift - b) * dk * 0.75;
      }
    }
    const o = i * 3;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
  }
}
