import { playerKey, summarizeTeamEvents, summarizePlayerEvents } from "./match-team-events.js";
import { summarizeRecoveryEvents } from "./match-events.js";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const labels = {
  title: ["球队攻防 · 视频标签统计", "球隊攻防 · 視頻標籤統計", "Team attack and defense · video tags"],
  red: ["红队", "紅隊", "Red"], white: ["白队", "白隊", "White"],
  attack: ["进攻回合 / 成功率（射门回合率）", "進攻回合 / 成功率（射門回合率）", "Attacking possessions / success (shot creation)"],
  defense: ["防守夺回球权", "防守奪回球權", "Defensive possession regains"],
  tackles: ["抢断 / 成功率（防守子集）", "搶斷 / 成功率（防守子集）", "Tackles / win rate (defense subset)"],
  pass: ["传球组织（完成传球）", "傳球組織（完成傳球）", "Passing / completed passes"],
  progression: ["控球推进", "控球推進", "Controlled progression"],
  organization: ["组织发起的进攻 / 成功率", "組織發起的進攻 / 成功率", "Organized attacks / success rate"],
  shot: ["射门", "射門", "Shots"], onTarget: ["射正 / 射正率", "射正 / 射正率", "On target / accuracy"],
  goals: ["射门进球 / 转化率", "射門進球 / 轉化率", "Shot goals / conversion"],
  unknown: ["待确认", "待確認", "Unknown"], total: ["标签数", "標籤數", "Tags"],
  success: ["成功", "成功", "Success"], failure: ["失败", "失敗", "Failure"],
  goal: ["进球", "進球", "Goal"], saved: ["被扑救（射正）", "被撲救（射正）", "Saved (on target)"],
  off_target: ["射偏", "射偏", "Off target"], blocked: ["被封堵", "被封堵", "Blocked"],
  woodwork: ["中门框未进", "中門框未進", "Woodwork, no goal"],
  high: ["高", "高", "High"], medium: ["中", "中", "Medium"], low: ["低（不计入）", "低（不計入）", "Low (excluded)"],
  confidence: ["置信度", "信心程度", "Confidence"], evidence: ["视频证据", "視頻證據", "Video evidence"],
  note: ["观察备注", "觀察備註", "Observation"], outcome: ["结果", "結果", "Outcome"],
  players: ["逐球员攻防统计", "逐球員攻防統計", "Player attack and defense statistics"],
  player: ["球员 / 球衣号", "球員 / 球衣號", "Player / shirt number"],
  unknownPlayer: ["未知球员（可能包含不同人）", "未知球員（可能包含不同人）", "Unknown player(s), not necessarily the same person"],
  slot: ["位置槽；号码未核实", "位置槽；號碼未核實", "Positional slot; shirt number unverified"],
  rosterScope: ["14个临时名册条目（红白各7）：仅覆盖待核实的阵容位置，不等于已辨认14名真实个体，也不证明没有换人。号码不沿用模型推测。无法连续确认身份的事件只归入未知球员，不分摊给名册；无有效样本的条目显示0和—。", "14個臨時名冊條目（紅白各7）：僅覆蓋待核實的陣容位置，不等於已辨認14名真實個體，也不證明沒有換人。號碼不沿用模型推測。身份不明的事件只歸入未知球員；無有效樣本顯示0和—。", "14 provisional roster entries (seven per team), not 14 verified individuals or proof of no substitutions. Model-inferred shirt numbers are not used. Unidentified events remain in the unknown-player aggregate, never allocated to roster slots. Entries without eligible samples show 0 and —."],
  recovery: ["回撤 / 抢断 / 成功率", "回撤 / 搶斷 / 成功率", "Recoveries / tackles / rate"],
  striker_recovery: ["中锋回撤", "中鋒回撤", "Striker recovery"],
  counter: ["回撤反击 / 进球", "回撤反擊 / 進球", "Recovery counters / goals"],
  empty: ["暂无有效样本，不表示没有发生。", "暫無有效樣本，不表示沒有發生。", "No eligible samples; not evidence of absence."],
  scope: ["仅统计当前来源的已标注回合；不使用模型点评、跑动距离或阵型推导攻防数据。低置信度标签剔除；球队事件的未知结果不当作失败，成功率分母为结果已确认的标签。回撤抢断率沿用成功抢断/所有回撤（含待确认）。表格 ? 表示结果待确认，0 标签不代表实际未发生。选择性样本不能比较球队强弱。", "僅統計目前來源的已標註回合；不使用模型點評、跑動距離或陣型推導攻防資料。低信心標籤剔除；球隊事件未知結果不當作失敗，成功率分母為結果已確認的標籤。回撤搶斷率沿用成功搶斷/所有回撤（含待確認）。? 表示結果待確認，0 標籤不代表實際未發生。選擇性樣本不能比較球隊強弱。", "Only tagged sequences count, not model commentary, distance or formation. Low-confidence tags are excluded. Team-event rates exclude unknown outcomes; recovery tackle rate retains the existing denominator of all accepted recoveries, including unknown outcomes. ? means unknown outcome; zero tags is not evidence of absence. Selected samples cannot compare teams."],
  methodTitle: ["指标定义与分母", "指標定義與分母", "Definitions and denominators"],
  method: [
    "进攻：一次控球从获得球权至丢球、死球或进球记一回合，片段截断则结果待确认；成功=该回合产生至少一次有独立标签的射门。进攻成功率（射门回合率）=成功回合/结果明确回合。防守：一次连续的上抢、拦截或压迫记一次，成功=本队随后控制球；失败=对方继续控制；成功率=成功/结果明确防守次数。射门：一次明确向球门的攻门记一次；进球和门将扑救算射正，封堵、射偏及未进的门框球不算射正；射正率=射正/结果明确射门，转化率=射门进球/结果明确射门（不含乌龙）。传球成功=队友控制来球；推进成功=传球或带球突破至少一条防线后本队保持控制。两者成功率均为成功/结果明确尝试。组织发起进攻=有连续至少两脚完成传球或一次成功推进参与建立的完整进攻回合，每回合只计一次；成功口径同进攻。尚未确认组织来源的回合不当作非组织进攻。所有无分母的率均显示 —，不是0%。",
    "進攻：一次控球至丟球、死球或進球記一回合；成功=產生有獨立標籤的射門。進攻成功率（射門回合率）=成功/結果明確回合。防守成功=連續上搶、攔截或壓迫後本隊控制球；成功率=成功/結果明確防守次數。射正含進球及門將撲救，不含封堵、射偏及未進的門框球；射正率=射正/結果明確射門，轉化率=射門進球/結果明確射門（不含烏龍）。傳球成功=隊友控制來球；推進成功=突破至少一條防線後保持控球；成功率均為成功/結果明確嘗試。組織發起進攻=至少兩腳完成傳球或一次成功推進建立的完整進攻，每回合只記一次，成功口徑同進攻。組織來源未知不當作非組織進攻。無分母顯示 —，不是0%。",
    "Attack: a possession ends at loss, stoppage or goal; truncated sequences are unknown. Success means at least one separately tagged shot; rate = successful / known-outcome possessions. Defense: one continuous challenge, interception or press; success means controlled possession regained, failure means the opposition retains control. Shot accuracy = goals + goalkeeper saves / known-outcome shots; blocked, off-target and non-scoring woodwork shots are not on target. Conversion = shot goals / known-outcome shots (own goals excluded). Pass success means a teammate controls the ball. Progression success means retaining control after breaking at least one defensive line by pass or carry. Rates use known-outcome attempts. An organized attack is one complete possession built with at least two completed passes or one successful progression; count once, with attack success defined above. Unknown organization is not classified as unorganized. No denominator is —, never 0%.",
  ],
};

