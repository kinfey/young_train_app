// 用 gpt-6.3-astra(Copilot SDK)生成两队阵型分析 + 每名球员的片段分析,汇总成 docs/match/data.json
// 前置: node build.mjs 已生成 /tmp/yt-match/tracks.json;用法: node analyze.mjs
import { CopilotClient, approveAll } from "@github/copilot-sdk";
import fs from "node:fs";

const W = process.env.WORK || "/tmp/yt-match", MODEL = "gpt-6.3-astra";
const T = JSON.parse(fs.readFileSync(`${W}/tracks.json`, "utf8"));
fs.mkdirSync(`${W}/ai`, { recursive: true });
const client = new CopilotClient();
await client.start();

async function ask(key, prompt, images, system) {
  const cache = `${W}/ai/${key}.json`;
  if (fs.existsSync(cache)) return JSON.parse(fs.readFileSync(cache, "utf8"));
  for (let a = 0; a < 3; a++) {
    const session = await client.createSession({ model: MODEL, onPermissionRequest: approveAll, availableTools: [], systemMessage: { mode: "append", content: system || "你是资深青训足球教练与比赛分析师,只输出 JSON,不要围栏,不要多余文字,使用简体中文。" } });
    try {
      const r = await session.sendAndWait({ prompt, attachments: images.map((p, i) => ({ type: "file", path: p, displayName: `img${i + 1}.jpg` })) }, 600000);
      const t = r?.data?.content || "", j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
      fs.writeFileSync(cache, JSON.stringify(j));
      return j;
    } catch (e) { console.error("retry", key, String(e.message || e).slice(0, 100)); } finally { await session.disconnect().catch(() => {}); }
  }
  throw new Error("failed " + key);
}

const HALF = { 1: 1, 2: 1, 3: 2, 4: 2 };
const label = (t) => (t === "red" ? "红队" : "白队");
const players = T.players;

// ---------- 阵型与角色(每队) ----------
const coarseFrames = (part, ts) => ts.map((t) => `${W}/coarse/p${part}/${String(Math.round(t / 10) + 1).padStart(4, "0")}.jpg`);
const teamOut = {};
for (const team of ["red", "white"]) {
  const mine = players.filter((p) => p.team === team);
  const roleTable = mine.map((p) => ({ id: p.id, rank: p.rank, avg_depth_from_own_goal_m: p.stats.avg_depth_m, total_m: p.stats.total_m, half1_m: p.stats[1].distance_m, half2_m: p.stats[2].distance_m, jersey_votes: p.numbers }));
  const ts = ["1", "2"].map((h) => T.teamStats[`${team}_${h}`]);
  const prompt = `这是 7 人制青少年比赛(场地模拟为 ${T.pitch.L}×${T.pitch.W} 米)中【${label(team)}】的分析任务。固定机位斜向拍摄(远侧球员小、近侧大),已做透视校正。图片为上半场/下半场不同时刻的画面裁切(红队红衣,白队白衣,门将异色)。
数据(m 为模拟球场米数;depth 为离本方球门的纵深):
球员位置槽(按平均纵深从后到前排序;rank 1 通常为门将):${JSON.stringify(roleTable)}
阵型指标 上半场/下半场:${JSON.stringify(ts)}
对手 ${label(team === "red" ? "white" : "red")} 的同类指标:${JSON.stringify(["1", "2"].map((h) => T.teamStats[`${team === "red" ? "white" : "red"}_${h}`]))}
请据此并结合图片给出:
{"formation":{"1":"如 2-3-1(门将外 6 人,总和必须为 6)","2":"…"},
 "roles":{"<id>":"该位置中文名,如 门将/左后卫/中后卫/右后卫/中前卫/左边前卫/右边前卫/前腰/中锋/前锋 等"},
 "overview":"战术概述 80-140 字(阵型、站位高度、紧凑度、攻防转换、出球方式)",
 "strengths":["3-4 条,具体"],"problems":["3-5 条,具体到站位、间距、回防、压迫、宽度利用"],"coaching":["3-4 条可执行训练/战术建议"]}
roles 必须覆盖所有 id。要诚实:数据来自 10 秒抽样,不要编造无法确认的细节。`;
  teamOut[team] = await ask(`team_${team}`, prompt, [...coarseFrames(1, [300, 700]), ...coarseFrames(3, [300, 700])]);
  console.log("team", team, teamOut[team].formation);
}

const matchup = await ask("matchup", `两队在 ${T.pitch.L}×${T.pitch.W} m 模拟七人制球场上的比赛(三中 vs 一中,红 vs 白)。\n红队分析:${JSON.stringify(teamOut.red)}\n白队分析:${JSON.stringify(teamOut.white)}\n阵型指标:${JSON.stringify(T.teamStats)}\n每队总跑动(米,估算):红 ${players.filter((p) => p.team === "red").reduce((s, p) => s + p.stats.total_m, 0)},白 ${players.filter((p) => p.team === "white").reduce((s, p) => s + p.stats.total_m, 0)}\n请给出 {"headline":"一句话标题(≤30字)","lead":"80-120 字总览","summary":"两队对位小结 100-160 字","key_findings":["4-6 条关键结论,含两队问题与优势对比、攻防空间、体能/跑动对比"]}`, []);

