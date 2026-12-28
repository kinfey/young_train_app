const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const n = (v) => v === null || v === undefined ? "—" : esc(v);
const roles = { goalkeeper: "门将 / GK", defender: "后卫 / DF", midfielder: "中场 / MF", forward: "前锋 / FW", unknown: "未知 / Unknown" };
const teamName = (team) => team === "red" ? "红队 / Red" : "白队 / White";

function heat(cells, team, name) {
  const max = Math.max(...cells, 1);
  return `<svg viewBox="0 0 180 120" class="inference-heat" role="img" aria-label="${esc(name)} 10秒采样频次热区（不是控球热区）">
    <title>${esc(name)} · 本方球门左侧 / own goal left</title>
    ${cells.map((v, i) => `<rect x="${i % 6 * 30}" y="${Math.floor(i / 6) * 30}" width="29" height="29"
      fill="${team === "red" ? "#ef4444" : "#e2e8f0"}" opacity="${0.06 + v / max * 0.94}"><title>${v} samples</title></rect>`).join("")}
    <path d="M90 0V120" stroke="#65a30d" fill="none"/></svg>`;
}

export function renderRoleGroups(data, lang = "zh-Hans") {
  const en = lang === "en", text = (zh, english) => en ? english : zh;
  const badge = text("推断（粗略）· 低置信度", "Inference (rough) · low confidence");
  const definitions = data.roleMetricDefinitions;
  const table = (role, rows, players) => {
    const fields = [...data.roleMetricSets.common, ...data.roleMetricSets[role]];
    return `<div class="annotation-table"><table><thead><tr><th>${players ? "ID / Half" : text("球队 / 位置", "Team / role")}</th><th>${text("位置点 / 有效秒", "Samples / eligible seconds")}</th>
    ${fields.map((k) => `<th>${esc(en ? definitions[k].en : definitions[k].label)}<br>${esc(definitions[k].unit)}</th>`).join("")}
    <th>${text("角色热区", "Role heat")}</th></tr></thead><tbody>${rows.map((p) => `<tr ${players ? `data-inferred-player="${esc(p.playerId)}"` : `data-team-role="${p.team}:${role}"`} data-role="${role}">
      <th>${players ? `${esc(p.playerId)}<br>H${p.halves.join(" / H")}` : teamName(p.team)}<br>${roles[role]}<br>${badge}${p.samples ? "" : "<br>无有效样本 / No eligible samples"}</th>
      <td>${p.samples} / ${p.eligibleSeconds}s</td>
      ${fields.map((id) => {
        const m = p.metrics[id];
        return `<td data-role-metric="${id}">${n(m.value)}${m.denominator === null ? "" : `<br><small>(${n(m.numerator)} / ${n(m.denominator)})</small>`}</td>`;
      }).join("")}<td>${heat(p.heat, p.team, players ? p.playerId : `${p.team}-${role}`)}</td></tr>`).join("")}</tbody></table></div>`;
  };
  return `<h3>${text("按位置分组 · 球队汇总与全部14个临时ID", "Role groups · team summaries and all 14 temporary IDs")}</h3>
    <p class="hint">${text("同一ID如上下半场角色不同，会在相应角色组分别显示H1/H2，仅计算该角色时段，不是新增球员。相同角色跨半场合并，但不跨半场连接轨迹。球员行只显示通用指标与当前角色专属指标。",
    "IDs changing roles appear separately in the relevant H1/H2 groups, not as additional players. Same-role halves are pooled without connecting their tracks. Player rows contain only common and role-specific metrics.")}</p>
    <p class="hint">${text("括号为分子/分母；平均值按有效样本加权，高速占比按有效秒数加权。球队动作数累加个人候选段；共享防线帧去重，覆盖面积取网格并集。跨角色行不是同一人数口径，不能把人数或比例直接相加。",
    "Parentheses show numerator/denominator. Means use sample weighting; speed shares use eligible seconds. Team actions sum player candidates; shared defensive-line frames are deduplicated and grid area uses a union. Do not add role counts as unique people or sum percentages.")}</p>
    <p class="hint">${text("0%高速位移不代表没有短冲刺。若门将候选经常远离球门、单一角色覆盖几乎全场，应视作角色假设或位置关联不可靠的警示，不作个体能力评价。前锋回撤现在覆盖所有前锋角色时段，不能直接与此前仅最高位槽的次数比较。",
    "0% high-speed displacement does not mean no short sprints. A goalkeeper slot far from goal or near-full-pitch role coverage warns of weak role/track association, not player ability. Retreats now cover all forward-role stints and are not directly comparable with the previous highest-slot-only count.")}</p>
    ${["goalkeeper", "defender", "midfielder", "forward", "unknown"].map((role) => {
      const rows = data.roleProfiles.filter((p) => p.role === role);
      if (role === "unknown" && !rows.length) return "";
      return `<section class="inference-role" data-role-group="${role}"><h3>${roles[role]} · ${badge}</h3>
        ${role === "unknown" ? "" : `<h4>${text("球队分位置汇总", "Team role summaries")}</h4>${table(role, data.roleTeams.filter((p) => p.role === role), false)}`}
        <h4>${text("逐球员角色时段", "Player role stints")}</h4>${table(role, rows, true)}</section>`;
    }).join("")}
    <details><summary>${text("所有专属指标：定义、分母与局限", "Role metric definitions and denominators")}</summary>
      <p>${text("所有阈值为模拟尺度上的分析规则，不是训练标准或实测能力。高速阈值4m/s使用10秒区间平均位移，可能漏掉短冲刺；定位抖动和串人也可能虚增。出击、前压、压迫、禁区进入都是位置代理，不证明触球、防守成功或战术意图。",
      "Thresholds are analysis rules on a simulated scale, not training standards or measured ability. The 4m/s speed threshold uses 10-second mean displacement and misses short sprints; jitter/swaps can inflate it. Excursions, advances, approaches and penalty-front entries are positional proxies, not evidence of touches, defensive success or intent.")}</p>
      <div class="annotation-table"><table><thead><tr><th>${text("指标", "Metric")}</th><th>${text("定义", "Definition")}</th><th>${text("分母/聚合口径", "Denominator / aggregation")}</th></tr></thead><tbody>
      ${Object.values(definitions).map((d) => `<tr><th>${esc(d.label)} / ${esc(d.en)} (${esc(d.unit)})</th><td>${esc(d.rule)}</td><td>${esc(d.denominator)}</td></tr>`).join("")}
      </tbody></table></div></details>`;
}

export function renderInference(data, lang = "zh-Hans") {
  if (!data || data.source !== "inference" || data.version !== 1 ||
      data.confidence !== "low" || data.players?.length !== 14 || !Array.isArray(data.roleProfiles)) {
    throw new Error("Invalid inference dataset");
  }
  const en = lang === "en", text = (zh, english) => en ? english : zh;
  const badge = text("推断（粗略）· 低置信度", "Inference (rough) · low confidence");
  const position = (s) => `${n(s.meanDepthM)} / ${n(s.meanWidthM)} m`;
  const headers = (values) => `<thead><tr>${values.map((v) => `<th>${v}</th>`).join("")}</tr></thead>`;
  return `<div data-source="inference"><h2>${badge}</h2>
    <p class="hint">${text("独立于上方视频确认标签，不参与其次数、成功率、射门率或结论计算。临时ID代表每半场按平均纵深重新排序的位置槽，不是已识别个人；可能串人、漏人或包含换人。所有数字均为粗略推断，低置信度不是概率。",
    "Separate from confirmed video tags: never included in their counts, success rates, shooting rates or conclusions. Temporary IDs are positional slots re-ranked each half, not identified people. Track swaps, misses and substitutions are possible. Low confidence is qualitative, not a probability.")}</p>
    <div class="two">${data.teams.map((t) => `<article><h3>${teamName(t.team)} · ${badge}</h3>
      <p>${text("有效位置点 / 完整7人帧", "Eligible positions / complete seven-player frames")}: ${t.samples} / ${t.completeFrames}</p>
      <p>${text("采样折线路程（不外推全场）", "Sampled path, no full-match extrapolation")}: ${t.sampledPathM} m · ${text("覆盖球员秒", "player-seconds")}: ${t.playerSeconds}</p>
      <p>${text("完整帧平均纵深 / 横向位置", "Complete-frame mean depth / width")}: ${position(t)}</p>
      <p>${text("活动范围（纵深；横向）", "Range (depth; width)")}: ${t.range ? `${t.range.depth.join("–")}; ${t.range.width.join("–")} m` : "—"}</p>
      <p>${text("前锋跨线回撤候选 / 其中附近≥2名对手", "Forward retreat candidates / with ≥2 nearby opponents")}: ${t.recoveryCandidates} / ${t.defensiveContextCandidates};
      ${text("本方半场已采样时长", "sampled own-half duration")}: ${t.observedOwnHalfSeconds}s</p>
      <p>${text("回撤纵深累计 / 候选全程采样折线路程", "Cumulative retreat depth / candidate sampled path")}: ${t.retreatDepthM} / ${t.recoverySampledPathM} m</p>
      <p>${text("潜在接应连线段（不是传球）", "Potential support-link episodes (not passes)")}: ${t.supportEpisodes}</p>
      <p>${text("球权转移 / 实际传球 / 回撤后夺回 / 反击", "Possession changes / passes / post-retreat regains / counters")}: — / — / — / —</p>
      <p>${text("进入本方半场后20s队形前移≥5m候选（非反击）", "Shape advances ≥5m within 20s of own-half entry (not counters)")}: ${t.forwardShapeShifts} / ${t.forwardShapeShiftEligible}</p>
      ${data.formations.filter((f) => f.team === t.team).map((f) => `<p>${text("半场", "Half")} ${f.half}:
        ${text("站位三线分组（另加1门将假设）", "Three-line positional grouping (+ one GK hypothesis)")}: ${n(f.formation)}
        ${f.separable ? "" : text(" · 线间距不足或样本缺失，阵型不清晰", " · insufficient line separation or data")}</p>`).join("")}
      ${heat(t.heat, t.team, teamName(t.team))}</article>`).join("")}</div>
    ${renderRoleGroups(data, lang)}
    <details><summary>${text("逐次回撤候选与视频定位", "Retreat candidates and video timestamps")} · ${badge}</summary>
      <p class="hint">${text("统计该半场被分到前锋组的所有位置槽（含中锋假设），不再只统计最高位槽。跨线不证明参与防守。附近对手数只是空间情境。时长为连续两端均在本方半场的采样间隔总和；回撤纵深为起点至最深回撤点差，不是实际跑动路程。",
      "Includes every slot classified as a forward in that half, not only the highest slot. Crossing halfway is not proof of defending; nearby opponents are spatial context only. Duration sums intervals whose endpoints are both in the own half. Retreat depth is start-to-deepest displacement, not running distance.")}</p>
      <div class="annotation-table"><table>${headers(["ID", "Video", text("本方半场时长 / 回撤纵深 / 折线路程", "own-half duration / depth / path"), text("附近对手 / 结束状态", "nearby opponents / ending"), text("后20s队形前移（非反击）", "20s shape advance (not counter)"), text("参与防守 / 夺回 / 反击", "defending / regain / counter")])}
      <tbody>${data.recoveries.map((e) => `<tr><td>${esc(e.playerId)}<br>${badge}</td><td><a href="${esc(e.video)}#t=${e.start_s}" target="_blank" rel="noopener">p${e.part} ${e.start_s}–${e.end_s}s ▶</a><br>${text("进入本方半场采样", "own-half entry sample")}: ${e.entry_s}s</td>
      <td>${e.observedOwnHalfSeconds}s / ${e.retreatDepthM}m / ${e.sampledPathM}m</td><td>${e.nearbyOpponents} / ${esc(e.endReason)}</td><td>${n(e.forwardShiftM)} m</td><td>— / — / —</td></tr>`).join("")}</tbody></table></div></details>
    <details><summary>${text("潜在接应网络（不是传球网络）", "Potential support network (not a passing network)")}</summary>
      <div class="annotation-table"><table>${headers(["From", "To", text("连线段 / 采样帧", "episodes / frames"), text("置信度", "confidence")])}<tbody>
      ${data.supportLinks.map((e) => `<tr><td>${esc(e.from)}</td><td>${esc(e.to)}</td><td>${e.episodes} / ${e.sampledFrames}</td><td>${badge}</td></tr>`).join("")}</tbody></table></div></details>
    <details open><summary>${text("推断方法、覆盖范围与局限", "Inference method, coverage and limitations")}</summary>
      <p>${text("复用 data.json 的视频抽帧位置序列：既有模型定位、近似透视校正、匈牙利位置槽关联；本轮未重新运行检测。保留10秒整点，不插值，不使用旧的全场外推距离或曲折系数。使用55×35米模拟场地，米数不是真实标定；距离既可能因稀疏采样低估，也可能因身份交换和定位抖动高估。",
      "Reuses video-frame position sequences in data.json: existing model detections, approximate perspective correction and Hungarian slot association; no new detector run. Keeps exact 10-second samples only, without interpolation, old extrapolated distances or tortuosity factors. The 55×35m pitch is simulated, not measured. Sparse samples can underestimate travel; identity swaps and jitter can overestimate it.")}</p>
      <p>${text("范围：p1–p3各0–1210秒；p4保守取0–660秒，不含后段聚集或比赛状态不明画面。剔除越界、重复、缺失区间；相邻点间隔≤10秒且隐含速度≤8m/s才累计距离和覆盖秒。p1 316.8–319.68、p3 316.84–319.68秒不跨接。方向假设：红队p1/p2防守左侧、p3/p4防守右侧；仅此推断面板修正旧数据下半场方向。",
      "Scope: p1–p3 0–1210s; p4 conservatively 0–660s, excluding later gatherings/uncertain play. Rejects out-of-bounds, duplicate and missing footage samples. Distance/coverage need gaps ≤10s and implied speed ≤8m/s. Never bridges p1 316.8–319.68s or p3 316.84–319.68s. Red defends left in p1/p2, right in p3/p4; only this inference panel corrects the legacy second-half direction.")}</p>
      <p>${text("每半场按平均离本方球门纵深排序，最深守位假设为门将，最高位假设为单前锋，其余六人纵深强制三组描述站位线，非确认阵型。前锋从中线外2米回到本方中线内2米，至少连续2个本方半场样本记候选；缺帧/换段截断，不把持续回撤重复计数。低频采样可能漏回撤或误认回撤。",
      "Slots are re-ranked by mean own-goal depth each half: deepest defensive slot is the GK hypothesis, most advanced the single forward. Six outfield means are forcibly clustered into three positional lines, not a verified formation. Retreat candidates cross from 2m beyond halfway to 2m inside, with ≥2 own-half samples. Gaps/part boundaries truncate episodes; low-frequency sampling can miss or falsely identify retreats.")}</p>
      <p>${text("热区为统一10秒网格的位置频次，左为本方球门；不是控球或触球热区。接应连线：同帧红白各7个位置有效，队友距离3–15米，连线上2米内没有对手；连续帧合为一段。全队网络边只计一次；分角色中场组织指标仅计中场端点，不与全队网络混为同一口径。没有球轨迹，不能从人群移动推断实际传球、球权转移、夺回或反击，均显示未知。",
      "Heat is position frequency on a uniform 10-second grid, own goal on the left, not possession/touch heat. A potential support link requires all 14 slots, teammate separation 3–15m, and no opponent within 2m of the segment; consecutive samples form one episode. Whole-team edges count once; role-specific organization counts midfield endpoints only, a different scope. Without a ball track, actual passes, possession changes, regains and counters remain unknown.")}</p>
      <p>${text("队形前移候选另行计算：进入本方半场采样时刻至20秒后，两端均有本队7人位置且未跨缺失区间，平均离本方球门纵深增加≥5米。仅表示集体位置前移，不证明夺回球权、反击或成功进攻。",
      "A separate forward-shape proxy compares complete seven-player team centroids at own-half entry and 20s later, with no missing-footage interval. An increase ≥5m is a positional advance only, not a possession regain, counterattack or successful attack.")}</p>
      <p class="hint">${text("无样本显示0/—不代表没有发生；不可将推断回撤与确认回撤相加。旧回放叠加和旧分析面板仍是另外一套估算，不代表本面板验证了它们。", "No samples (0/—) is not evidence of absence. Never add inferred retreats to confirmed recoveries. Legacy replay overlays and analysis panels remain separate estimates, not validated by this panel.")}</p>
      <p class="hint">Source: ${esc(data.provenance.input)} · SHA-256: ${esc(data.provenance.inputSha256 || "not persisted")}</p>
    </details></div>`;
}

export async function loadInference(root, lang = "zh-Hans", fetcher = fetch) {
  try {
    const response = await fetcher("match/position-inferences.json");
    if (!response.ok) throw new Error("HTTP");
    root.innerHTML = renderInference(await response.json(), lang);
  } catch {
    root.textContent = lang === "en" ? "Rough inference data unavailable; no zero totals substituted." :
      "推断（粗略）数据加载失败，不以零值替代。";
  }
}
