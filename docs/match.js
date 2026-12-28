// PitchLab · 7 vs 7 比赛重温
import { createEvidencePanel } from "./match-evidence.js";
import { loadInference } from "./match-inference-view.js";
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const TEAM_COL = { red: "#ef4444", white: "#f8fafc" };

// ---------- 多语言 ----------
const LANGS = { "zh-Hans": "简体中文", "zh-Hant": "繁體中文", en: "English" };
const UI = {
  nInference: ["推断（粗略）", "推斷（粗略）", "Rough inference"],
  nEvidence: ["攻防数据", "攻防資料", "Attack / defense evidence"],
  qualitativeHint: ["以下原有分析来自抽样帧，属于待验证的定性观察，不是事件统计结论。确认统计与粗略推断在上方分开展示。", "以下原有分析來自抽樣幀，屬於待驗證的定性觀察，不是事件統計結論。確認統計與粗略推斷在上方分開展示。", "The original analysis below is qualitative and based on sampled frames, not event counts. Confirmed statistics and rough inference are shown separately above."],
  home: ["首页", "首頁", "Home"], nReplay: ["比赛回放", "比賽回放", "Replay"], nTeams: ["两队分析", "兩隊分析", "Teams"], nDist: ["跑动距离", "跑動距離", "Distance"], nPlayers: ["球员", "球員", "Players"],
  eyebrow: ["7 VS 7 MATCH REVIEW · 红 VS 白", "7 VS 7 MATCH REVIEW · 紅 VS 白", "7 VS 7 MATCH REVIEW · RED VS WHITE"],
  hReplay: ["比赛回放 · 站位与阵型折线", "比賽回放 · 站位與陣型折線", "Replay · positions & formation lines"],
  overlayHint: ["叠加层:模拟七人制球场(55×35 m)网格、球员站位、阵型折线与所选球员轨迹。位置来自 gpt-6.3-astra 对 4K 画面的逐帧定位,并经斜视角透视校正;采样点之间为线性插值,仅供战术参考。", "疊加層:模擬七人制球場(55×35 m)網格、球員站位、陣型折線與所選球員軌跡。位置來自 gpt-6.3-astra 對 4K 畫面的逐幀定位,並經斜視角透視校正;採樣點之間為線性插值,僅供戰術參考。", "Overlay: simulated 7-a-side pitch (55×35 m) grid, player positions, formation lines and the selected player's trail. Positions are located by gpt-6.3-astra on the 4K frames and corrected for the oblique camera; values between samples are linearly interpolated — for tactical reference only."],
  red: ["红队", "紅隊", "Red"], white: ["白队", "白隊", "White"],
  hMatch: ["攻防对位与关键结论", "攻防對位與關鍵結論", "Matchup & key findings"], hDist: ["跑动距离测算(模拟 7 人场)", "跑動距離測算(模擬 7 人場)", "Running distance (simulated 7-a-side pitch)"],
  distTag: ["估算值 · 仅供教练参考", "估算值 · 僅供教練參考", "Estimates · for coaching reference"],
  hPlayers: ["球员逐人片段分析", "球員逐人片段分析", "Per-player clip analysis"], close: ["关闭", "關閉", "Close"], all: ["全部", "全部", "All"],
  half1: ["上半场", "上半場", "1st half"], half2: ["下半场", "下半場", "2nd half"], seg: ["段", "段", "part"],
  tPitch: ["模拟球场", "模擬球場", "Pitch grid"], tPlayers: ["球员站位", "球員站位", "Players"], tLines: ["阵型折线", "陣型折線", "Formation lines"], tTrail: ["所选球员轨迹", "所選球員軌跡", "Selected trail"], tAllTrail: ["全员轨迹", "全員軌跡", "All trails"], tNames: ["号码", "號碼", "Numbers"],
  formation: ["阵型", "陣型", "Formation"], depth: ["阵型纵深", "陣型縱深", "Team depth"], width: ["阵型宽度", "陣型寬度", "Team width"], backline: ["后防线高度", "後防線高度", "Back-line height"], total: ["全队跑动", "全隊跑動", "Team distance"],
  strengths: ["优势观察（待标签验证）", "優勢觀察（待標籤驗證）", "Potential strengths (verify with tags)"], problems: ["问题", "問題", "Problems"], coaching: ["教练建议", "教練建議", "Coaching"], overview: ["战术概述", "戰術概述", "Overview"],
  dist: ["跑动距离", "跑動距離", "Distance"], h1: ["上半场", "上半場", "1st half"], h2: ["下半场", "下半場", "2nd half"], avgspd: ["平均速度", "平均速度", "Avg speed"], avgdepth: ["平均纵深", "平均縱深", "Avg depth"],
  state: ["状态", "狀態", "Condition"], movement: ["跑位", "跑位", "Movement"], positioning: ["站位与动作", "站位與動作", "Positioning & actions"], keyMoments: ["片段观察", "片段觀察", "Clip observations"],
  issues: ["问题", "問題", "Issues"], advice: ["建议", "建議", "Advice"], playClip: ["▶ 播放片段分析", "▶ 播放片段分析", "▶ Play clip analysis"], zones: ["活动区域", "活動區域", "Activity zone"],
  selHint: ["点击球员(视频、小地图、距离条或卡片)查看轨迹", "點擊球員(視頻、小地圖、距離條或卡片)查看軌跡", "Click a player (video, minimap, distance bar or card) to see the trail"],
  cum: ["累计跑动(估算)", "累計跑動(估算)", "Distance so far (est.)"], attack: ["进攻方向", "進攻方向", "attacks"], loadFail: ["比赛数据加载失败,请先运行分析流水线", "比賽數據載入失敗,請先運行分析流水線", "Failed to load match data — run the analysis pipeline first"],
  clipHint: ["已合成的球员分析片段(480p · Metal 编码):黄色圆环为该球员,黄线为近 20 秒轨迹,右上为 55×35 m 模拟球场小地图,底部为点评字幕。", "已合成的球員分析片段(480p · Metal 編碼):黃色圓環為該球員,黃線為近 20 秒軌跡,右上為 55×35 m 模擬球場小地圖,底部為點評字幕。", "Pre-rendered player clip (480p, Metal-encoded): yellow ring = this player, yellow line = last 20 s path, top-right = 55×35 m simulated pitch, bottom = commentary."],
  distNote: ["跑动距离 = 球场模拟坐标下的折线长度(经透视校正并映射到 55×35 m 的七人制场地),以 1 秒密集窗口估计的路径曲折系数补偿 10 秒抽样间隔,再外推到整个半场。属估算值,误差可达 ±20%。", "跑動距離 = 球場模擬座標下的折線長度(經透視校正並映射到 55×35 m 的七人制場地),以 1 秒密集窗口估計的路徑曲折係數補償 10 秒抽樣間隔,再外推到整個半場。屬估算值,誤差可達 ±20%。", "Distance = path length in simulated pitch coordinates (perspective-corrected and mapped onto a 55×35 m 7-a-side pitch), compensated with a tortuosity factor measured on 1-second dense windows and extrapolated to the whole half. Estimates only (error up to ±20%)."],
  foot: ["PitchLab 青训 · 由 <b>Microsoft/GitHub Copilot SDK</b> + <b>gpt-6.3-astra</b> 对比赛视频逐帧定位与分析生成;4K→480p 转码使用 Apple Metal(VideoToolbox)硬件加速。结果为估算,不替代现场观察。", "PitchLab 青訓 · 由 <b>Microsoft/GitHub Copilot SDK</b> + <b>gpt-6.3-astra</b> 對比賽視頻逐幀定位與分析生成;4K→480p 轉碼使用 Apple Metal(VideoToolbox)硬件加速。結果為估算,不替代現場觀察。", "PitchLab Youth · Generated by the <b>Copilot SDK</b> + <b>gpt-6.3-astra</b> from located 4K frames; 4K→480p transcoding uses Apple Metal (VideoToolbox) acceleration. Results are estimates and do not replace on-site observation."],
};
let LANG = "zh-Hans", DATA = null;
const L = () => (LANG === "zh-Hans" ? 0 : LANG === "zh-Hant" ? 1 : 2);
const tr = (k) => (UI[k] ? UI[k][L()] : k);

