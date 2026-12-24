const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (v) => (v == null || v === "" || isNaN(Number(v)) ? null : Math.max(0, Math.min(100, Math.round(Number(v)))));
const show = (v) => (num(v) == null ? "—" : num(v));
const color = (v) => (v == null ? "#64748b" : v >= 80 ? "#22c55e" : v >= 65 ? "#a3e635" : v >= 50 ? "#f59e0b" : "#ef4444");
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const list = (a, ord) => (Array.isArray(a) && a.length ? `<${ord ? "ol" : "ul"} class="list ${ord ? "num" : ""}">${a.map((x) => `<li>${esc(typeof x === "string" ? x : JSON.stringify(x))}</li>`).join("")}</${ord ? "ol" : "ul"}>` : `<p class='hint'>${t('无')}</p>`);
const SEGCOLORS = ["#22c55e", "#38bdf8", "#a78bfa", "#f59e0b", "#f472b6", "#a3e635", "#fb7185", "#2dd4bf"];

let DATA, REF, ANN, TRK, PLAYERS = [], sortKey = "overall", heatSort = null;

const nm = (id) => (DATA?.names && DATA.names[id]) || id;
const dims = (p) => ({
  plan: num(p.plan_execution?.score), tech: num(p.technique?.score),
  quality: num(p.quality?.score), safety: num(p.safety?.score),
});
const overall = (p) => { const v = Object.values(dims(p)).filter((x) => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
const shortName = (id) => (id.match(/\d+/) || [id.slice(0, 2)])[0];

// ---------- 通用组件 ----------
const bar = (label, v) => { v = num(v); return `<div class="bar"><div class="row"><span>${esc(label)}</span><b>${v ?? "—"}</b></div><div class="t"><i style="width:${v ?? 0}%;--c:${color(v)}"></i></div></div>`; };
const ring = (label, v, sub) => { v = num(v); return `<div class="kpi"><div class="ring" style="--v:${v ?? 0};--c:${color(v)}"><span>${v ?? "—"}</span></div><div><b>${esc(label)}</b><small>${esc(sub)}</small></div></div>`; };

function radar(svg, series) {
  const labels = [t("计划执行"), t("技术规范"), t("完成质量"), t("安全纪律")], cx = 150, cy = 130, R = 88;
  const pt = (i, r) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 4; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; };
  let g = [25, 50, 75, 100].map((l) => `<polygon points="${[0, 1, 2, 3].map((i) => pt(i, (R * l) / 100).join(",")).join(" ")}" fill="none" stroke="#1f3a2b"/>`).join("");
  g += [0, 1, 2, 3].map((i) => `<line x1="${cx}" y1="${cy}" x2="${pt(i, R)[0]}" y2="${pt(i, R)[1]}" stroke="#1f3a2b"/><text x="${pt(i, R + 18)[0]}" y="${pt(i, R + 18)[1] + 4}" fill="#8aa596" font-size="12" text-anchor="middle">${labels[i]}</text>`).join("");
  series.forEach((s) => {
    const pts = s.v.map((v, i) => pt(i, (R * (v ?? 0)) / 100).join(",")).join(" ");
    g += `<polygon points="${pts}" fill="${s.c}33" stroke="${s.c}" stroke-width="2"/>` + s.v.map((v, i) => `<circle cx="${pt(i, (R * (v ?? 0)) / 100)[0]}" cy="${pt(i, (R * (v ?? 0)) / 100)[1]}" r="3" fill="${s.c}"/>`).join("");
  });
  svg.innerHTML = g;
}

// ---------- 总览 ----------
function renderOverview() {
  const r = DATA.result, s = r.session || {}, sc = s.scores || {}, pe = r.plan_execution || {};
  $("#modelTag").textContent = DATA.model || "gpt-6.3-astra";
  $("#drillName").textContent = s.drill_name || t("训练分析");
  $("#drillNote").textContent = s.drill_normative || "";
  $("#heroChips").innerHTML = [
    `<span class="chip g">${esc(s.drill_category || t("训练"))}</span>`,
    `<span class="chip">${t("时长")} ${mmss(DATA.duration || 0)}</span>`,
    `<span class="chip">${t("检测球员")} ${esc(s.player_count_detected ?? PLAYERS.length)}</span>`,
    `<span class="chip">${t("规范度")} ${show(s.drill_normative_score)}</span>`,
    `<span class="chip">${t("抽样")} ${esc(DATA.frameCount || "—")} ${t("帧")}</span>`,
  ].join("");
  $("#kpis").innerHTML = ring(t("计划执行率"), sc.plan_execution, t("项目 / 时长 / 顺序")) + ring(t("技术动作规范"), sc.technique, t("关键动作标准度")) + ring(t("训练完成质量"), sc.completion_quality, t("完成率 + 对抗强度")) + ring(t("安全与纪律"), sc.safety_discipline, t("危险动作 / 场地 / 秩序"));
  radar($("#teamRadar"), [{ c: "#22c55e", v: [sc.plan_execution, sc.technique, sc.completion_quality, sc.safety_discipline].map(num) }]);
  $("#planBars").innerHTML = bar(t("项目匹配"), pe.project_match) + bar(t("时长匹配"), pe.duration_match) + bar(t("顺序匹配"), pe.order_match);
  $("#planFindings").innerHTML = (pe.findings || []).map((f) => `<li>${esc(f)}</li>`).join("");
  const segs = s.segments || [];
  $("#segTable").innerHTML = `<tr><th>${t("时间")}</th><th>${t("环节")}</th><th>${t("备注")}</th></tr>` + segs.map((g, i) => `<tr><td><a href="#" class="seek" data-t="${g.start_s || 0}" style="color:${SEGCOLORS[i % 8]}">${mmss(g.start_s || 0)}–${mmss(g.end_s || 0)}</a></td><td>${esc(g.name)}</td><td>${esc(g.note)}</td></tr>`).join("");
  const total = DATA.duration || Math.max(...segs.map((g) => g.end_s || 0), 1);
  $("#timeline").innerHTML = segs.map((g, i) => `<div class="seg-b" data-t="${g.start_s || 0}" title="${esc(g.name)}" style="width:${(((g.end_s || 0) - (g.start_s || 0)) / total) * 100}%;background:${SEGCOLORS[i % 8]}"></div>`).join("") + `<div class="cursor" id="cursor" style="left:0"></div>`;
  $("#tlLegend").innerHTML = segs.map((g, i) => `<span><i style="background:${SEGCOLORS[i % 8]}"></i>${esc(g.name)}</span>`).join("");
  $("#improvements").innerHTML = (s.improvements || []).map((x) => `<li>${esc(x)}</li>`).join("");
  $("#nextPlan").innerHTML = `<tr><th>${t("项目")}</th><th>${t("时长")}</th><th>${t("重点")}</th></tr>` + (s.next_session_plan || []).map((g) => `<tr><td>${esc(g.drill)}</td><td>${esc(g.minutes)}′</td><td>${esc(g.focus)}</td></tr>`).join("");
  const mv = $("#mainVideo");
  mv.ontimeupdate = () => { const c = $("#cursor"); if (c && mv.duration) c.style.left = (mv.currentTime / mv.duration) * 100 + "%"; };
}

// ---------- 热力图 + 球员卡 ----------
function renderHeat() {
  const cols = [["plan", t("计划")], ["tech", t("技术")], ["quality", t("质量")], ["safety", t("安全")], ["overall", t("综合")]];
  const rows = PLAYERS.map((p) => ({ p, ...dims(p), overall: overall(p) }));
  if (heatSort) rows.sort((a, b) => (b[heatSort] ?? -1) - (a[heatSort] ?? -1));
  $("#heat").innerHTML = `<tr><th>${t("球员")}</th><th>${t("位置")}</th>${cols.map(([k, l]) => `<th data-k="${k}">${l}${heatSort === k ? " ↓" : ""}</th>`).join("")}</tr>` +
    rows.map((r) => `<tr><td class="p" data-id="${esc(r.p.id)}">${esc(nm(r.p.id))}</td><td>${esc(r.p.role || "")}</td>${cols.map(([k]) => { const v = r[k]; return `<td class="s" style="background:${color(v)}2e;color:${color(v)}">${v ?? "—"}</td>`; }).join("")}</tr>`).join("");
}

function renderRoster() {
  const rows = PLAYERS.map((p) => ({ p, ...dims(p), overall: overall(p) })).sort((a, b) => (b[sortKey] ?? -1) - (a[sortKey] ?? -1));
  $("#roster").innerHTML = rows.map((r) => {
    const m = (l, v) => `<div>${l}<b style="color:${color(v)}">${v ?? "—"}</b><div class="t"><i style="width:${v ?? 0}%;--c:${color(v)}"></i></div></div>`;
    return `<button class="pc" data-id="${esc(r.p.id)}"><div class="h"><div class="av">${esc(shortName(r.p.id))}</div><div><div class="nm">${esc(nm(r.p.id))}</div><div class="rl">${esc(r.p.role || "")}</div></div><div class="ov" style="color:${color(r.overall)}">${r.overall ?? "—"}</div></div>
      <div class="mini">${m(t("计划"), r.plan)}${m(t("技术"), r.tech)}${m(t("质量"), r.quality)}${m(t("安全"), r.safety)}</div></button>`;
  }).join("");
}

// ---------- 安全 ----------
function renderSafety() {
  const ev = DATA.result.safety_events || [];
  const danger = PLAYERS.filter((p) => (p.safety?.dangerous_moves || []).length);
  let h = "";
  if (ev.length) h += `<div class="tablewrap"><table><tr><th>${t("时间")}</th><th>${t("球员")}</th><th>${t("类型")}</th><th>${t("详情 / 建议")}</th></tr>${ev.map((e) => `<tr><td>${mmss(e.time_s || 0)}</td><td>${esc(nm(e.player))}</td><td><span class="chip bad">${esc(e.type)}</span></td><td>${esc(e.detail)}<br><span class="fix">${esc(e.advice)}</span></td></tr>`).join("")}</table></div>`;
  else h += `<div class="safe-ok">✔ ${t("抽样画面中未发现明确的危险动作。")}</div>`;
  const notes = PLAYERS.filter((p) => p.safety?.comment).slice(0, 6);
  if (danger.length) h += `<h3>${t("球员提示")}</h3>` + danger.map((p) => `<p><b>${esc(nm(p.id))}</b> ${p.safety.dangerous_moves.map((d) => `<span class="chip bad">${esc(d)}</span>`).join(" ")}</p>`).join("");
  h += `<h3>${t("场地 / 集合秩序观察")}</h3>` + list(notes.map((p) => `${nm(p.id)}: ${[p.safety.field_discipline, p.safety.assembly_order].filter(Boolean).join(" ｜ ")}`));
  $("#safetyBody").innerHTML = h;
}

// ---------- 球员详情 ----------
function openPlayer(id) {
  window.__openId = id;
  const p = PLAYERS.find((x) => x.id === id); if (!p) return;
  const pe = p.plan_execution || {}, tc = p.technique || {}, q = p.quality || {}, s = p.safety || {};
  const acts = (tc.actions || []).map((a) => {
    const sd = num(a.standard);
    return `<div class="act ${sd != null && sd < 60 ? "low" : sd != null && sd < 80 ? "mid" : ""}"><b>${esc(a.action)}</b> · ${t("标准度")} ${sd ?? t("画面不足")}${a.time_s != null ? ` · <a href="#" class="seek" data-t="${a.time_s}" data-close>${mmss(a.time_s)}</a>` : ""}
      ${a.issue ? `<div>${t("问题")}: ${esc(a.issue)}</div>` : ""}${a.correction ? `<div class="fix">${t("纠正")}: ${esc(a.correction)}</div>` : ""}</div>`;
  }).join("") || `<p class='hint'>${t('画面不足,无法判断')}</p>`;
  $("#drawerBody").innerHTML = `
    <div class="dh"><div class="av">${esc(shortName(p.id))}</div><div><h2>${esc(nm(p.id))}</h2><div class="chips"><span class="chip">${esc(p.role || t("未知"))}</span><span class="chip g">${t("综合")} ${overall(p) ?? "—"}</span></div></div></div>
    <div class="dgrid">
      <div class="box"><h3>${t("四维雷达")}</h3><svg id="pRadar" viewBox="0 0 300 260" class="radar"></svg></div>
      <div class="box"><h3>① ${t("计划执行率")}</h3>${bar(t("综合"), pe.score)}${bar(t("项目"), pe.project)}${bar(t("时长"), pe.duration)}${bar(t("顺序"), pe.order)}<p>${esc(pe.comment)}</p></div>
      <div class="box"><h3>③ ${t("完成质量")}</h3>${bar(t("完成率"), q.completion_rate)}${bar(t("对抗强度"), q.intensity)}<p>${esc(q.comment)}</p></div>
      <div class="box"><h3>④ ${t("安全与纪律")} · ${show(s.score)}</h3>${(s.dangerous_moves || []).length ? s.dangerous_moves.map((d) => `<span class="chip bad">${esc(d)}</span>`).join(" ") : `<p class='hint'>${t('未发现危险动作')}</p>`}<p>${t("场地")}: ${esc(s.field_discipline)}<br>${t("集合秩序")}: ${esc(s.assembly_order)}<br>${esc(s.comment)}</p></div>
    </div>
    <div class="box" style="margin-top:12px"><h3>② ${t("技术动作规范")} · ${show(tc.score)}</h3>${acts}</div>
    <div class="box" style="margin-top:12px"><h3>${t("关键片段")}</h3><div class="clips" id="clipsBox"></div></div>
    <div class="dgrid" style="margin-top:12px"><div class="box"><h3>${t("优点")}</h3>${list(p.strengths)}</div><div class="box"><h3>${t("改进建议")}</h3>${list(p.improvements)}</div></div>`;
  const d = dims(p), sc = DATA.result.session?.scores || {};
  radar($("#pRadar"), [{ c: "#64748b", v: [sc.plan_execution, sc.technique, sc.completion_quality, sc.safety_discipline].map(num) }, { c: "#a3e635", v: [d.plan, d.tech, d.quality, d.safety] }]);
  renderClips(p, $("#clipsBox"));
  $("#drawer").hidden = false; document.body.style.overflow = "hidden"; $(".drawer-box").scrollTop = 0;
}
function closeDrawer() {
  window.__openId = null; if (stopReel) stopReel(); $("#drawer").hidden = true; document.body.style.overflow = ""; }

// ---------- 关键片段(定位 + 标注) ----------
const imgCache = {};
const loadImg = (src) => (imgCache[src] ??= new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; }));
const segmentAt = (t) => ((DATA.result.session?.segments || []).find((x) => t >= x.start_s && t <= x.end_s) || {}).name || "";

