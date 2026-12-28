const r = (n) => Math.round(n * 10) / 10;
const sum = (a) => a.reduce((n, v) => n + v, 0);
const average = (a) => a.length ? sum(a) / a.length : null;
const key = (p) => `${p.part}:${p.time}`;
const metric = (value, numerator = null, denominator = null) =>
  ({ value: value === null ? null : r(value), numerator, denominator, confidence: "low" });
const total = (a) => metric(sum(a));
const avg = (a) => metric(average(a), r(sum(a)), a.length);
const percent = (n, d) => metric(d ? n / d * 100 : null, n, d);

export const ROLE_METRICS = {
  common: ["pathM", "highSpeedShare", "meanDepth", "meanWidth"],
  goalkeeper: ["goalDistance", "excursions", "excursionPeak", "depthSpan", "widthSpan", "defenderGap"],
  defender: ["lineHeight", "lineWidth", "compactness", "pushes", "drops", "lateralM", "midfielderGap"],
  midfielder: ["gridArea", "attackingShare", "defendingShare", "pushes", "drops", "forwardLinks", "defenderLinks", "lateralM", "lateralSwitches"],
  forward: ["recoveries", "ownHalfSeconds", "retreatDepth", "frontEntries", "wideRuns", "widthSpan", "pressingRuns"],
  unknown: [],
};
const definition = (label, en, unit, rule, denominator) => ({ label, en, unit, rule, denominator });
export const ROLE_DEFINITIONS = {
  pathM: definition("总采样路程", "Sampled path", "m", "有效相邻位置点欧氏距离之和；不外推全场。", "累计值；仅同段、同角色、≤10秒且≤8m/s的有效区间。"),
  highSpeedShare: definition("高速位移时间占比", "High-speed displacement time", "%", "有效区间平均位移速度≥4m/s的秒数 / 全部有效区间秒数。不是瞬时冲刺检测。", "有效区间秒数；不是全部视频时长。"),
  meanDepth: definition("平均纵深", "Mean own-goal depth", "m", "位置点离本方底线的纵深均值。", "该角色有效位置点数（10秒网格）。"),
  meanWidth: definition("平均横向位置", "Mean lateral position", "m", "位置点横向坐标均值。", "该角色有效位置点数。"),
  goalDistance: definition("离球门中心距离", "Distance to goal center", "m", "hypot(纵深, 横向−场宽/2)的均值；球门假设在本方底线中央。", "门将有效位置点数。"),
  excursions: definition("出击/前插候选", "GK excursion candidates", "次", "从纵深≤8m到≥12m记一次；回到≤8m才重新武装；跨缺失区间不计。初始已在外不计一次新出击。", "候选段计数，不是成功率。"),
  excursionPeak: definition("出击最高纵深", "Maximum excursion depth", "m", "已触发出击候选段的最大纵深；无候选显示—。", "最大值，无比例分母。"),
  depthSpan: definition("纵向活动跨度", "Depth span", "m", "该角色位置最大纵深−最小纵深。", "极值范围；无位置样本为—。"),
  widthSpan: definition("横向活动跨度", "Lateral span", "m", "该角色位置最大横坐标−最小横坐标。", "极值范围；无位置样本为—。"),
  defenderGap: definition("与后卫线纵深间距", "Gap to defender line", "m", "球员纵深与同帧完整后卫组平均纵深之差的绝对值。", "同帧后卫组完整的该角色位置点数。"),
  lineHeight: definition("防线高度/个人纵深", "Back-line height / player depth", "m", "后卫个人为其纵深均值，球队为全部后卫位置点加权均值。", "后卫有效位置点数，不是各人均值的简单平均。"),
  lineWidth: definition("防线横向宽度", "Back-line width", "m", "同帧完整后卫组的最大横坐标−最小横坐标；至少两名后卫才计算。个人行共享同帧防线指标。", "完整且至少两名后卫的独立帧数；球队去重。"),
  compactness: definition("后卫平均两两距离", "Defender pair distance", "m", "同帧完整后卫组所有两两欧氏距离均值，越小越紧凑。个人行共享防线指标。", "完整且至少两名后卫的独立帧数；不是百分比。"),
  pushes: definition("前压/前插候选", "Forward-run candidates", "次", "连续轨迹从局部纵深低点增加≥6m计一次，反向回落≥3m后才重新武装。", "方向性片段计数；球队累加个人片段，不是球队整体动作数。"),
  drops: definition("退守/回收候选", "Drop-back candidates", "次", "连续轨迹从局部纵深高点减少≥6m计一次，反向回升≥3m后重新武装。", "方向性片段计数，不表示实际防守。"),
  lateralM: definition("横向位移累计", "Cumulative lateral displacement", "m", "有效区间的abs(横坐标变化)之和。", "有效区间累计；不是传球转移距离。"),
  midfielderGap: definition("与中场线纵深间距", "Gap to midfield line", "m", "后卫纵深与同帧完整中场组平均纵深之差的绝对值。", "中场组完整的后卫位置点数。"),
  gridArea: definition("覆盖网格面积", "Occupied-grid area", "m²", "6×4热区网格中有样本的格子数×每格面积；球队取并集，不累加个人面积。", "占用网格面积，不是精确跑过面积或凸包。"),
  attackingShare: definition("进攻半场位置占比", "Attacking-half sample share", "%", "纵深>场长/2的位置点数 / 该角色位置点数。", "10秒位置样本，不是控球时间或有效区间秒数。"),
  defendingShare: definition("防守半场位置占比", "Defending-half sample share", "%", "纵深≤场长/2的位置点数 / 该角色位置点数；与进攻占比互补。", "该角色位置点数，包含恰在中线的样本。"),
  forwardLinks: definition("与前锋潜在接应段", "Potential links to forwards", "段", "同帧14位置齐全，距前锋3–15m且连线2m内无对手；连续采样合并一段。", "空间机会段计数，不是传球、助攻或组织成功次数。"),
  defenderLinks: definition("与后卫潜在接应段", "Potential links to defenders", "段", "同上，但目标为后卫；仅按中场端点计数，球队不重复计边。", "空间机会段计数，不是实际传球。"),
  lateralSwitches: definition("横向转移跑动候选", "Lateral movement candidates", "次", "横向变化≥6m记方向性片段，反向变化≥3m重新武装；左右方向相加。", "球员跑动候选，不是转移球次数。"),
  recoveries: definition("前锋回撤候选", "Forward retreat candidates", "次", "前锋从中线外2m进入本方中线内2m，至少两个连续本方半场样本；只取该半场前锋角色。", "候选段计数，不证明参与防守；不与确认标签相加。"),
  ownHalfSeconds: definition("回撤本方半场采样时长", "Sampled own-half retreat time", "s", "有效回撤候选内，两端均在本方中线内2m的连续区间秒数之和。", "累计已采样区间秒数，不是精确停留时间。"),
  retreatDepth: definition("累计回撤纵深", "Cumulative retreat depth", "m", "每次回撤候选起点纵深−该候选最低纵深，再累加。", "纵深差累计，不是跑动路程。"),
  frontEntries: definition("进入禁区前沿候选", "Penalty-front entry candidates", "次", "假设禁区前沿在距对方球门11m处；从该线后3m进入该线记一次，退回3m才重新武装。", "位置阈值穿越次数；没有实际禁区标定，不是射门或接球次数。"),
  wideRuns: definition("拉边候选", "Wide-run candidates", "次", "从距横向中心≤场宽30%−3m移动到≥场宽30%（外侧各20%区域）；回到内阈值重新武装。", "位置阈值穿越次数，不证明战术拉扯效果。"),
  pressingRuns: definition("接近对手跑动候选", "Opponent-approach candidates", "次", "有效区间前移≥2m，接近同一对手≥3m，终点距离≤5m；连续合格区间合并。", "有同一对手两端位置的有效区间；不是确认压迫或抢断。"),
};

