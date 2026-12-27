// 汇总 gpt-6.3-astra 的球员定位 -> 斜视角透视校正 -> 7人制球场(55x35m)模拟坐标 -> 位置槽跟踪 -> 跑动距离/阵型指标
// 用法: node build.mjs  (输出 /tmp/yt-match/tracks.json;analyze.mjs 再读取它生成最终 docs/match/data.json)
import fs from "node:fs";

const W = process.env.WORK || "/tmp/yt-match";
const PITCH = { L: 55, W: 35 }; // 模拟七人制场地(米)
const CROP = { x: 940, y: 700 }, FULL = { w: 3840, h: 2160 };
const PART_DUR = { 1: 1214.7, 2: 1214.7, 3: 1214.7, 4: 1214.7 };
const HALF = { 1: 1, 2: 1, 3: 2, 4: 2 };
const dirs = fs.existsSync(`${W}/dirs.json`) ? JSON.parse(fs.readFileSync(`${W}/dirs.json`, "utf8")) : { 1: { red: "left" }, 2: { red: "right" } };
const windows = fs.existsSync(`${W}/windows.json`) ? JSON.parse(fs.readFileSync(`${W}/windows.json`, "utf8")) : [];

// ---------- 读取定位结果 ----------
const samples = [];
for (const f of fs.readdirSync(`${W}/loc`)) {
  let m = f.match(/^c_p(\d)_(\d+)\.json$/), t, part, dense = null;
  if (m) { part = +m[1]; t = (+m[2] - 1) * 10; }
  else if ((m = f.match(/^d_w(\d+)_(\d+)\.json$/))) {
    const w = windows.find((x) => x.k === +m[1]); if (!w) continue;
    part = w.part; t = w.start + +m[2] * w.step; dense = w.k;
  } else continue;
  let d; try { d = JSON.parse(fs.readFileSync(`${W}/loc/${f}`, "utf8")); } catch { continue; }
  const pl = (d.players || []).filter((p) => ["red", "white", "gk"].includes(p.team) && Array.isArray(p.box) && p.box.length === 4)
    .map((p) => {
      const [x1, y1, x2, y2] = p.box.map(Number);
      return { team: p.team, x: (x1 + x2) / 2 + CROP.x, y: y2 + CROP.y, h: y2 - y1, number: p.number ? String(p.number) : null, state: p.state || "", action: p.action || "", box: [x1 + CROP.x, y1 + CROP.y, x2 + CROP.x, y2 + CROP.y] };
    }).filter((p) => p.h > 8 && p.x2 !== p.x);
  samples.push({ part, half: HALF[part], t, dense, players: pl });
}
for (let i = samples.length - 1; i >= 0; i--) { // 密集窗口内的粗采样帧与密集帧重复,剔除以免干扰跟踪
  const s = samples[i];
  if (s.dense == null && windows.some((w) => w.part === s.part && s.t >= w.start - 0.5 && s.t <= w.start + (w.n || 12) * w.step)) samples.splice(i, 1);
}
samples.sort((a, b) => a.part - b.part || a.t - b.t);
console.log("samples", samples.length, "dense", samples.filter((s) => s.dense != null).length);

// ---------- 透视校正:由球员身高(像素)估计各行的像素/米比例 ----------
const pts = samples.flatMap((s) => s.players.filter((p) => p.team !== "gk" || true).map((p) => [p.y, p.h]));
function fitScale(pts) {
  // h = a*(y - yh);迭代剔除离群点的最小二乘
  let use = pts;
  let a = 0.1, b = 0;
  for (let it = 0; it < 6; it++) {
    const n = use.length, sx = use.reduce((s, p) => s + p[0], 0), sy = use.reduce((s, p) => s + p[1], 0);
    const sxx = use.reduce((s, p) => s + p[0] * p[0], 0), sxy = use.reduce((s, p) => s + p[0] * p[1], 0);
    a = (n * sxy - sx * sy) / (n * sxx - sx * sx); b = (sy - a * sx) / n;
    const res = pts.map((p) => Math.abs(p[1] - (a * p[0] + b)));
    const thr = Math.max(6, 2.2 * (res.slice().sort((x, y) => x - y)[Math.floor(res.length * 0.7)] || 6));
    use = pts.filter((p, i) => res[i] <= thr);
  }
  return { a, b, n: use.length };
}
let fit = fitScale(pts);
if (!(fit.a > 0.02)) fit = { a: 0.2, b: -150, n: 0 };
const PLAYER_H = 1.55; // 青少年球员平均身高(m)
const sOf = (y) => Math.max(8, fit.a * y + fit.b) / PLAYER_H; // 像素/米(竖直物体)
const CX = FULL.w / 2;
const rect = (p) => { const s = sOf(p.y); return { X: (p.x - CX) / s, D: 1900 / s }; };
console.log("scale fit", fit, "px/m at y=900/1000/1100:", [900, 1000, 1100].map((y) => sOf(y).toFixed(1)));

