// Position-only hypotheses: deliberately no import of confirmed event statistics.
import { addRoleMetrics } from "./match-role-inference.js";
const round = (v) => Math.round(v * 10) / 10;
const mean = (a) => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
const distance = (a, b) => Math.hypot(a.depth - b.depth, a.width - b.width);
const stamp = (p) => `${p.part}:${p.time}`;

export const DEFAULT_INFERENCE_OPTIONS = {
  stepSeconds: 10, maxGapSeconds: 10, maxSpeedMps: 8,
  halfwayMarginM: 2, opponentRadiusM: 12, supportMaxM: 15,
  laneBlockRadiusM: 2, minOwnHalfSamples: 2,
  // Reviewed near-goal kit/defensive positions; the legacy half-2 direction was reversed.
  redDefends: { 1: "left", 2: "left", 3: "right", 4: "right" },
  windows: { 1: [0, 1210], 2: [0, 1210], 3: [0, 1210], 4: [0, 660] },
  unavailable: { 1: [[316.8, 319.68]], 3: [[316.84, 319.68]] },
};

function overlapsGap(a, b, options) {
  return (options.unavailable[a.part] || []).some(([lo, hi]) => a.time < hi && b.time >= lo);
}
function connected(a, b, options) {
  const dt = b.time - a.time;
  return a.part === b.part && dt > 0 && dt <= options.maxGapSeconds &&
    !overlapsGap(a, b, options) && distance(a, b) / dt <= options.maxSpeedMps;
}

// Forced three-line clustering describes shape, not a verified tactical formation.
function lines(values) {
  let centers = [values[0], values[Math.floor(values.length / 2)], values.at(-1)];
  let assignments = [];
  for (let i = 0; i < 12; i++) {
    assignments = values.map((v) => centers.reduce((best, c, k) =>
      Math.abs(v - c) < Math.abs(v - centers[best]) ? k : best, 0));
    centers = centers.map((c, k) => mean(values.filter((_, j) => assignments[j] === k)) ?? c);
  }
  return { assignments, counts: centers.map((_, k) => assignments.filter((x) => x === k).length),
    separable: centers[1] - centers[0] >= 3 && centers[2] - centers[1] >= 3 };
}

function positionalSummary(points, pitch, options) {
  let path = 0, coverage = 0, rejectedSegments = 0;
  for (let i = 1; i < points.length; i++) {
    if (connected(points[i - 1], points[i], options)) {
      path += distance(points[i - 1], points[i]);
      coverage += points[i].time - points[i - 1].time;
    } else rejectedSegments++;
  }
  const heat = Array(24).fill(0);
  for (const p of points) {
    const x = Math.min(5, Math.floor(p.depth / pitch.L * 6));
    const y = Math.min(3, Math.floor(p.width / pitch.W * 4));
    heat[y * 6 + x]++;
  }
  return { samples: points.length, connectedSeconds: coverage, sampledPathM: round(path),
    rejectedSegments, meanDepthM: points.length ? round(mean(points.map((p) => p.depth))) : null,
    meanWidthM: points.length ? round(mean(points.map((p) => p.width))) : null,
    range: points.length ? {
      depth: [Math.min(...points.map((p) => p.depth)), Math.max(...points.map((p) => p.depth))].map(round),
      width: [Math.min(...points.map((p) => p.width)), Math.max(...points.map((p) => p.width))].map(round),
    } : null, heat };
}

function recoveryCandidates(player, frames, pitch, options) {
  const result = [], mid = pitch.L / 2, margin = options.halfwayMarginM;
  let armed = null, active = null, previous = null;
  const finish = (reason) => {
    if (active && active.maxConsecutiveOwnSamples >= options.minOwnHalfSamples) {
      result.push({ ...active, endReason: reason, confidence: "low", source: "inference",
        sampledPathM: round(active.sampledPathM),
        retreatDepthM: round(active.startDepthM - active.minimumDepthM),
        teamRegainedPossession: null, counterattack: null,
        defensiveParticipation: "unknown", role: "forward" });
    }
    active = null;
  };
  for (const point of player.positions) {
    if (!previous || !connected(previous, point, options) || previous.half !== point.half) {
      finish("gap-or-part-end"); armed = null;
    }
    if (armed && previous && !active) armed.path += distance(previous, point);
    if (active) {
      active.end_s = point.time;
      active.minimumDepthM = Math.min(active.minimumDepthM, point.depth);
      active.sampledPathM += distance(previous, point);
      if (previous.depth <= mid - margin && point.depth <= mid - margin) {
        active.observedOwnHalfSeconds += point.time - previous.time;
      }
      if (point.depth <= mid - margin) {
        active.ownSamples++;
        active.consecutiveOwnSamples++;
        active.maxConsecutiveOwnSamples = Math.max(active.maxConsecutiveOwnSamples, active.consecutiveOwnSamples);
      } else active.consecutiveOwnSamples = 0;
      if (point.depth >= mid + margin) finish("returned-to-attacking-half");
    } else if (armed && point.depth <= mid - margin) {
      const frame = frames.get(stamp(point));
      const opponents = frame?.filter((p) => p.team !== player.team) || [];
      // Opponents' normalized depth is reversed relative to the focal team.
      const nearby = opponents.filter((p) =>
        Math.hypot(pitch.L - p.depth - point.depth, p.width - point.width) <= options.opponentRadiusM).length;
      active = { id: `${player.id}-p${point.part}-${point.time}`, playerId: player.id, team: player.team,
        part: point.part, start_s: armed.time, entry_s: point.time, end_s: point.time,
        startDepthM: armed.depth, minimumDepthM: point.depth, ownSamples: 1,
        consecutiveOwnSamples: 1, maxConsecutiveOwnSamples: 1,
        observedOwnHalfSeconds: 0, sampledPathM: armed.path,
        nearbyOpponents: nearby, defensiveContextCandidate: nearby >= 2,
        video: point.video };
      armed = null;
    }
    if (!active && point.depth >= mid + margin) armed = { ...point, path: 0 };
    previous = point;
  }
  finish("gap-or-part-end");
  return result;
}

