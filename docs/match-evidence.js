import { validateAnnotations } from "./match-events.js";
import { renderTeamEvidence } from "./match-team-annotations.js";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const UI = {
  title: ["确认统计 · 球队与球员", "確認統計 · 球隊與球員", "Confirmed statistics · teams and players"],
  warning: ["视频标签仅覆盖已复核内容，不代表完整比赛。缺少标签不等于实际次数为零。", "視頻標籤僅涵蓋已複核內容，不代表完整比賽。缺少標籤不等於實際次數為零。", "Video tags cover reviewed evidence only, not the entire match. Missing tags do not mean zero match events."],
  audit: ["复核范围与局限（原始记录）", "複核範圍與限制（原始紀錄）", "Review coverage and limitations (original notes)"],
  error: ["视频标签加载失败，不能展示确认统计；请刷新重试。", "視頻標籤載入失敗，無法展示確認統計；請重新整理。", "Video tags could not be loaded; confirmed statistics are unavailable. Please reload."],
};

export async function createEvidencePanel(root, initialMatch) {
  let video = null;
  try {
    const response = await fetch("match/video-annotations.json");
    if (!response.ok) throw new Error("Missing video annotations");
    const data = validateAnnotations(await response.json(), initialMatch);
    if (data.source !== "video") throw new Error("Expected video evidence");
    video = data;
  } catch { video = null; }
  return {
    update(match, lang = "zh-Hans") {
      const tr = (key) => UI[key][lang === "en" ? 2 : lang === "zh-Hant" ? 1 : 0];
      if (!video) {
        root.innerHTML = `<p role="alert">${tr("error")}</p>`;
        return;
      }
      root.innerHTML = `<div class="card-h"><h2>${tr("title")}</h2></div>
        <p class="evidence-warning">${esc(video.review?.summary?.[lang] || tr("warning"))}</p>
        <details><summary>${tr("audit")}</summary><p class="hint">${esc(video.review?.method)}</p>
          <ul>${(video.review?.limitations || []).map((v) => `<li>${esc(v)}</li>`).join("")}</ul>
          <ul>${(video.review?.excluded || []).map((v) => `<li>${esc(v.video)} ${esc(v.start_s)}–${esc(v.end_s)}s · ${esc(v.candidate)} · ${esc(v.confidence)}: ${esc(v.reason)}</li>`).join("")}</ul>
        </details>
        ${renderTeamEvidence(video, lang, match)}`;
    },
  };
}