function styleFor(player, t0) {
  const refEvents = REF.result.safety_events || [];
  const idx = refEvents.findIndex((e) => e.player && (player.id.includes(e.player) || e.player.includes(player.id)) && Math.abs((e.time_s || 0) - t0) <= 30);
  if (idx >= 0) { const ev = (DATA.result.safety_events || [])[idx] || refEvents[idx]; return { kind: "safety", note: `${ev.type}: ${ev.detail}` }; }
  const act = ((player.technique || {}).actions || []).filter((a) => a.time_s != null).sort((a, b) => Math.abs(a.time_s - t0) - Math.abs(b.time_s - t0))[0];
  if (act && Math.abs(act.time_s - t0) <= 30) return { kind: "tech", note: `${act.action}${num(act.standard) != null ? " (" + t("标准度") + " " + num(act.standard) + ")" : ""}${act.issue ? ": " + act.issue : ""}`, fix: act.correction };
  return { kind: "pos", note: "" };
}

async function drawClip(canvas, frame, box, kind) {
  const img = await loadImg(frame.image);
  const [x, y, w, h] = box.bbox, W = img.naturalWidth, H = img.naturalHeight;
  const cx = (x + w / 2) * W, cy = (y + h / 2) * H, side = Math.max(w * W, h * H) * 2.6 + 50;
  const cw = Math.min(W, side * 1.6), ch = Math.min(H, side);
  const sx = Math.max(0, Math.min(W - cw, cx - cw / 2)), sy = Math.max(0, Math.min(H - ch, cy - ch / 2));
  canvas.width = 640; canvas.height = Math.round((640 * ch) / cw);
  const k = 640 / cw, g = canvas.getContext("2d");
  g.drawImage(img, sx, sy, cw, ch, 0, 0, canvas.width, canvas.height);
  const bx = (x * W - sx) * k, by = (y * H - sy) * k, bw = w * W * k, bh = h * H * k, pad = 6;
  g.lineWidth = 3;
  if (kind === "tech") { g.strokeStyle = "#22c55e"; g.beginPath(); g.ellipse(bx + bw / 2, by + bh / 2, bw * 0.9 + pad, bh * 0.7 + pad, 0, 0, Math.PI * 2); g.stroke(); }
  else if (kind === "safety") { g.strokeStyle = "#ef4444"; g.setLineDash([8, 5]); g.lineWidth = 4; g.strokeRect(bx - pad, by - pad, bw + pad * 2, bh + pad * 2); g.setLineDash([]); }
  else { g.strokeStyle = "#38bdf8"; g.strokeRect(bx - pad, by - pad, bw + pad * 2, bh + pad * 2); }
  const mw = 170, mh = Math.round((170 * H) / W);
  g.drawImage(img, 0, 0, W, H, canvas.width - mw - 6, 6, mw, mh);
  g.strokeStyle = "#fff"; g.lineWidth = 1; g.strokeRect(canvas.width - mw - 6, 6, mw, mh);
  g.fillStyle = kind === "safety" ? "#ef4444" : kind === "tech" ? "#22c55e" : "#38bdf8";
  g.beginPath(); g.arc(canvas.width - mw - 6 + (x + w / 2) * mw, 6 + (y + h / 2) * mh, 5, 0, Math.PI * 2); g.fill();
}