export function renderTeamEvidence(data, lang = "zh-Hans", match) {
  const index = lang === "en" ? 2 : lang === "zh-Hant" ? 1 : 0;
  const tr = (key) => labels[key][index];
  const rate = (n) => n === null ? "—" : `${n}%`;
  const teamEvents = data.teamEvents || [];
  const recoveries = data.events.map((e) => ({
    ...e, team: e.team || match.players.find((p) => p.id === e.playerId)?.team,
  }));
  const identity = (key, team) => {
    if (key === "unknown") return tr("unknownPlayer");
    if (key.startsWith("jersey:")) return `${tr(team)} #${key.split(":").at(-1)}`;
    const provisional = data.roster?.find((p) => p.id === key);
    if (provisional) return `${provisional.label} [${key}] · ${tr("slot")}`;
    const player = match.players.find((p) => p.id === key);
    const jersey = [...teamEvents, ...recoveries].find((e) => e.playerId === key && e.jerseyNumber != null)?.jerseyNumber ?? player?.number;
    return `${player?.name || key} · ${jersey == null ? tr("slot") : "#" + jersey}`;
  };
  const ratio = (r) => `${rate(r.rate)} (${r.success}/${r.success + r.failure})`;
  const resultRow = (key, r) => `<tr><th>${tr(key)}</th><td>${r.total}</td><td>${ratio(r)}</td><td>${r.unknown}</td></tr>`;
  return `<h2>${tr("title")}</h2><p class="hint">${tr("scope")}</p>
    <div class="two">${["red", "white"].map((team) => {
      const s = summarizeTeamEvents(teamEvents, team);
      const r = summarizeRecoveryEvents(recoveries.filter((e) => e.team === team));
      return `<div><h3>${tr(team)}</h3>${!s.accepted && !r.total ? `<p class="hint">${tr("empty")}</p>` : ""}
      <div class="annotation-table"><table><thead><tr><th></th><th>${tr("total")}</th><th>${tr("success")}</th><th>${tr("unknown")}</th></tr></thead><tbody>
      ${resultRow("attack", s.attacks)}${resultRow("defense", s.defense)}${resultRow("tackles", s.tackles)}
      <tr><th>${tr("shot")}</th><td>${s.shots.total}</td><td>—</td><td>${s.shots.unknown}</td></tr>
      <tr><th>${tr("onTarget")}</th><td>${s.shots.onTarget}</td><td>${rate(s.shots.onTargetRate)} (${s.shots.onTarget}/${s.shots.known})</td><td>${s.shots.unknown}</td></tr>
      <tr><th>${tr("goals")}</th><td>${s.shots.goals}</td><td>${rate(s.shots.conversionRate)} (${s.shots.goals}/${s.shots.known})</td><td>${s.shots.unknown}</td></tr>
      ${resultRow("pass", s.passes)}${resultRow("progression", s.progression)}${resultRow("organization", s.organization)}
      <tr><th>${tr("recovery")}</th><td>${r.total} / ${r.tackles}</td><td>${rate(r.successRate)} (${r.tackles}/${r.total})</td><td>${r.unknown}</td></tr>
      <tr><th>${tr("counter")}</th><td>${r.counterattacks} / ${r.goals}</td><td>—</td><td>—</td></tr>
      </tbody></table></div><p class="hint">${tr("organization")} · ${tr("unknown")}: ${s.organizationUnknown}; ${tr("low")}: ${s.excluded}</p></div>`;
    }).join("")}</div>
    <details open><summary>${tr("players")}</summary><p class="hint">${tr("rosterScope")}</p>
    ${["red", "white"].map((team) => {
      const keys = new Set([...(data.roster || match.players).filter((p) => p.team === team).map((p) => p.id),
        ...[...teamEvents, ...recoveries].filter((e) => e.team === team).map(playerKey), "unknown"]);
      return `<h3>${tr(team)}</h3><div class="annotation-table"><table><thead><tr>
      ${["player", "recovery", "counter", "attack", "defense", "tackles", "shot", "onTarget", "goals", "pass", "progression", "organization", "unknown"].map((key) => `<th>${tr(key)}</th>`).join("")}</tr></thead><tbody>
      ${[...keys].map((key) => {
        const s = summarizePlayerEvents(teamEvents, team, key);
        const r = summarizeRecoveryEvents(recoveries.filter((e) => e.team === team && playerKey(e) === key));
        const cell = (v) => `${v.total} · ${ratio(v)} · ?${v.unknown}`;
        return `<tr data-player="${esc(key)}"><th>${esc(identity(key, team))}${!s.accepted && !r.total ? `<br><span class="hint">${tr("empty")}</span>` : ""}</th>
        <td>${r.total} / ${r.tackles} / ${rate(r.successRate)} (${r.tackles}/${r.total}); ?${r.unknown}</td><td>${r.counterattacks} / ${r.goals}</td>
        <td>${cell(s.attacks)}</td><td>${cell(s.defense)}</td><td>${cell(s.tackles)}</td><td>${s.shots.total}</td>
        <td>${s.shots.onTarget} / ${rate(s.shots.onTargetRate)} (${s.shots.onTarget}/${s.shots.known})</td>
        <td>${s.shots.goals} / ${rate(s.shots.conversionRate)} (${s.shots.goals}/${s.shots.known})</td>
        <td>${cell(s.passes)}</td><td>${cell(s.progression)}</td><td>${cell(s.organization)}; ?${s.organizationUnknown}</td><td>${s.shots.unknown}</td></tr>`;
      }).join("")}</tbody></table></div>`;
    }).join("")}</details>
    <details><summary>${tr("methodTitle")}</summary><p class="hint">${tr("method")}</p></details>
    <div class="annotation-table"><table><thead><tr><th></th><th>${tr("player")}</th><th></th><th>${tr("outcome")}</th><th>${tr("confidence")}</th><th>${tr("evidence")}</th><th>${tr("note")}</th></tr></thead><tbody>
    ${[...teamEvents, ...recoveries].sort((a, b) => a.part - b.part || a.time_s - b.time_s).map((e) => {
      const video = e.video || match.parts.find((p) => p.part === e.part).video;
      const time = e.evidenceTime_s ?? e.time_s;
      return `<tr><td>${tr(e.team)}</td><td>${esc(identity(playerKey(e), e.team))}</td><td>${tr(e.type)}</td><td>${tr(e.outcome || e.tackle)}</td><td>${tr(e.confidence || "unknown")}</td>
      <td><a href="${esc(video)}#t=${time}" target="_blank" rel="noopener">${esc(video)} · ${time}s ▶</a><br>p${e.part} ${e.time_s}–${e.end_s ?? e.time_s}s</td><td>${esc(e.note)}</td></tr>`;
    }).join("")}
    </tbody></table></div>`;
}