function connected(a, b, d) {
  const dt = b.time - a.time;
  return a.part === b.part && a.half === b.half && dt > 0 && dt <= d.options.maxGapSeconds &&
    Math.hypot(b.depth - a.depth, b.width - a.width) / dt <= d.options.maxSpeedMps &&
    !(d.options.unavailable[a.part] || []).some(([lo, hi]) => a.time < hi && b.time >= lo);
}
function swings(points, get, direction, d) {
  let anchor, peak, armed = true, count = 0;
  points.forEach((p, i) => {
    const v = get(p) * direction;
    if (!i || !connected(points[i - 1], p, d)) { anchor = peak = v; armed = true; return; }
    if (armed) {
      anchor = Math.min(anchor, v);
      if (v - anchor >= 6) { count++; armed = false; peak = v; }
    } else {
      peak = Math.max(peak, v);
      if (peak - v >= 3) { armed = true; anchor = v; }
    }
  });
  return count;
}
function crossings(points, get, low, high, d) {
  let armed = false, active = false, peak = null, count = 0;
  const peaks = [];
  const finish = () => { if (active) peaks.push(peak); active = false; };
  points.forEach((p, i) => {
    if (!i || !connected(points[i - 1], p, d)) { finish(); armed = false; }
    const v = get(p);
    if (active) peak = Math.max(peak, v);
    if (v <= low) { finish(); armed = true; }
    else if (armed && v >= high) { count++; active = true; peak = v; armed = false; }
  });
  finish();
  return { count, peaks };
}
function segmentDistance(p, a, b) {
  const x = b.depth - a.depth, y = b.width - a.width;
  const t = Math.max(0, Math.min(1, ((p.depth - a.depth) * x + (p.width - a.width) * y) / (x * x + y * y)));
  return Math.hypot(p.depth - a.depth - x * t, p.width - a.width - y * t);
}