// ---------- 每名球员片段 ----------
const windows = T.windows;
const usage = {};
const clipOf = (p) => {
  const cand = windows.map((w) => {
    const rows = [1, 2].flatMap((h) => p.halves[h] || []).filter((e) => e.dense === w.k);
    let d = 0; for (let i = 1; i < rows.length; i++) d += Math.hypot(rows[i].u - rows[i - 1].u, rows[i].v - rows[i - 1].v);
    return { w, rows, d };
  }).filter((c) => c.rows.length >= 8);
  cand.sort((a, b) => (usage[a.w.k] || 0) - (usage[b.w.k] || 0) || b.d - a.d);
  const c = cand[0] || { w: windows[0], rows: [] };
  usage[c.w.k] = (usage[c.w.k] || 0) + 1;
  return c;
};
const jobs = players.map((p) => ({ p, ...clipOf(p) }));
let idx = 0;
async function worker() {
  while (idx < jobs.length) {
    const j = jobs[idx++], { p, w, rows } = j, role = teamOut[p.team].roles?.[p.id] || `位置${p.rank}`;
    const start = w.start, end = w.start + w.n - 1;
    const frames = [0, 5, 11].map((i) => `${W}/dense/w${w.k}/${String(i).padStart(2, "0")}.jpg`);
    const px = rows.filter((r) => [0, 5, 11].includes(Math.round(r.t - w.start))).map((r) => ({ t: r.t, crop_px: [Math.round(r.x * 3840 - 940), Math.round(r.y * 2160 - 700)] }));
    const prompt = `请评价【${label(p.team)} ${role}】(位置槽 ${p.id}${p.number ? `,背号约 ${p.number}` : ""})在一个 ${w.n} 秒片段里的表现。三张图是该片段第 0/5/11 秒的画面裁切(宽 2900,高 600,斜向固定机位)。该球员脚底在裁切图中的像素位置(参考,可能有 ±几十像素误差,请结合球衣颜色与站位核对):${JSON.stringify(px)}。
片段内逐秒数据(t=视频第几秒;u=沿场长 0-${T.pitch.L} m,v=沿场宽 0-${T.pitch.W} m;state/action 为检测时的观察):${JSON.stringify(rows.map((r) => [r.t, r.u, r.v, r.state, r.action]))}
全场统计(模拟场地估算):总跑动 ${p.stats.total_m} m(上半场 ${p.stats[1].distance_m},下半场 ${p.stats[2].distance_m}),平均速度 ${p.stats.avg_speed_kmh} km/h,平均纵深 ${p.stats.avg_depth_m} m;球队该半场阵型 ${teamOut[p.team].formation[HALF[w.part]]}。
输出 JSON:{"state":"身体与比赛状态(60 字内)","movement":"跑位与移动(80 字内:路线、速度变化、无球跑动)","positioning":"站位与动作(80 字内:与队友/对手的间距、防守姿态、射门/传球/盯人)","actions":[{"part":${w.part},"t":<${start}到${end}之间的秒数>,"note":"该时刻观察,30 字内"}] (2-4 条),"strengths":["2-3 条"],"issues":["2-3 条,具体"],"advice":["2-4 条可执行建议"],"clip_comment":"给片段字幕用的一句话点评(≤50字)"}
只评价能从画面/数据确认的内容,不要编造。`;
    const a = await ask(`player_${p.id}`, prompt, frames);
    j.analysis = a; j.role = role;
    console.log("player", p.id, role);
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
await client.stop();

// ---------- 汇总 ----------
const dupNum = (p) => players.filter((q) => q.team === p.team && q.number === p.number).length > 1;
const outPlayers = jobs.map(({ p, w, analysis, role }) => {
  const merged = new Map();
  for (const h of [1, 2]) for (const e of p.halves[h] || []) { const k = `${e.part}|${e.t}`; if (!merged.has(k) || e.dense != null) merged.set(k, e); }
  const raw = [...merged.values()].sort((a, b) => a.part - b.part || a.t - b.t);
  const track = raw.map((e, i) => { // 密集帧(间隔≤1.5s)做 [1,2,1] 平滑,压低检测抖动
    const a = raw[i - 1], b = raw[i + 1], ok = a && b && a.part === e.part && b.part === e.part && e.t - a.t <= 1.5 && b.t - e.t <= 1.5;
    const m = (k) => +(ok ? (a[k] + 2 * e[k] + b[k]) / 4 : e[k]).toFixed(4);
    return [e.part, e.t, m("u"), m("v"), m("x"), m("y"), e.bh, 0];
  });
  return { id: p.id, team: p.team, rank: p.rank, number: p.number && !dupNum(p) ? p.number : null, role, stats: p.stats, clip: { part: w.part, start: w.start, end: w.start + w.n - 1 }, analysis, track };
});
const hl = (h) => teamOut.red.formation[h];
const data = {
  model: MODEL, pitch: T.pitch,
  calib: { a: T.calib.scale_fit.a, b: T.calib.scale_fit.b, Xlo: T.calib.X_range[0], Xhi: T.calib.X_range[1], Dlo: T.calib.D_range[0], Dhi: T.calib.D_range[1], f: 1900, cx: 1920, ph: T.calib.player_height_m, tortuosity: T.calib.tortuosity },
  dirs: Object.fromEntries(Object.entries(T.dirs).map(([k, v]) => [k, { red: v.red }])),
  parts: [1, 2, 3, 4].map((n) => ({ part: n, half: HALF[n], video: `match/video/p${n}.mp4`, duration: T.parts[n - 1].duration })),
  summary: { headline: matchup.headline, lead: matchup.lead, frames: `${T.frames.length} 帧 + ${T.windows.length * 12} 密集帧` },
  teams: { red: teamOut.red, white: teamOut.white },
  teamStats: T.teamStats, matchup: { summary: matchup.summary, key_findings: matchup.key_findings },
  players: outPlayers,
};
fs.mkdirSync("docs/match", { recursive: true });
fs.writeFileSync("docs/match/data.json", JSON.stringify(data));
console.log("wrote docs/match/data.json", (JSON.stringify(data).length / 1024).toFixed(0), "KB");