// ---------- 合成回放(球员全部片段连续播放 + 框图标注) ----------
const VERDICT = { good: "#22c55e", issue: "#ef4444", pos: "#38bdf8" };
function verdictOf(st) {
  if (st.kind === "safety") return "issue";
  if (st.kind === "tech") { const m = /\((?:[^)]*?)(\d+)\)/.exec(st.note); return m && +m[1] >= 80 ? "good" : "issue"; }
  return "pos";
}
const VLABEL = () => ({ good: "✔ " + t("优点"), issue: "✖ " + t("问题"), pos: "▭ " + t("环节位置") });
let stopReel = null;
// 逐帧跟踪轨迹(tools/track.py 生成,0.1s 一个点),在相邻点之间线性插值
function boxAt(it, time) {
  const tr = (TRK || {})[it.f.clip]?.[it.b.id];
  if (!tr) return it.b.bbox;
  const p = Math.max(0, Math.min(tr.length - 1, time * 10)), i = Math.floor(p), j = Math.min(tr.length - 1, i + 1), a = p - i;
  return tr[i].map((v, k) => v + (tr[j][k] - v) * a);
}

function renderReel(player, items, el) {
  if (stopReel) stopReel();
  items.forEach((it) => { it.v = verdictOf(it.st); });
  el.innerHTML = `<div class="reel-stage"><video playsinline muted preload="auto"></video><canvas width="1280" height="720"></canvas></div>
    <div class="reel-ctl"><button class="btn sm" type="button" data-rp>▶</button><button class="btn sm" type="button" data-rprev>⏮</button><button class="btn sm" type="button" data-rnext>⏭</button>
      <label class="reel-zoom"><input type="checkbox" data-rz> ${t("放大球员")}</label><span class="reel-time"></span></div>
    <div class="reel-tl">${items.map((it, i) => `<button type="button" data-ri="${i}" class="v-${it.v}" title="${mmss(it.f.t)}"><span>${mmss(it.f.t)}</span></button>`).join("")}</div>
    <div class="reel-note"></div>
    <div class="legend"><span class="lg good">✔ ${t("优点")}</span><span class="lg issue">✖ ${t("问题")}</span><span class="lg pos">▭ ${t("环节位置")}</span></div>`;
  const vid = el.querySelector("video"), cv = el.querySelector("canvas"), g = cv.getContext("2d"), note = el.querySelector(".reel-note");
  const zoom = el.querySelector("[data-rz]"), btn = el.querySelector("[data-rp]"), tm = el.querySelector(".reel-time");
  const tl = [...el.querySelectorAll(".reel-tl button")];
  let cur = 0, alive = true, raf = 0;
  const load = (i, play = true) => {
    cur = (i + items.length) % items.length; const it = items[cur];
    vid.src = it.f.clip; vid.currentTime = 0; if (play) vid.play().catch(() => {});
    tl.forEach((b, k) => b.classList.toggle("on", k === cur));
    note.innerHTML = `<b style="color:${VERDICT[it.v]}">${VLABEL()[it.v]}</b> · <b>${mmss(it.f.t)}</b> ${it.seg ? "· " + esc(it.seg) : ""}
      ${it.st.note ? `<div>${esc(it.st.note)}</div>` : ""}${it.st.fix ? `<div class="fix">${t("纠正")}: ${esc(it.st.fix)}</div>` : ""}`;
  };
  const draw = () => {
    if (!alive) return; raf = requestAnimationFrame(draw);
    const it = items[cur], [x, y, w, h] = boxAt(it, vid.currentTime || 0), W = cv.width, H = cv.height, c = VERDICT[it.v];
    let sx = 0, sy = 0, sw = vid.videoWidth || W, sh = vid.videoHeight || H;
    if (zoom.checked && sw) {
      const cw = Math.max(sw * 0.3, w * sw * 6), ch = cw * 9 / 16, cx = (x + w / 2) * sw, cy = (y + h / 2) * sh;
      sw = Math.min(sw, cw); sh = sw * 9 / 16; sx = Math.max(0, Math.min((vid.videoWidth) - sw, cx - sw / 2)); sy = Math.max(0, Math.min(vid.videoHeight - sh, cy - sh / 2));
    }
    if (vid.readyState >= 2) g.drawImage(vid, sx, sy, sw, sh, 0, 0, W, H); else { g.fillStyle = "#000"; g.fillRect(0, 0, W, H); }
    const vw = vid.videoWidth || W, vh = vid.videoHeight || H, k = W / sw;
    const bx = (x * vw - sx) * k, by = (y * vh - sy) * k, bw = w * vw * k, bh = h * vh * k, pad = 8;
    g.lineWidth = 4; g.strokeStyle = c;
    if (it.v === "issue") g.setLineDash([12, 7]);
    g.strokeRect(bx - pad, by - pad, bw + pad * 2, bh + pad * 2); g.setLineDash([]);
    const label = `${shortName(player.id)}  ${it.v === "good" ? "✔" : it.v === "issue" ? "✖" : ""} ${it.st.kind === "tech" ? (it.st.note || "").split(/[(:]/)[0].trim() : ""}`.trim();
    g.font = "bold 24px sans-serif"; const lw = g.measureText(label).width + 16, ly = Math.max(0, by - pad - 32);
    g.fillStyle = c; g.fillRect(bx - pad, ly, lw, 30); g.fillStyle = "#fff"; g.fillText(label, bx - pad + 8, ly + 23);
    g.font = "bold 26px sans-serif"; g.fillStyle = "rgba(0,0,0,.6)"; g.fillRect(0, H - 40, 170, 40); g.fillStyle = "#fff"; g.fillText(`${cur + 1}/${items.length}  ${mmss(it.f.t)}`, 10, H - 11);
    const tot = items.length * 8, pos = cur * 8 + (vid.currentTime || 0); tm.textContent = `${mmss(pos)} / ${mmss(tot)}`;
    btn.textContent = vid.paused ? "▶" : "⏸";
  };
  vid.addEventListener("ended", () => { if (cur < items.length - 1) load(cur + 1); });
  btn.addEventListener("click", () => (vid.paused ? vid.play() : vid.pause()));
  el.querySelector("[data-rprev]").addEventListener("click", () => load(cur - 1));
  el.querySelector("[data-rnext]").addEventListener("click", () => load(cur + 1));
  tl.forEach((b) => b.addEventListener("click", () => load(+b.dataset.ri)));
  stopReel = () => { alive = false; cancelAnimationFrame(raf); vid.pause(); vid.removeAttribute("src"); stopReel = null; };
  load(0, false); draw();
}