export function addRoleMetrics(d) {
  const frames = new Map(), profiles = [];
  for (const player of d.players) {
    for (const p of player.positions) {
      if (!frames.has(key(p))) frames.set(key(p), []);
      frames.get(key(p)).push({ ...p, id: player.id, team: player.team, role: player.roles[p.half] });
    }
    for (const role of new Set(Object.values(player.roles))) {
      const halves = [1, 2].filter((h) => player.roles[h] === role);
      profiles.push({ playerId: player.id, team: player.team, role, halves, confidence: "low", source: "inference",
        points: player.positions.filter((p) => halves.includes(p.half)) });
    }
  }
  const expected = (team, half, role) => d.players.filter((p) => p.team === team && p.roles[half] === role).length;
  const group = (p, team, role) => {
    const found = (frames.get(key(p)) || []).filter((q) => q.team === team && q.role === role);
    return found.length === expected(team, p.half, role) ? found : [];
  };
  const lanes = new Map();
  for (const frame of [...frames.values()].sort((a, b) => a[0].part - b[0].part || a[0].time - b[0].time)) {
    if (frame.length !== 14) continue;
    for (const a of frame.filter((p) => p.role === "midfielder")) {
      for (const b of frame.filter((p) => p.team === a.team && ["defender", "forward"].includes(p.role))) {
        const dist = Math.hypot(a.depth - b.depth, a.width - b.width);
        if (dist < 3 || dist > d.options.supportMaxM || frame.some((p) =>
          p.team !== a.team && segmentDistance({ ...p, depth: d.pitch.L - p.depth }, a, b) < d.options.laneBlockRadiusM)) continue;
        const id = `${a.id}|${b.id}|${a.half}`;
        const lane = lanes.get(id) || { playerId: a.id, target: b.role, half: a.half, count: 0, last: null };
        if (!lane.last || !connected(lane.last, a, d)) lane.count++;
        lane.last = a; lanes.set(id, lane);
      }
    }
  }
  const measured = profiles.map((profile) => {
    const { points: ps, role, team, halves } = profile;
    const intervals = ps.slice(1).flatMap((p, i) => {
      const a = ps[i];
      if (!connected(a, p, d)) return [];
      return [{ a, b: p, seconds: p.time - a.time, length: Math.hypot(p.depth - a.depth, p.width - a.width) }];
    });
    const eligibleSeconds = sum(intervals.map((i) => i.seconds));
    const highSeconds = sum(intervals.filter((i) => i.length / i.seconds >= 4).map((i) => i.seconds));
    const heat = Array(24).fill(0);
    for (const p of ps) heat[Math.min(3, Math.floor(p.width / d.pitch.W * 4)) * 6 +
      Math.min(5, Math.floor(p.depth / d.pitch.L * 6))]++;
    const span = (field) => ps.length ? Math.max(...ps.map((p) => p[field])) - Math.min(...ps.map((p) => p[field])) : null;
    const gap = (target) => ps.flatMap((p) => {
      const peers = group(p, team, target);
      return peers.length ? [Math.abs(p.depth - average(peers.map((q) => q.depth)))] : [];
    });
    const sharedLine = new Map();
    if (role === "defender") for (const p of ps) {
      const peers = group(p, team, "defender");
      if (peers.length < 2) continue;
      const distances = peers.flatMap((a, i) => peers.slice(i + 1).map((b) => Math.hypot(a.depth - b.depth, a.width - b.width)));
      sharedLine.set(key(p), { width: Math.max(...peers.map((q) => q.width)) - Math.min(...peers.map((q) => q.width)),
        compactness: average(distances) });
    }
    const excursions = crossings(ps, (p) => p.depth, 8, 12, d);
    const front = crossings(ps, (p) => p.depth, d.pitch.L - 14, d.pitch.L - 11, d);
    const wide = crossings(ps, (p) => Math.abs(p.width - d.pitch.W / 2), d.pitch.W * .3 - 3, d.pitch.W * .3, d);
    const recoveries = role === "forward" ? d.recoveries.filter((e) =>
      e.playerId === profile.playerId && ps.some((p) => p.part === e.part)) : [];
    let pressing = 0, lastPress = null;
    if (role === "forward") for (const { a, b } of intervals) {
      const before = (frames.get(key(a)) || []).filter((p) => p.team !== team);
      const after = (frames.get(key(b)) || []).filter((p) => p.team !== team);
      const approach = b.depth - a.depth >= 2 && after.some((op) => {
        const old = before.find((p) => p.id === op.id);
        if (!old) return false;
        const near = Math.hypot(d.pitch.L - op.depth - b.depth, op.width - b.width);
        const far = Math.hypot(d.pitch.L - old.depth - a.depth, old.width - a.width);
        return near <= 5 && far - near >= 3;
      });
      if (approach) {
        if (!lastPress || key(lastPress) !== key(a)) pressing++;
        lastPress = b;
      } else lastPress = null;
    }
    const linkCount = (target) => sum([...lanes.values()].filter((e) =>
      e.playerId === profile.playerId && halves.includes(e.half) && e.target === target).map((e) => e.count));
    const raw = {
      pathM: total(intervals.map((i) => i.length)), highSpeedShare: percent(highSeconds, eligibleSeconds),
      meanDepth: avg(ps.map((p) => p.depth)), meanWidth: avg(ps.map((p) => p.width)),
      goalDistance: avg(ps.map((p) => Math.hypot(p.depth, p.width - d.pitch.W / 2))),
      excursions: metric(excursions.count), excursionPeak: metric(excursions.peaks.length ? Math.max(...excursions.peaks) : null),
      depthSpan: metric(span("depth")), widthSpan: metric(span("width")), defenderGap: avg(gap("defender")),
      lineHeight: avg(ps.map((p) => p.depth)), lineWidth: avg([...sharedLine.values()].map((x) => x.width)),
      compactness: avg([...sharedLine.values()].map((x) => x.compactness)),
      pushes: metric(swings(ps, (p) => p.depth, 1, d)), drops: metric(swings(ps, (p) => p.depth, -1, d)),
      lateralM: total(intervals.map((i) => Math.abs(i.a.width - i.b.width))), midfielderGap: avg(gap("midfielder")),
      gridArea: metric(heat.filter(Boolean).length * d.pitch.L * d.pitch.W / 24),
      attackingShare: percent(ps.filter((p) => p.depth > d.pitch.L / 2).length, ps.length),
      defendingShare: percent(ps.filter((p) => p.depth <= d.pitch.L / 2).length, ps.length),
      forwardLinks: metric(linkCount("forward")), defenderLinks: metric(linkCount("defender")),
      lateralSwitches: metric(swings(ps, (p) => p.width, 1, d) + swings(ps, (p) => p.width, -1, d)),
      recoveries: metric(recoveries.length), ownHalfSeconds: total(recoveries.map((e) => e.observedOwnHalfSeconds)),
      retreatDepth: total(recoveries.map((e) => e.retreatDepthM)),
      frontEntries: metric(front.count), wideRuns: metric(wide.count), pressingRuns: metric(pressing),
    };
    return { ...profile, heat, sharedLine, eligibleSeconds, samples: ps.length,
      metrics: Object.fromEntries([...ROLE_METRICS.common, ...ROLE_METRICS[role]].map((k) => [k, raw[k]])) };
  });
  const roleTeams = [];
  for (const team of ["red", "white"]) for (const role of ["goalkeeper", "defender", "midfielder", "forward"]) {
    const own = measured.filter((p) => p.team === team && p.role === role);
    const ps = own.flatMap((p) => p.points), heat = Array(24).fill(0);
    own.forEach((p) => p.heat.forEach((v, i) => heat[i] += v));
    const shared = new Map(own.flatMap((p) => [...p.sharedLine]));
    const metrics = {};
    for (const id of [...ROLE_METRICS.common, ...ROLE_METRICS[role]]) {
      const values = own.map((p) => p.metrics[id]);
      if (["highSpeedShare", "attackingShare", "defendingShare"].includes(id)) {
        metrics[id] = percent(sum(values.map((v) => v.numerator)), sum(values.map((v) => v.denominator)));
      } else if (["lineWidth", "compactness"].includes(id)) {
        metrics[id] = avg([...shared.values()].map((p) => id === "lineWidth" ? p.width : p.compactness));
      } else if (["depthSpan", "widthSpan"].includes(id)) {
        const field = id === "depthSpan" ? "depth" : "width";
        metrics[id] = metric(ps.length ? Math.max(...ps.map((p) => p[field])) - Math.min(...ps.map((p) => p[field])) : null);
      } else if (id === "gridArea") {
        metrics[id] = metric(heat.filter(Boolean).length * d.pitch.L * d.pitch.W / 24);
      } else if (id === "excursionPeak") {
        const peaks = values.map((v) => v.value).filter((v) => v !== null);
        metrics[id] = metric(peaks.length ? Math.max(...peaks) : null);
      } else if (values.some((v) => v.denominator !== null)) {
        const denominator = sum(values.map((v) => v.denominator));
        const numerator = sum(values.map((v) => v.numerator));
        metrics[id] = metric(denominator ? numerator / denominator : null, numerator, denominator);
      } else metrics[id] = metric(own.length ? sum(values.map((v) => v.value ?? 0)) : null);
    }
    roleTeams.push({ team, role, source: "inference", confidence: "low", metrics, heat, samples: ps.length,
      playerIds: own.map((p) => p.playerId), eligibleSeconds: sum(own.map((p) => p.eligibleSeconds)) });
  }
  d.roleProfiles = measured.map(({ points, sharedLine, ...p }) => p);
  d.roleTeams = roleTeams;
  d.roleMetricDefinitions = ROLE_DEFINITIONS;
  d.roleMetricSets = ROLE_METRICS;
  d.roleMethod = { source: "inference", confidence: "low", highSpeedThresholdMps: 4,
    movementThresholdM: 6, movementRearmM: 3, goalkeeperInnerM: 8, goalkeeperOuterM: 12,
    penaltyFrontFromGoalM: 11, scope: "Separate role stints by half; never treat a slot as a verified individual." };
  return d;
}
