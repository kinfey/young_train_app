// 选取密集分析窗口(每段 3 个,12 秒、1 秒步长),抽帧并生成定位任务。用法: node windows.mjs  (需 coarse 定位已完成)
import fs from "node:fs";
import { execFileSync } from "node:child_process";
const W = process.env.WORK || "/tmp/yt-match";
const SRC = ["0001", "0002", "0003", "0004"].map((n, i) => ({ 0: "173659", 1: "175713", 2: "181728", 3: "183743" }[i]));
const DIR = "/Users/lokinfey/Downloads/2026.5.14三中VS一中";
const STEP = 1, N = 12, PER = 3;
const windows = [], jobs = [];
let k = 0;
for (let part = 1; part <= 4; part++) {
  const cands = [];
  for (let n = 4; n <= 118; n++) {
    const f = `${W}/loc/c_p${part}_${String(n).padStart(4, "0")}.json`;
    if (!fs.existsSync(f)) continue;
    let d; try { d = JSON.parse(fs.readFileSync(f, "utf8")); } catch { continue; }
    const pl = (d.players || []).filter((p) => ["red", "white", "gk"].includes(p.team));
    const red = pl.filter((p) => p.team === "red").length, white = pl.filter((p) => p.team === "white").length;
    cands.push({ t: (n - 1) * 10, score: Math.min(red, 7) + Math.min(white, 7) });
  }
  cands.sort((a, b) => b.score - a.score || a.t - b.t);
  const chosen = [];
  for (const c of cands) if (chosen.every((x) => Math.abs(x.t - c.t) >= 250)) { chosen.push(c); if (chosen.length === PER) break; }
  for (const c of chosen.sort((a, b) => a.t - b.t)) {
    const start = Math.max(0, c.t - 2);
    windows.push({ k, part, start, step: STEP, n: N });
    const dir = `${W}/dense/w${k}`; fs.mkdirSync(dir, { recursive: true });
    const file = `${DIR}/DJI_20260514${SRC[part - 1]}_000${part}_D.MP4`;
    for (let i = 0; i < N; i++) {
      const img = `${dir}/${String(i).padStart(2, "0")}.jpg`;
      if (!fs.existsSync(img)) execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-hwaccel", "videotoolbox", "-ss", String(start + i * STEP), "-i", file, "-frames:v", "1", "-vf", "crop=2900:600:940:700", "-q:v", "3", img]);
      jobs.push({ image: img, out: `${W}/loc/d_w${k}_${i}.json` });
    }
    console.log("window", k, "part", part, "start", start, "score", c.score);
    k++;
  }
}
fs.writeFileSync(`${W}/windows.json`, JSON.stringify(windows));
fs.writeFileSync(`${W}/jobs_dense.json`, JSON.stringify(jobs));
console.log(windows.length, "windows,", jobs.length, "jobs");