// ---------- 状态 ----------
let selected = null, part = 1, show = { pitch: true, players: true, lines: true, trail: true, alltrail: false, names: true };
const byId = () => Object.fromEntries(DATA.players.map((p) => [p.id, p]));
const teamName = (t) => tr(t);
const label = (p) => p.name || `${teamName(p.team)} ${p.number ? "#" + p.number : p.rank}`;

// ---------- 几何:模拟球场(u,v) <-> 4K 画面(归一化) ----------
function pitchToImg(u, v) {
  const c = DATA.calib, { L: PL, W: PW } = DATA.pitch;
  const X = c.Xlo + (u / PL) * (c.Xhi - c.Xlo), D = c.Dhi - (v / PW) * (c.Dhi - c.Dlo);
  const s = c.f / D;
  return [(c.cx + X * s) / 3840, ((s * c.ph - c.b) / c.a) / 2160];
}
const attackDirRight = (half, team) => { const redLeft = (DATA.dirs[half]?.red || "left") === "left"; return team === "red" ? redLeft : !redLeft; }; // 该队向右进攻?
const halfOf = (pt) => DATA.parts.find((x) => x.part === pt)?.half || 1;

// 球员在 (part,t) 的插值位置
function posAt(p, pt, t) {
  const a = (p._byPart ||= (() => { const o = {}; for (const r of p.track) (o[r[0]] ||= []).push(r); return o; })())[pt];
  if (!a || !a.length) return null;
  let lo = 0, hi = a.length - 1;
  if (t <= a[0][1]) return a[0][1] - t <= 6 ? mk(a[0]) : null;
  if (t >= a[hi][1]) return t - a[hi][1] <= 6 ? mk(a[hi]) : null;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m][1] <= t) lo = m; else hi = m; }
  const A = a[lo], B = a[hi], gap = B[1] - A[1];
  if (gap > 14) return t - A[1] < B[1] - t ? (t - A[1] <= 6 ? mk(A, true) : null) : (B[1] - t <= 6 ? mk(B, true) : null);
  const k = (t - A[1]) / gap, lerp = (i) => A[i] + (B[i] - A[i]) * k;
  return { u: lerp(2), v: lerp(3), x: lerp(4), y: lerp(5), bh: lerp(6), est: gap > 2 };
  function mk(r, est) { return { u: r[2], v: r[3], x: r[4], y: r[5], bh: r[6], est: !!est }; }
}
function trailOf(p, pt, t, span = 20) {
  const a = (posAt(p, pt, 0), p._byPart[pt]) || [];
  const out = a.filter((r) => r[1] >= t - span && r[1] <= t).map((r) => ({ u: r[2], v: r[3], x: r[4], y: r[5] }));
  const cur = posAt(p, pt, t); if (cur) out.push(cur);
  return out;
}
function formationOf(team, half) {
  const f = DATA.teams?.[team]?.formation?.[half] || DATA.teams?.[team]?.formation?.["1"] || "2-3-1";
  const g = String(f).match(/\d+/g)?.map(Number) || [2, 3, 1];
  return g.reduce((s, x) => s + x, 0) === 6 ? g : [2, 3, 1];
}
function lineGroups(team, half, now) {
  // now: [{p,pos}],按自己球门的纵深排序:最深者为门将,其余按阵型分线
  const dl = !attackDirRight(half, team);
  const depth = (pos) => (dl ? pos.u : DATA.pitch.L - pos.u);
  const s = now.slice().sort((a, b) => depth(a.pos) - depth(b.pos));
  const gk = s.shift();
  const g = formationOf(team, half), groups = [];
  let i = 0;
  for (const n of g) { groups.push(s.slice(i, i + n)); i += n; }
  return { gk, groups: groups.filter((x) => x.length) };
}