const KIND = () => ({ tech: "◯ " + t("技术动作"), pos: "▭ " + t("环节位置"), safety: "⬚ " + t("安全风险") });
function renderClips(player, el) {
  if (!ANN) { el.innerHTML = "<p class='hint'>"+t('暂无片段数据')+"</p>"; return; }
  const hits = ANN.frames.map((f) => ({ f, b: (f.boxes || []).find((b) => b.id === player.id && b.bbox && (b.confidence ?? 1) >= 0.5) })).filter((x) => x.b);
  if (!hits.length) { el.innerHTML = `<p class='hint'>${t("该球员在抽样画面中未能可靠定位")}</p>`; return; }
  const items = hits.map(({ f, b }) => ({ f, b, st: styleFor(player, f.t), seg: segmentAt(f.t) })).sort((p, q) => p.f.t - q.f.t);
  el.innerHTML = `<div id="reel" class="reel"></div><h4 class="reel-h">${t("分段片段")}</h4><div class="legend"><span class="lg tech">◯ ${t("技术动作")}</span><span class="lg pos">▭ ${t("环节位置")}</span><span class="lg safety">⬚ ${t("安全风险")}</span></div><div class="clipgrid">${hits.map(() => `<figure class="clip"><canvas></canvas><figcaption></figcaption></figure>`).join("")}</div>`;
  renderReel(player, items, el.querySelector("#reel"));
  el.querySelectorAll(".clip").forEach(async (fig, i) => {
    const { f, b } = hits[i], st = styleFor(player, f.t), seg = segmentAt(f.t);
    await drawClip(fig.querySelector("canvas"), f, b, st.kind);
    fig.querySelector("figcaption").innerHTML = `<b>${mmss(f.t)}</b> ${seg ? "· " + esc(seg) : ""} <span class="mk ${st.kind}">${KIND()[st.kind]}</span>
      ${st.note ? `<div>${esc(st.note)}</div>` : ""}${st.fix ? `<div class="fix">${t("纠正")}: ${esc(st.fix)}</div>` : ""}
      <button class="btn sm" type="button" data-play>▶ ${t("播放片段")}</button><button class="btn sm" type="button" data-jump>${t("跳到主视频")}</button>`;
    fig.querySelector("[data-play]").addEventListener("click", () => {
      $("#modalTitle").textContent = `${nm(player.id)} · ${mmss(f.t)} ${seg}`;
      const v = $("#modalVideo"); v.src = f.clip; v.currentTime = 0; v.play().catch(() => {}); $("#modal").hidden = false;
    });
    fig.querySelector("[data-jump]").addEventListener("click", () => { closeDrawer(); const mv = $("#mainVideo"); mv.currentTime = f.t; mv.play().catch(() => {}); mv.scrollIntoView({ block: "center", behavior: "smooth" }); });
  });
}