const all = samples.flatMap((s) => s.players.filter((p) => p.team !== "gk")).map(rect);
const q = (arr, p) => arr.slice().sort((a, b) => a - b)[Math.min(arr.length - 1, Math.max(0, Math.floor(arr.length * p)))];
const Xlo = q(all.map((r) => r.X), 0.01), Xhi = q(all.map((r) => r.X), 0.99);
const Dlo = q(all.map((r) => r.D), 0.01), Dhi = q(all.map((r) => r.D), 0.99);
const toPitch = (p) => {
  const { X, D } = rect(p);
  const u = ((X - Xlo) / (Xhi - Xlo)) * PITCH.L, v = ((Dhi - D) / (Dhi - Dlo)) * PITCH.W;
  return [Math.max(-2, Math.min(PITCH.L + 2, u)), Math.max(-2, Math.min(PITCH.W + 2, v))];
};
for (const s of samples) for (const p of s.players) { [p.u, p.v] = toPitch(p); }

// ---------- 匈牙利算法(最小代价,矩形矩阵) ----------
function hungarian(cost) {
  const n = cost.length, m = cost[0]?.length || 0; if (!n || !m) return [];
  const N = Math.max(n, m), a = Array.from({ length: N + 1 }, (_, i) => Array.from({ length: N + 1 }, (_, j) => (i && j && i <= n && j <= m ? cost[i - 1][j - 1] : 0)));
  const u = Array(N + 1).fill(0), v = Array(N + 1).fill(0), p = Array(N + 1).fill(0), way = Array(N + 1).fill(0);
  for (let i = 1; i <= N; i++) {
    p[0] = i; let j0 = 0; const minv = Array(N + 1).fill(Infinity), used = Array(N + 1).fill(false);
    do {
      used[j0] = true; const i0 = p[j0]; let delta = Infinity, j1 = 0;
      for (let j = 1; j <= N; j++) if (!used[j]) {
        const cur = a[i0][j] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= N; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const res = [];
  for (let j = 1; j <= m; j++) if (p[j] && p[j] <= n) res.push([p[j] - 1, j - 1]);
  return res;
}

// ---------- 位置槽跟踪(按半场、按队) ----------
// 槽 0 = 门将(gk 类检测或最后防线),槽 1..6 = 外场球员;半场结束后按平均防守纵深排序为 角色序号
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const defendsLeft = (half, team) => { const rd = (dirs[half]?.red || "left") === "left"; return team === "red" ? rd : !rd; };

const tracks = {}; // key half|team -> slots
for (const half of [1, 2]) for (const team of ["red", "white"]) {
  const hs = samples.filter((s) => s.half === half);
  const slots = Array.from({ length: 7 }, () => ({ pos: null, t: -1e9, part: 0, ema: null, vel: [0, 0], hist: [] }));
  const dl = defendsLeft(half, team);
  for (const s of hs) {
    const field = s.players.filter((p) => p.team === team);
    // 门将穿异色队服(gk 类),按其站位归入防守该端的球队
    for (const g of s.players.filter((p) => p.team === "gk")) if ((g.u < PITCH.L / 2) === dl) field.push(g);
    const initial = slots.every((sl) => !sl.pos);
    if (initial) {
      if (field.length < 6) continue; // 等待足够完整的首帧
      field.sort((a, b) => (dl ? a.u - b.u : b.u - a.u));
      field.slice(0, 7).forEach((p, i) => { slots[i].pos = [p.u, p.v]; slots[i].ema = [p.u, p.v]; slots[i].t = s.t; slots[i].part = s.part; slots[i].hist.push({ part: s.part, t: s.t, p }); });
      continue;
    }
    const cost = field.map((p) => slots.map((sl) => {
      if (!sl.pos) return 12;
      const d1 = dist([p.u, p.v], sl.pos), d2 = dist([p.u, p.v], sl.ema);
      if (s.part === sl.part && s.t - sl.t <= 3) {
        const dt = s.t - sl.t, pr = [sl.pos[0] + sl.vel[0] * dt, sl.pos[1] + sl.vel[1] * dt];
        const dp = dist([p.u, p.v], pr);
        return 0.6 * dp * dp / 4 + 0.4 * d1 * d1 / 4;
      }
      return 0.5 * d1 + 0.5 * d2;
    }));
    for (const [pi, si] of hungarian(cost)) {
      const p = field[pi], sl = slots[si];
      if (sl.pos && dist([p.u, p.v], sl.pos) > 45 && s.part === sl.part && s.t - sl.t < 3) continue;
      if (sl.pos && s.part === sl.part && s.t - sl.t > 0 && s.t - sl.t <= 3) { const dt = s.t - sl.t; sl.vel = [0.5 * sl.vel[0] + 0.5 * Math.max(-6, Math.min(6, (p.u - sl.pos[0]) / dt)), 0.5 * sl.vel[1] + 0.5 * Math.max(-6, Math.min(6, (p.v - sl.pos[1]) / dt))]; } else sl.vel = [0, 0];
      sl.pos = [p.u, p.v]; sl.ema = sl.ema ? [sl.ema[0] * 0.7 + p.u * 0.3, sl.ema[1] * 0.7 + p.v * 0.3] : [p.u, p.v];
      sl.t = s.t; sl.part = s.part; sl.hist.push({ part: s.part, t: s.t, p });
    }
  }
  tracks[`${half}|${team}`] = slots;
}

// ---------- 角色排序与球员级指标 ----------
const toAtt = (half, team, u) => (defendsLeft(half, team) ? u : PITCH.L - u); // 离本方球门的纵深
const players = [];
for (const team of ["red", "white"]) {
  const byRank = {};
  for (const half of [1, 2]) {
    const slots = tracks[`${half}|${team}`];
    const ordered = slots.map((sl) => ({ sl, mean: sl.hist.length ? sl.hist.reduce((s, h) => s + toAtt(half, team, h.p.u), 0) / sl.hist.length : 99 })).sort((a, b) => a.mean - b.mean).map((o) => o.sl);
    ordered.forEach((sl, k) => { (byRank[k + 1] ||= {})[half] = sl; });
  }
  for (const [rank, halves] of Object.entries(byRank)) {
    const player = { id: `${team}_${rank}`, team, rank: +rank, halves: {} };
    const nums = {};
    for (const [half, sl] of Object.entries(halves)) {
      const h = sl.hist.slice().sort((a, b) => a.part - b.part || a.t - b.t);
      for (const e of h) if (e.p.number) nums[e.p.number] = (nums[e.p.number] || 0) + 1;
      player.halves[half] = h.map((e) => ({ part: e.part, t: e.t, u: +e.p.u.toFixed(2), v: +e.p.v.toFixed(2), x: +(e.p.x / FULL.w).toFixed(4), y: +(e.p.y / FULL.h).toFixed(4), bh: +(e.p.h / FULL.h).toFixed(4), state: e.p.state, action: e.p.action, dense: samples.find((s) => s.part === e.part && s.t === e.t)?.dense ?? null }));
    }
    player.number = Object.entries(nums).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    player.numbers = nums;
    players.push(player);
  }
}

// ---------- 跑动距离估算 ----------
const smooth = (arr) => arr.map((p, i) => i === 0 || i === arr.length - 1 ? p : { ...p, u: (arr[i - 1].u + p.u * 2 + arr[i + 1].u) / 4, v: (arr[i - 1].v + p.v * 2 + arr[i + 1].v) / 4 });
const pathLen = (arr) => { let d = 0; for (let i = 1; i < arr.length; i++) d += Math.hypot(arr[i].u - arr[i - 1].u, arr[i].v - arr[i - 1].v); return d; };
// 粗采样(10s 间隔)折线长度 *须* 乘以补偿系数:用密集窗口(1s 间隔)里 1s 路径长 / 10s 抽样路径长 的比值估计
let denseRatioNum = 0, denseRatioDen = 0;
for (const pl of players) for (const half of [1, 2]) {
  const byW = {};
  for (const e of pl.halves[half] || []) if (e.dense != null) (byW[e.dense] ||= []).push(e);
  for (const seg of Object.values(byW)) {
    if (seg.length < 8) continue;
    const s1 = smooth(seg), long = pathLen(s1);
    const sub = s1.filter((_, i) => i % 10 === 0);
    denseRatioNum += long; denseRatioDen += pathLen(sub);
  }
}
const ratio = denseRatioDen > 30 ? Math.min(4, Math.max(1.2, denseRatioNum / denseRatioDen)) : 2.0;
console.log("tortuosity ratio (1s path / 10s path):", ratio.toFixed(2), "from", denseRatioDen.toFixed(0), "m");
const PITCH_RECT = PITCH;
for (const pl of players) {
  pl.stats = {};
  let total = 0, count = 0, secs = 0;
  for (const half of [1, 2]) {
    const arr = (pl.halves[half] || []).filter((e) => e.dense == null);
    let d10 = 0, cov = 0;
    for (let i = 1; i < arr.length; i++) {
      const dt = arr[i].t - arr[i - 1].t;
      if (arr[i].part !== arr[i - 1].part || dt > 25) continue;
      d10 += Math.hypot(arr[i].u - arr[i - 1].u, arr[i].v - arr[i - 1].v); cov += dt;
    }
    const halfSec = 2 * PART_DUR[1];
    const est = cov > 0 ? (d10 * ratio) * (halfSec / cov) : 0; // 按覆盖率外推到整个半场
    pl.stats[half] = { samples: arr.length, covered_s: Math.round(cov), coarse_path_m: Math.round(d10), distance_m: Math.round(est) };
    total += est;
    secs += cov;
  }
  pl.stats.total_m = Math.round(total);
  pl.stats.avg_speed_kmh = secs ? +((total / (4 * PART_DUR[1])) * 3.6).toFixed(2) : 0;
  const mean = (half, k) => { const a = pl.halves[half] || []; return a.length ? a.reduce((s, e) => s + toAtt(half, pl.team, e[k]), 0) / a.length : null; };
  pl.stats.avg_depth_m = [mean(1, "u"), mean(2, "u")].filter((x) => x != null).reduce((s, x, _, a) => s + x / a.length, 0);
  pl.stats.avg_depth_m = +pl.stats.avg_depth_m.toFixed(1);
}

// ---------- 阵型指标(每队每半场) ----------
const teamStats = {};
for (const team of ["red", "white"]) for (const half of [1, 2]) {
  const rows = [];
  for (const s of samples.filter((x) => x.half === half && x.dense == null)) {
    const own = s.players.filter((p) => p.team === team); if (own.length < 5) continue;
    const dp = own.map((p) => toAtt(half, team, p.u)).sort((a, b) => a - b), wv = own.map((p) => p.v);
    rows.push({ t: s.t, part: s.part, n: own.length, depth: dp[dp.length - 1] - dp[0], width: Math.max(...wv) - Math.min(...wv), centroid: dp.reduce((a, b) => a + b, 0) / dp.length, back: dp[1] ?? dp[0], front: dp[dp.length - 1] });
  }
  const avg = (k) => +(rows.reduce((s, r) => s + r[k], 0) / Math.max(1, rows.length)).toFixed(1);
  teamStats[`${team}_${half}`] = { frames: rows.length, avg_depth_m: avg("depth"), avg_width_m: avg("width"), avg_centroid_m: avg("centroid"), avg_back_line_m: avg("back"), avg_front_m: avg("front"), avg_players_detected: avg("n") };
}

const out = {
  pitch: PITCH_RECT,
  calib: { scale_fit: fit, player_height_m: PLAYER_H, X_range: [Xlo, Xhi], D_range: [Dlo, Dhi], tortuosity: +ratio.toFixed(2) },
  dirs, parts: Object.keys(PART_DUR).map((p) => ({ part: +p, half: HALF[p], duration: PART_DUR[p] })),
  players, teamStats, windows,
  frames: samples.filter((s) => s.dense == null).map((s) => ({ part: s.part, t: s.t, n: s.players.length })),
};
fs.writeFileSync(`${W}/tracks.json`, JSON.stringify(out));
for (const p of players) console.log(p.id, "no.", p.number, JSON.stringify(p.stats[1]), JSON.stringify(p.stats[2]), "depth", p.stats.avg_depth_m, "total", p.stats.total_m);
console.log(JSON.stringify(teamStats, null, 0));