// ---------- 绘制 ----------
function drawFrame(ctx, W, H, pt, t, o) {
  const half = halfOf(pt), P = DATA.pitch;
  const toPx = (nx, ny) => [nx * W, ny * H];
  const now = DATA.players.map((p) => ({ p, pos: posAt(p, pt, t) })).filter((x) => x.pos);
  ctx.save(); ctx.lineJoin = "round"; ctx.lineCap = "round";
  if (o.pitch) {
    const line = (pts, st) => { ctx.beginPath(); pts.forEach(([u, v], i) => { const [x, y] = toPx(...pitchToImg(u, v)); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.strokeStyle = st || "rgba(250,250,250,.75)"; ctx.lineWidth = 1.6; ctx.stroke(); };
    const seg = (u1, v1, u2, v2, n = 24) => Array.from({ length: n + 1 }, (_, i) => [u1 + ((u2 - u1) * i) / n, v1 + ((v2 - v1) * i) / n]);
    ctx.fillStyle = "rgba(34,197,94,.10)"; ctx.beginPath();
    [[0, 0], [P.L, 0], [P.L, P.W], [0, P.W]].forEach(([u, v], i) => { const [x, y] = toPx(...pitchToImg(u, v)); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); ctx.fill();
    line([...seg(0, 0, P.L, 0), ...seg(P.L, 0, P.L, P.W), ...seg(P.L, P.W, 0, P.W), ...seg(0, P.W, 0, 0)]);
    line(seg(P.L / 2, 0, P.L / 2, P.W));
    line([...seg(0, P.W / 2 - 9, 11, P.W / 2 - 9, 8), ...seg(11, P.W / 2 - 9, 11, P.W / 2 + 9, 8), ...seg(11, P.W / 2 + 9, 0, P.W / 2 + 9, 8)]);
    line([...seg(P.L, P.W / 2 - 9, P.L - 11, P.W / 2 - 9, 8), ...seg(P.L - 11, P.W / 2 - 9, P.L - 11, P.W / 2 + 9, 8), ...seg(P.L - 11, P.W / 2 + 9, P.L, P.W / 2 + 9, 8)]);
    line(Array.from({ length: 41 }, (_, i) => [P.L / 2 + 6 * Math.cos((i / 40) * 6.2832), P.W / 2 + 6 * Math.sin((i / 40) * 6.2832)]), "rgba(250,250,250,.6)");
  }
  // 阵型折线
  if (o.lines) for (const team of ["red", "white"]) {
    const mine = now.filter((x) => x.p.team === team); if (mine.length < 5) continue;
    const { gk, groups } = lineGroups(team, half, mine), col = TEAM_COL[team];
    ctx.strokeStyle = col; ctx.lineWidth = 2.4; ctx.globalAlpha = 0.95;
    const pts = (arr) => arr.map((x) => toPx(x.pos.x, x.pos.y));
    for (const g of groups) { const a = pts(g.slice().sort((m, n) => m.pos.v - n.pos.v)); if (a.length > 1) { ctx.beginPath(); a.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); } }
    ctx.setLineDash([6, 5]); ctx.lineWidth = 1.6; ctx.globalAlpha = 0.7;
    const cen = groups.map((g) => { const a = pts(g); return [a.reduce((s, q) => s + q[0], 0) / a.length, a.reduce((s, q) => s + q[1], 0) / a.length]; });
    if (gk) cen.unshift(toPx(gk.pos.x, gk.pos.y));
    ctx.beginPath(); cen.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  // 轨迹
  const trailIds = o.alltrail ? DATA.players.map((p) => p.id) : o.trail && o.focus ? [o.focus] : [];
  for (const id of trailIds) {
    const p = DATA.players.find((x) => x.id === id); if (!p) continue;
    const tr2 = trailOf(p, pt, t, o.alltrail ? 20 : 30); if (tr2.length < 2) continue;
    ctx.strokeStyle = id === o.focus ? "#facc15" : TEAM_COL[p.team]; ctx.globalAlpha = id === o.focus ? 1 : 0.55; ctx.lineWidth = id === o.focus ? 3 : 1.6;
    ctx.beginPath(); tr2.forEach((q, i) => { const [x, y] = toPx(q.x, q.y); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); ctx.globalAlpha = 1;
  }
  // 球员
  if (o.players) for (const { p, pos } of now) {
    const [x, y] = toPx(pos.x, pos.y), hh = Math.max(10, pos.bh * H), foc = o.focus === p.id, dim = o.focus && !foc && o.dim;
    ctx.globalAlpha = dim ? 0.35 : pos.est ? 0.75 : 1;
    ctx.fillStyle = TEAM_COL[p.team] + "33"; ctx.strokeStyle = foc ? "#facc15" : TEAM_COL[p.team]; ctx.lineWidth = foc ? 3 : 2;
    ctx.beginPath(); ctx.ellipse(x, y, Math.max(6, hh * 0.28), Math.max(3, hh * 0.1), 0, 0, 6.2832); ctx.fill(); ctx.stroke();
    if (foc) { ctx.beginPath(); ctx.arc(x, y - hh * 0.5, hh * 0.75, 0, 6.2832); ctx.strokeStyle = "#facc15"; ctx.lineWidth = 2.5; ctx.stroke(); }
    if (o.names || foc) {
      const txt = foc ? label(p) : p.number || p.rank, fs = foc ? Math.max(12, W / 70) : Math.max(10, W / 85);
      ctx.font = `700 ${fs}px sans-serif`; ctx.textAlign = "center"; ctx.fillStyle = "#000a"; ctx.fillText(txt, x + 1, y - hh - 4 + 1);
      ctx.fillStyle = foc ? "#facc15" : p.team === "red" ? "#fecaca" : "#fff"; ctx.fillText(txt, x, y - hh - 4);
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  return now;
}

function drawMini(canvas, pt, t) {
  const ctx = canvas.getContext("2d"), W = canvas.width, H = canvas.height, P = DATA.pitch, m = 24, sx = (W - 2 * m) / P.L, sy = (H - 2 * m) / P.W;
  const X = (u) => m + u * sx, Y = (v) => m + v * sy, half = halfOf(pt);
  ctx.clearRect(0, 0, W, H);
  for (let i = 0; i < 11; i++) { ctx.fillStyle = i % 2 ? "#14532d" : "#166534"; ctx.fillRect(m + (i * (W - 2 * m)) / 11, m, (W - 2 * m) / 11 + 1, H - 2 * m); }
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.strokeRect(X(0), Y(0), P.L * sx, P.W * sy);
  ctx.beginPath(); ctx.moveTo(X(P.L / 2), Y(0)); ctx.lineTo(X(P.L / 2), Y(P.W)); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(X(P.L / 2), Y(P.W / 2), 6 * sx, 6 * sy, 0, 0, 6.2832); ctx.stroke();
  ctx.strokeRect(X(0), Y(P.W / 2 - 9), 11 * sx, 18 * sy); ctx.strokeRect(X(P.L - 11), Y(P.W / 2 - 9), 11 * sx, 18 * sy);
  ctx.strokeRect(X(-1.2), Y(P.W / 2 - 3), 1.2 * sx, 6 * sy); ctx.strokeRect(X(P.L), Y(P.W / 2 - 3), 1.2 * sx, 6 * sy);
  ctx.fillStyle = "#fff9"; ctx.font = "12px sans-serif"; ctx.textAlign = "center";
  ctx.fillText(`${P.L}×${P.W} m`, W / 2, H - 6);
  for (const team of ["red", "white"]) {
    const right = attackDirRight(half, team);
    ctx.fillStyle = TEAM_COL[team]; ctx.font = "700 12px sans-serif";
    ctx.fillText(`${teamName(team)} ${tr("attack")} ${right ? "→" : "←"}`, W * (team === "red" ? 0.27 : 0.73), 16);
  }
  const now = DATA.players.map((p) => ({ p, pos: posAt(p, pt, t) })).filter((x) => x.pos);
  if (show.lines) for (const team of ["red", "white"]) {
    const mine = now.filter((x) => x.p.team === team); if (mine.length < 5) continue;
    const { gk, groups } = lineGroups(team, half, mine);
    ctx.strokeStyle = TEAM_COL[team]; ctx.lineWidth = 2.4;
    for (const g of groups) { const a = g.slice().sort((p, q) => p.pos.v - q.pos.v); if (a.length > 1) { ctx.beginPath(); a.forEach((q, i) => (i ? ctx.lineTo(X(q.pos.u), Y(q.pos.v)) : ctx.moveTo(X(q.pos.u), Y(q.pos.v)))); ctx.stroke(); } }
    const cen = groups.map((g) => [g.reduce((s, q) => s + q.pos.u, 0) / g.length, g.reduce((s, q) => s + q.pos.v, 0) / g.length]);
    if (gk) cen.unshift([gk.pos.u, gk.pos.v]);
    ctx.setLineDash([6, 5]); ctx.globalAlpha = 0.7; ctx.beginPath(); cen.forEach(([u, v], i) => (i ? ctx.lineTo(X(u), Y(v)) : ctx.moveTo(X(u), Y(v)))); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  const ids = show.alltrail ? DATA.players.map((p) => p.id) : show.trail && selected ? [selected] : [];
  for (const id of ids) {
    const p = DATA.players.find((x) => x.id === id), tl = p && trailOf(p, pt, t, id === selected ? 60 : 20);
    if (!tl || tl.length < 2) continue;
    ctx.strokeStyle = id === selected ? "#facc15" : TEAM_COL[p.team]; ctx.globalAlpha = id === selected ? 1 : 0.5; ctx.lineWidth = id === selected ? 3 : 1.5;
    ctx.beginPath(); tl.forEach((q, i) => (i ? ctx.lineTo(X(q.u), Y(q.v)) : ctx.moveTo(X(q.u), Y(q.v)))); ctx.stroke(); ctx.globalAlpha = 1;
  }
  miniHits = [];
  for (const { p, pos } of now) {
    const x = X(pos.u), y = Y(pos.v), foc = p.id === selected;
    ctx.beginPath(); ctx.arc(x, y, foc ? 12 : 10, 0, 6.2832); ctx.fillStyle = TEAM_COL[p.team]; ctx.fill();
    ctx.lineWidth = foc ? 3 : 1.5; ctx.strokeStyle = foc ? "#facc15" : p.team === "red" ? "#7f1d1d" : "#475569"; ctx.stroke();
    ctx.fillStyle = p.team === "red" ? "#fff" : "#0f172a"; ctx.font = "700 11px sans-serif"; ctx.textAlign = "center"; ctx.fillText(p.number || p.rank, x, y + 4);
    miniHits.push({ id: p.id, x, y });
  }
}
let miniHits = [];

// ---------- 画布与同步 ----------
function fitCanvas(video, canvas) {
  const r = video.getBoundingClientRect(), vw = video.videoWidth || 854, vh = video.videoHeight || 480;
  let w = r.width, h = r.height;
  const ar = vw / vh; if (w / h > ar) w = h * ar; else h = w / ar;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.style.width = w + "px"; canvas.style.height = h + "px";
  canvas.style.left = (r.width - w) / 2 + "px"; canvas.style.top = (r.height - h) / 2 + "px";
  const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
}
const main = { v: $("#mv"), c: $("#ov") }, clip = { v: $("#cv") };
function renderMain() {
  if (!DATA) return;
  fitCanvas(main.v, main.c);
  const ctx = main.c.getContext("2d"); ctx.clearRect(0, 0, main.c.width, main.c.height);
  const t = main.v.currentTime;
  drawFrame(ctx, main.c.width, main.c.height, part, t, { ...show, focus: selected });
  drawMini($("#mini"), part, t);
  const hp = halfOf(part), off = ((part - 1) % 2) * 1214.7;
  $("#clock").textContent = `${tr(hp === 1 ? "half1" : "half2")} ${mmss(off + t)}`;
}
(function loop() { renderMain(); requestAnimationFrame(loop); })();
window.addEventListener("resize", () => { renderMain(); });

function setPart(n, seekT) {
  part = n; const info = DATA.parts.find((x) => x.part === n);
  const was = !main.v.paused;
  main.v.src = info.video; main.v.load();
  main.v.addEventListener("loadedmetadata", function f() { main.v.removeEventListener("loadedmetadata", f); if (seekT != null) main.v.currentTime = seekT; if (was || seekT != null) main.v.play().catch(() => {}); });
  document.querySelectorAll("#partSeg button").forEach((b) => b.classList.toggle("on", +b.dataset.p === n));
}
function jump(pt, t) { $("#replay").scrollIntoView({ behavior: "smooth", block: "start" }); if (pt !== part) setPart(pt, t); else { main.v.currentTime = t; main.v.play().catch(() => {}); } }

function select(id) {
  selected = id === selected ? null : id; renderSel();
  document.querySelectorAll(".dist-row").forEach((r) => r.classList.toggle("sel", r.dataset.id === selected));
}
function cumDist(p, pt, t) {
  const half = halfOf(pt), rows = p.track.filter((r) => halfOf(r[0]) === half && (r[0] < pt || (r[0] === pt && r[1] <= t)) && !r[7]);
  let d = 0; for (let i = 1; i < rows.length; i++) { if (rows[i][0] !== rows[i - 1][0] || rows[i][1] - rows[i - 1][1] > 25) continue; d += Math.hypot(rows[i][2] - rows[i - 1][2], rows[i][3] - rows[i - 1][3]); }
  return Math.round(d * DATA.calib.tortuosity);
}
function renderSel() {
  const p = selected && byId()[selected], el = $("#selNote");
  if (!p) { el.textContent = tr("selHint"); return; }
  el.innerHTML = `<b style="color:#facc15">${esc(label(p))}</b> · ${esc(p.role || "")} · ${tr("dist")} ${p.stats.total_m} m<br>${esc(p.analysis?.state || "")}`;
}
$("#mini").addEventListener("click", (e) => {
  const r = e.target.getBoundingClientRect(), k = e.target.width / r.width, x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k;
  const h = miniHits.map((q) => ({ q, d: Math.hypot(q.x - x, q.y - y) })).sort((a, b) => a.d - b.d)[0];
  if (h && h.d < 20) select(h.q.id);
});
main.c.parentElement.addEventListener("click", (e) => {
  const r = main.c.getBoundingClientRect(); if (e.clientY > r.bottom - 48) return;
  const nx = (e.clientX - r.left) / r.width, ny = (e.clientY - r.top) / r.height, t = main.v.currentTime;
  const hit = DATA.players.map((p) => ({ p, pos: posAt(p, part, t) })).filter((x) => x.pos).map((x) => ({ p: x.p, d: Math.hypot((x.pos.x - nx) * r.width, (x.pos.y - x.pos.bh / 2 - ny) * r.height) })).sort((a, b) => a.d - b.d)[0];
  if (hit && hit.d < 24) select(hit.p.id);
});

// ---------- 渲染页面 ----------
const list = (a, cls) => (a?.length ? `<ul class="${cls || ""}">${a.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "");
function renderStatic() {
  document.querySelectorAll("[data-i]").forEach((e) => { if (UI[e.dataset.i]) e.textContent = tr(e.dataset.i); });
  $("#footText").innerHTML = tr("foot");
  document.documentElement.lang = LANG === "en" ? "en" : LANG === "zh-Hant" ? "zh-Hant" : "zh-CN";
  document.title = { "zh-Hans": "PitchLab 青训 · 7 vs 7 比赛重温", "zh-Hant": "PitchLab 青訓 · 7 vs 7 比賽重溫", en: "PitchLab Youth · 7 vs 7 Match Review" }[LANG];
  $("#toggles").innerHTML = [["pitch", "tPitch"], ["players", "tPlayers"], ["lines", "tLines"], ["trail", "tTrail"], ["alltrail", "tAllTrail"], ["names", "tNames"]]
    .map(([k, l]) => `<label class="tg"><input type="checkbox" data-k="${k}" ${show[k] ? "checked" : ""}>${tr(l)}</label>`).join("");
  $("#toggles").onchange = (e) => { show[e.target.dataset.k] = e.target.checked; };
}
function renderAll() {
  const D = DATA;
  $("#mTitle").textContent = D.summary?.headline || "";
  $("#mLead").textContent = D.summary?.lead || "";
  const tot = (team) => D.players.filter((p) => p.team === team).reduce((s, p) => s + p.stats.total_m, 0);
  $("#mChips").innerHTML = [`${D.pitch.L}×${D.pitch.W} m`, `${tr("red")} ${(tot("red") / 1000).toFixed(1)} km`, `${tr("white")} ${(tot("white") / 1000).toFixed(1)} km`, `${D.summary?.frames || ""}`, D.model].filter(Boolean).map((c, i) => `<span class="chip ${i === 0 ? "g" : ""}">${esc(c)}</span>`).join("");
  $("#partSeg").innerHTML = D.parts.map((x) => `<button data-p="${x.part}" class="${x.part === part ? "on" : ""}">${tr(x.half === 1 ? "half1" : "half2")} ${((x.part - 1) % 2) + 1}/2</button>`).join("");
  $("#partSeg").onclick = (e) => { const b = e.target.closest("button"); if (b) setPart(+b.dataset.p); };
  // 两队
  $("#teamCards").innerHTML = ["red", "white"].map((team) => {
    const T = D.teams[team], ts = (h) => D.teamStats?.[`${team}_${h}`] || {};
    const f = T.formation || {};
    return `<div class="card tc ${team}"><div class="card-h"><h2><i class="dot ${team === "red" ? "r" : "w"}"></i>${teamName(team)}</h2><span class="form-chip">${tr("formation")} ${esc(f[1] || "")} / ${esc(f[2] || "")}</span></div>
      <div class="kv"><div>${tr("depth")}<b>${ts(1).avg_depth_m ?? "–"} / ${ts(2).avg_depth_m ?? "–"} m</b></div><div>${tr("width")}<b>${ts(1).avg_width_m ?? "–"} / ${ts(2).avg_width_m ?? "–"} m</b></div>
      <div>${tr("backline")}<b>${ts(1).avg_back_line_m ?? "–"} / ${ts(2).avg_back_line_m ?? "–"} m</b></div><div>${tr("total")}<b>${(tot(team) / 1000).toFixed(1)} km</b></div></div>
      <h3>${tr("overview")}</h3><p>${esc(T.overview)}</p>
      <h3>${tr("strengths")}</h3>${list(T.strengths, "good-l")}<h3>${tr("problems")}</h3>${list(T.problems, "bad-l")}<h3>${tr("coaching")}</h3>${list(T.coaching, "adv-l")}</div>`;
  }).join("");
  $("#matchBody").innerHTML = `<p>${esc(D.matchup?.summary || "")}</p>${list(D.matchup?.key_findings)}`;
  // 距离
  const max = Math.max(...D.players.map((p) => p.stats.total_m), 1);
  $("#distBody").innerHTML = ["red", "white"].map((team) => `<h3>${teamName(team)}</h3>` + D.players.filter((p) => p.team === team).sort((a, b) => b.stats.total_m - a.stats.total_m).map((p) => {
    const a = p.stats[1]?.distance_m || 0, b = p.stats[2]?.distance_m || 0;
    return `<div class="dist-row" data-id="${p.id}"><span class="nm">${esc(label(p))}</span><div class="bar-t"><i style="width:${(a / max) * 100}%;background:${team === "red" ? "#ef4444" : "#e2e8f0"}"></i><i style="width:${(b / max) * 100}%;background:${team === "red" ? "#b91c1c" : "#94a3b8"}"></i></div><span class="v">${p.stats.total_m} m</span></div>`;
  }).join("")).join("") + `<p class="hint">■ ${tr("h1")} ■ ${tr("h2")}</p>`;
  $("#distBody").onclick = (e) => { const r = e.target.closest(".dist-row"); if (r) { select(r.dataset.id); $("#replay").scrollIntoView({ behavior: "smooth" }); } };
  $("#distNote").textContent = tr("distNote");
  renderFilter(); renderRoster(); renderSel();
}
let teamFilter = "all";
function renderFilter() {
  $("#teamFilter").innerHTML = ["all", "red", "white"].map((k) => `<button data-k="${k}" class="${teamFilter === k ? "on" : ""}">${tr(k)}</button>`).join("");
  $("#teamFilter").onclick = (e) => { const b = e.target.closest("button"); if (b) { teamFilter = b.dataset.k; renderFilter(); renderRoster(); } };
}
function renderRoster() {
  const ps = DATA.players.filter((p) => teamFilter === "all" || p.team === teamFilter).sort((a, b) => (a.team === b.team ? a.rank - b.rank : a.team === "red" ? -1 : 1));
  $("#roster").innerHTML = ps.map((p) => {
    const A = p.analysis || {}, c = p.clip;
    return `<article class="mp ${p.team}" data-id="${p.id}">
      <div class="h"><div class="av ${p.team === "white" ? "w" : ""}">${esc(p.number || p.rank)}</div><div><div class="nm">${esc(label(p))}</div><div class="rl">${esc(p.role || "")}</div></div><div class="dd">${p.stats.total_m} m<small>${tr("dist")}</small></div></div>
      <div class="body"><div><canvas class="heat" width="400" height="260" data-id="${p.id}"></canvas><div class="mstats"><div>${tr("h1")}<b>${p.stats[1]?.distance_m || 0}</b></div><div>${tr("h2")}<b>${p.stats[2]?.distance_m || 0}</b></div><div>${tr("avgspd")}<b>${p.stats.avg_speed_kmh}</b></div></div>
        <button class="btn sm mbtn" data-play="${p.id}">${tr("playClip")}</button></div>
      <div><h4>${tr("state")}</h4><p>${esc(A.state)}</p><h4>${tr("movement")}</h4><p>${esc(A.movement)}</p><h4>${tr("positioning")}</h4><p>${esc(A.positioning)}</p>
        ${A.actions?.length ? `<h4>${tr("keyMoments")}</h4><div class="acts">${A.actions.map((a) => `<div>${a.part && a.t != null ? `<a data-jump="${a.part}:${a.t}">${tr(halfOf(a.part) === 1 ? "half1" : "half2")} ${mmss(((a.part - 1) % 2) * 1214.7 + a.t)}</a> · ` : ""}${esc(a.note)}</div>`).join("")}</div>` : ""}
        <h4>${tr("strengths")}</h4>${list(A.strengths, "good-l")}<h4>${tr("issues")}</h4>${list(A.issues, "bad-l")}<h4>${tr("advice")}</h4>${list(A.advice, "adv-l")}</div></div></article>`;
  }).join("");
  document.querySelectorAll("canvas.heat").forEach((cv) => drawHeat(cv, byId()[cv.dataset.id]));
}
function drawHeat(cv, p) {
  const ctx = cv.getContext("2d"), W = cv.width, H = cv.height, P = DATA.pitch, m = 10, sx = (W - 2 * m) / P.L, sy = (H - 2 * m) / P.W;
  ctx.strokeStyle = "#fff8"; ctx.lineWidth = 1; ctx.strokeRect(m, m, P.L * sx, P.W * sy);
  ctx.beginPath(); ctx.moveTo(W / 2, m); ctx.lineTo(W / 2, H - m); ctx.stroke();
  const col = p.team === "red" ? "239,68,68" : "250,250,250";
  for (const r of p.track) { ctx.fillStyle = `rgba(${col},.22)`; ctx.beginPath(); ctx.arc(m + r[2] * sx, m + r[3] * sy, 9, 0, 6.2832); ctx.fill(); }
  // 统一为"向右进攻"视角不再换算,按原始球场绘制
}
$("#roster").addEventListener("click", (e) => {
  const pl = e.target.closest("[data-play]"), jp = e.target.closest("[data-jump]");
  if (pl) openClip(pl.dataset.play);
  else if (jp) { const [pt, t] = jp.dataset.jump.split(":").map(Number); jump(pt, t); }
  else { const a = e.target.closest(".mp"); if (a) select(a.dataset.id); }
});
function openClip(id) {
  const p = byId()[id], c = p.clip; if (!c) return;
  $("#modalTitle").textContent = `${label(p)} · ${tr(halfOf(c.part) === 1 ? "half1" : "half2")} ${mmss(((c.part - 1) % 2) * 1214.7 + c.start)}`;
  $("#modalHint").textContent = tr("clipHint");
  $("#cov").hidden = true;
  $("#modal").hidden = false;
  clip.v.src = c.video; clip.v.controls = true; clip.v.loop = true;
  clip.v.play().catch(() => {});
}
$("#modalClose").onclick = () => { $("#modal").hidden = true; clip.v.pause(); };
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") $("#modalClose").click(); });

// ---------- 启动 ----------
let evidence;
async function load() {
  const f = LANG === "zh-Hans" ? "match/data.json" : `match/data.${LANG}.json`;
  let d = await fetch(f).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!d && LANG !== "zh-Hans") d = await fetch("match/data.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!d) { $("#mTitle").textContent = tr("loadFail"); return; }
  DATA = d; for (const p of DATA.players) delete p._byPart;
  renderStatic(); renderAll();
  if (!main.v.src) setPart(part);
  evidence ||= createEvidencePanel($("#evidence"), DATA);
  (await evidence).update(DATA, LANG);
  await loadInference($("#inferences"), LANG);
}
const sel = $("#lang");
sel.innerHTML = Object.entries(LANGS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
{
  const nav = (navigator.language || "").toLowerCase(), q = new URLSearchParams(location.search).get("lang") || localStorage.getItem("lang");
  LANG = LANGS[q] ? q : nav.startsWith("zh") ? (/tw|hk|mo|hant/.test(nav) ? "zh-Hant" : "zh-Hans") : "en";
  sel.value = LANG;
  sel.onchange = () => { LANG = sel.value; localStorage.setItem("lang", LANG); load(); };
}
load();