function laneDistance(p, a, b) {
  const dx = b.depth - a.depth, dy = b.width - a.width;
  const t = Math.max(0, Math.min(1, ((p.depth - a.depth) * dx + (p.width - a.width) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.depth - a.depth - t * dx, p.width - a.width - t * dy);
}

export function buildInference(match, overrides = {}) {
  const options = { ...DEFAULT_INFERENCE_OPTIONS, ...overrides };
  if (!match.pitch || match.players.length !== 14 ||
      ["red", "white"].some((t) => match.players.filter((p) => p.team === t).length !== 7)) {
    throw new Error("Inference requires fourteen source slots");
  }
  const slots = match.players.map((p) => {
    const seen = new Set();
    const positions = p.track.flatMap((r) => {
      const [part, time, u, v] = r, meta = match.parts.find((m) => m.part === part);
      const window = options.windows[part], key = `${part}:${time}`;
      if (!meta || !window || ![time, u, v].every(Number.isFinite) || seen.has(key) ||
          Math.abs(time % options.stepSeconds) > 0.001 ||
          time < window[0] || time > window[1] || time >= meta.duration ||
          u < 0 || u > match.pitch.L || v < 0 || v > match.pitch.W ||
          (options.unavailable[part] || []).some(([a, b]) => time >= a && time < b)) return [];
      seen.add(key);
      const left = (options.redDefends[part] === "left") === (p.team === "red");
      return [{ part, half: meta.half, time, depth: round(left ? u : match.pitch.L - u),
        width: round(v), video: meta.video }];
    }).sort((a, b) => a.part - b.part || a.time - b.time);
    return { sourceId: p.id, team: p.team, positions };
  });
  const players = [], formations = [];
  for (const team of ["red", "white"]) {
    const roster = Array.from({ length: 7 }, (_, i) => ({
      id: `${team}-position-${i + 1}`, team, rank: i + 1, confidence: "low",
      identity: "role-slot-not-person", roles: {}, sourceSlots: {}, positions: [],
    }));
    for (const half of [1, 2]) {
      const ordered = slots.filter((s) => s.team === team).map((s) => {
        const points = s.positions.filter((p) => p.half === half);
        return { ...s, points, depth: mean(points.map((p) => p.depth)) };
      }).sort((a, b) => (a.depth ?? Infinity) - (b.depth ?? Infinity) || a.sourceId.localeCompare(b.sourceId));
      const complete = ordered.every((s) => s.depth !== null);
      const grouping = complete ? lines(ordered.slice(1).map((s) => s.depth)) : null;
      formations.push({ team, half, confidence: "low", source: "inference",
        formation: grouping ? grouping.counts.join("-") : null,
        separable: grouping?.separable ?? false,
        method: "deepest-mean-slot-as-GK; forced-three-line-1D-clustering" });
      ordered.forEach((s, i) => {
        const role = !s.points.length ? "unknown" : i === 0 ? "goalkeeper" :
          ["defender", "midfielder", "forward"][grouping?.assignments[i - 1] ?? 1];
        roster[i].roles[half] = role;
        roster[i].sourceSlots[half] = s.sourceId;
        roster[i].positions.push(...s.points);
      });
    }
    for (const p of roster) {
      p.positions.sort((a, b) => a.part - b.part || a.time - b.time);
      p.statistics = positionalSummary(p.positions, match.pitch, options);
      players.push(p);
    }
  }
  const frames = new Map();
  for (const p of players) for (const point of p.positions) {
    if (!frames.has(stamp(point))) frames.set(stamp(point), []);
    frames.get(stamp(point)).push({ ...point, id: p.id, team: p.team });
  }
  const recoveries = players.flatMap((p) =>
    recoveryCandidates({ ...p, positions: p.positions.filter((point) => p.roles[point.half] === "forward") },
      frames, match.pitch, options));
  for (const e of recoveries) {
    const center = (time) => {
      const own = frames.get(`${e.part}:${time}`)?.filter((p) => p.team === e.team);
      return own?.length === 7 ? mean(own.map((p) => p.depth)) : null;
    };
    const before = center(e.entry_s), after = center(e.entry_s + 20);
    const hasGap = overlapsGap({ part: e.part, time: e.entry_s }, { time: e.entry_s + 20 }, options);
    e.forwardShiftM = before === null || after === null || hasGap ? null : round(after - before);
    e.forwardShapeShift = e.forwardShiftM === null ? null : e.forwardShiftM >= 5;
    e.forwardShiftWindow_s = 20;
  }
  const support = new Map();
  const orderedFrames = [...frames.values()].sort((a, b) => a[0].part - b[0].part || a[0].time - b[0].time);
  for (const frame of orderedFrames) for (const team of ["red", "white"]) {
    const own = frame.filter((p) => p.team === team), other = frame.filter((p) => p.team !== team);
    if (own.length !== 7 || other.length !== 7) continue;
    for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) {
      const a = own[i], b = own[j], d = distance(a, b);
      if (d < 3 || d > options.supportMaxM || other.some((p) =>
        laneDistance({ ...p, depth: match.pitch.L - p.depth }, a, b) < options.laneBlockRadiusM)) continue;
      const key = [a.id, b.id].sort().join("|");
      const edge = support.get(key) || { team, from: a.id, to: b.id, episodes: 0, sampledFrames: 0, last: null, confidence: "low" };
      if (!edge.last || edge.last.part !== a.part || a.time - edge.last.time > options.stepSeconds ||
          overlapsGap(edge.last, a, options)) edge.episodes++;
      edge.sampledFrames++; edge.last = { part: a.part, time: a.time }; support.set(key, edge);
    }
  }
  const supportLinks = [...support.values()].map(({ last, ...edge }) => edge);
  for (const p of players) {
    p.recoveryCandidates = recoveries.filter((e) => e.playerId === p.id).length;
    p.supportEpisodes = supportLinks.filter((e) => e.from === p.id || e.to === p.id).reduce((n, e) => n + e.episodes, 0);
    p.possessionTransfers = null; p.passes = null;
  }
  const teams = ["red", "white"].map((team) => {
    const own = players.filter((p) => p.team === team), events = recoveries.filter((e) => e.team === team);
    const completeFrames = [...frames.values()].map((f) => f.filter((p) => p.team === team)).filter((f) => f.length === 7);
    const summary = positionalSummary(own.flatMap((p) => p.positions), match.pitch, options);
    return { team, confidence: "low", samples: summary.samples, heat: summary.heat, range: summary.range,
      completeFrames: completeFrames.length,
      meanDepthM: completeFrames.length ? round(mean(completeFrames.map((f) => mean(f.map((p) => p.depth))))) : null,
      meanWidthM: completeFrames.length ? round(mean(completeFrames.map((f) => mean(f.map((p) => p.width))))) : null,
      sampledPathM: round(own.reduce((n, p) => n + p.statistics.sampledPathM, 0)),
      playerSeconds: own.reduce((n, p) => n + p.statistics.connectedSeconds, 0),
      recoveryCandidates: events.length,
      defensiveContextCandidates: events.filter((e) => e.defensiveContextCandidate).length,
      observedOwnHalfSeconds: events.reduce((n, e) => n + e.observedOwnHalfSeconds, 0),
      retreatDepthM: round(events.reduce((n, e) => n + e.retreatDepthM, 0)),
      recoverySampledPathM: round(events.reduce((n, e) => n + e.sampledPathM, 0)),
      forwardShapeShifts: events.filter((e) => e.forwardShapeShift === true).length,
      forwardShapeShiftEligible: events.filter((e) => e.forwardShapeShift !== null).length,
      supportEpisodes: supportLinks.filter((e) => e.team === team).reduce((n, e) => n + e.episodes, 0),
      possessionTransfers: null, passes: null, regainsAfterRecovery: null, countersAfterRecovery: null };
  });
  return addRoleMetrics({ version: 1, source: "inference", confidence: "low", matchId: "red-white-7v7-v1",
    pitch: match.pitch, options, players, teams, formations, recoveries, supportLinks,
    provenance: {
      input: "match/data.json", field: "players[].track",
      tracking: "Existing video frame locations: model detections, perspective approximation and Hungarian positional-slot association (tools/match/build.mjs). Reused, not newly detected or identity-verified.",
      sampling: "Exact 10-second grid only; no interpolation, tortuosity factor or full-match extrapolation.",
      role: "Re-rank mean own-goal depth separately each half. Rank 1 is a goalkeeper hypothesis, rank 7 a central-forward hypothesis; recovery candidates now cover every slot assigned to the forward group. IDs merge role slots, not people.",
      direction: "p1/p2 red defends left (400s frames); p3/p4 red defends right (reviewed near-goal attacks). Overrides legacy half-2 direction only in this inference dataset.",
      scope: "p1–p3: 0–1210s; p4: conservative 0–660s analysis window, excludes later gatherings/uncertain play. Not full-match tracking.",
      confidence: "All low, a qualitative uncertainty label, not a calibrated probability.",
      possession: "No ball track or touch observations: passes, possession changes, defensive participation, regains and counters remain null. Spatial support links are opportunities, never completed passes.",
    } });
}
