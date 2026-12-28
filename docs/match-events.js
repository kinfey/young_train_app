import { playerKey, validatePlayer, validateRoster, validateTeamEvents, validateVideoEvidence } from "./match-team-events.js";

// One event follows one striker's recovery → tackle → counterattack → goal chain.
export const MATCH_ID = "red-white-7v7-v1";

export function validateAnnotations(data, match) {
  if (!data || ![1, 2].includes(data.version) || data.matchId !== MATCH_ID ||
      !["manual", "video"].includes(data.source) || !Array.isArray(data.events) ||
      (data.source === "video" && data.version !== 2) ||
      (data.version === 1 && data.teamEvents !== undefined)) {
    throw new Error("Invalid annotation document");
  }
  const ids = new Set(), moments = new Set();
  for (const e of data.events) {
    const part = match.parts.find((p) => p.part === e?.part);
    if (!e || typeof e.id !== "string" || !e.id.trim() || ids.has(e.id) ||
        e.type !== "striker_recovery" ||
        (!(data.version === 2 && e.playerId === null) && !match.players.some((p) => p.id === e.playerId)) ||
        !part || !Number.isFinite(e.time_s) || e.time_s < 0 || e.time_s >= part.duration ||
        !["success", "failure", "unknown"].includes(e.tackle) ||
        typeof e.counterattack !== "boolean" || typeof e.goal !== "boolean" ||
        (e.counterattack && e.tackle !== "success") || (e.goal && !e.counterattack) ||
        typeof e.note !== "string" || e.note.length > 500) {
      throw new Error("Invalid or duplicate recovery event");
    }
    if (data.version === 2) {
      validatePlayer(e, match);
      validateVideoEvidence(e, match);
      if (!["high", "medium", "low"].includes(e.confidence)) throw new Error("Missing confidence");
    } else if (["team", "jerseyNumber", "confidence", "video", "end_s", "evidenceTime_s"].some((key) => key in e)) {
      throw new Error("Video evidence and identity metadata require version 2");
    }
    const moment = JSON.stringify([playerKey(e), e.team || match.players.find((p) => p.id === e.playerId)?.team, e.part, e.time_s]);
    if (moments.has(moment)) throw new Error("Duplicate player timestamp");
    ids.add(e.id); moments.add(moment);
  }
  if (data.version === 2) {
    validateRoster(data.roster, match);
    validateTeamEvents(data.teamEvents, match, [...ids]);
  }
  return data;
}

export function summarizeRecoveryEvents(events) {
  const selected = events.filter((e) => e.type === "striker_recovery" && e.confidence !== "low");
  const count = (fn) => selected.filter(fn).length;
  const total = selected.length, tackles = count((e) => e.tackle === "success");
  return {
    total, tackles, failures: count((e) => e.tackle === "failure"),
    unknown: count((e) => e.tackle === "unknown"),
    successRate: total ? Math.round(tackles / total * 1000) / 10 : null,
    counterattacks: count((e) => e.counterattack), goals: count((e) => e.goal),
  };
}