// ---------- 七人场测算 ----------
function calcPitch() {
  const L = +$("#pL").value, W = +$("#pW").value, n = +$("#pN").value, sub = +$("#pS").value, T = +$("#pT").value, age = $("#pAge").value;
  const onPitch = n * 2, area = L * W, per = area / onPitch;
  const ball = { U8: 3, U10: 4, U12: 4, U14: 5 }[age], touches = { U8: 600, U10: 700, U12: 800, U14: 900 }[age];
  const squad = n + sub, balls = Math.ceil(squad * 0.5) + 2, stations = Math.max(2, Math.floor(squad / 4));
  const metrics = [
    [t("场地面积"), area + " m²"], [t("人均活动面积"), per.toFixed(0) + " m² / " + t("人")], [t("上场人数"), onPitch + " " + t("人") + " (" + n + "v" + n + ")"],
    [t("单队阵容"), squad + " " + t("人")], [t("比赛用球"), t("#号球").replace("#", ball)], [t("建议球数(技术环节)"), balls + " " + t("个")],
    [t("每人基础触球目标"), "≈ " + touches + " " + t("次/节")], [t("每分钟人均触球"), (touches / T).toFixed(1) + " " + t("次")], [t("分站练习站点"), stations + " " + t("个")],
    [t("标志桶"), Math.ceil(squad * 2.5) + " " + t("个")], [t("分队服"), t("件×2色").replace("#", Math.ceil(squad / 2))], [t("4v4 小场"), t("约 # m² × 3 块").replace("#", Math.round(area / 3))],
  ];
  $("#pitchOut").innerHTML = metrics.map(([k, v]) => `<div class="m"><small>${k}</small><b>${v}</b></div>`).join("") +
    `<svg class="pitchsvg" viewBox="0 0 ${L} ${W}" style="grid-column:1/-1"><rect width="${L}" height="${W}" fill="#1f7a3f" stroke="#fff" stroke-width=".4"/><line x1="${L / 2}" x2="${L / 2}" y1="0" y2="${W}" stroke="#fff" stroke-width=".3"/><circle cx="${L / 2}" cy="${W / 2}" r="4" fill="none" stroke="#fff" stroke-width=".3"/><rect x="0" y="${W / 2 - 6}" width="6" height="12" fill="none" stroke="#fff" stroke-width=".3"/><rect x="${L - 6}" y="${W / 2 - 6}" width="6" height="12" fill="none" stroke="#fff" stroke-width=".3"/><text x="${L / 2}" y="${W - 1.5}" fill="#fff" font-size="2.6" text-anchor="middle">${L}m × ${W}m</text></svg>`;
}

// ---------- 启动 ----------
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-t]"); if (!el || !(el.classList.contains("seek") || el.classList.contains("seg-b"))) return;
  e.preventDefault(); const mv = $("#mainVideo"); mv.currentTime = Number(el.dataset.t); mv.play().catch(() => {}); mv.scrollIntoView({ block: "center", behavior: "smooth" });
});
document.addEventListener("click", (e) => {
  const c = e.target.closest("[data-id]"); if (c) openPlayer(c.dataset.id);
  if (e.target.closest("[data-close]")) closeDrawer();
  const th = e.target.closest("#heat th[data-k]"); if (th) { heatSort = th.dataset.k; renderHeat(); }
  const sb = e.target.closest("#sortSeg button"); if (sb) { sortKey = sb.dataset.k; document.querySelectorAll("#sortSeg button").forEach((b) => b.classList.toggle("on", b === sb)); renderRoster(); }
});
$("#modalClose").addEventListener("click", () => { $("#modalVideo").pause(); $("#modal").hidden = true; });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { $("#modal").hidden = true; closeDrawer(); } });
document.querySelectorAll("#pitch input,#pitch select").forEach((e) => e.addEventListener("input", calcPitch));
calcPitch();

const navIO = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + en.target.id)); }), { rootMargin: "-40% 0px -55% 0px" });
["overview", "players", "safety", "advice", "pitch"].forEach((id) => navIO.observe(document.getElementById(id)));

async function loadData() {
  const get = (f) => fetch(f).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!REF) REF = await get("sample-dji.json");
  if (TRK === undefined) TRK = await get("sample-dji-tracks.json");
  if (ANN === undefined) ANN = await get("sample-dji-annot.json");
  const file = LANG === "zh-Hans" ? null : `sample-dji.${LANG}.json`;
  DATA = (file && (await get(file))) || REF;
  PLAYERS = DATA.result.players || [];
}

async function render() {
  try {
    await loadData();
    renderOverview(); renderHeat(); renderRoster(); renderSafety(); calcPitch();
    if (!$("#drawer").hidden && window.__openId) openPlayer(window.__openId);
  } catch (e) { $("#drillName").textContent = t("报告加载失败") + ": " + e.message; }
}

onLangChange(render);
(async () => {
  initLang();
  await render();
  const m = decodeURIComponent(location.hash).match(/^#player=(.+)$/); if (m) openPlayer(m[1]);
})();
