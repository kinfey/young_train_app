export const TEAM_EVENT_TYPES = ["attack", "defense", "shot", "pass", "progression"];
export function playerKey(event) {
  return event.playerId ?? (event.jerseyNumber === null || event.jerseyNumber === undefined
    ? "unknown" : `jersey:${event.team}:${event.jerseyNumber}`);
}

export function validatePlayer(event, match) {
  if (!["red", "white"].includes(event.team) ||
      !(event.jerseyNumber === null || (Number.isInteger(event.jerseyNumber) && event.jerseyNumber >= 0 && event.jerseyNumber <= 99)) ||
      !(event.playerId === null || match.players.some((p) =>
        p.id === event.playerId && p.team === event.team &&
        (p.number == null || event.jerseyNumber === null || String(p.number) === String(event.jerseyNumber))))) {
    throw new Error("Invalid player identity");
  }
}

export function validateRoster(roster, match) {
  if (roster === undefined) return;
  if (!Array.isArray(roster) || roster.length !== 14 ||
      new Set(roster.map((p) => p?.id)).size !== 14 ||
      ["red", "white"].some((team) => roster.filter((p) => p?.team === team).length !== 7)) {
    throw new Error("Roster must contain seven entries per team");
  }
  for (const p of roster) {
    if (!match.players.some((slot) => slot.id === p.id && slot.team === p.team) ||
        p.identityStatus !== "unconfirmed" || p.jerseyNumber !== null ||
        typeof p.label !== "string" || !p.label.trim() || p.label.length > 120) {
      throw new Error("Invalid provisional roster identity");
    }
  }
}

export function validateVideoEvidence(e, match) {
  const part = match.parts.find((p) => p.part === e.part);
  const canonical = (path) => typeof path === "string" ? path.replace(/\.(en|zh-Hant)(?=\.mp4$)/, "") : null;
  const clip = match.players.find((p) => p.clip && canonical(p.clip.video) === canonical(e.video))?.clip;
  const sourceStart = e.video === part?.video ? 0 : clip?.start;
  const sourceEnd = e.video === part?.video ? part?.duration : clip?.end;
  if (!part || !Number.isFinite(e.end_s) || e.end_s < e.time_s || e.end_s >= part.duration ||
      sourceStart === undefined || (clip && clip.part !== e.part) ||
      e.time_s < sourceStart || e.end_s > sourceEnd ||
      !Number.isFinite(e.evidenceTime_s) ||
      Math.abs(e.evidenceTime_s - (e.time_s - sourceStart)) > 0.001) {
    throw new Error("Invalid video evidence timestamp");
  }
}
const outcomes = {
  attack: ["success", "failure", "unknown"],
  defense: ["success", "failure", "unknown"],
  pass: ["success", "failure", "unknown"],
  progression: ["success", "failure", "unknown"],
  shot: ["goal", "saved", "off_target", "blocked", "woodwork", "unknown"],
};

export function validateTeamEvents(events, match, recoveryIds = []) {
  if (!Array.isArray(events)) throw new Error("Missing team events");
  const ids = new Set(recoveryIds), moments = new Set();
  for (const e of events) {
    const part = match.parts.find((p) => p.part === e?.part);
    if (!e || typeof e.id !== "string" || !e.id.trim() || ids.has(e.id) ||
        !TEAM_EVENT_TYPES.includes(e.type) || !["red", "white"].includes(e.team) ||
        !["high", "medium", "low"].includes(e.confidence) ||
        !outcomes[e.type].includes(e.outcome) || !part ||
        !Number.isFinite(e.time_s) || e.time_s < 0 ||
        !Number.isFinite(e.end_s) || e.end_s < e.time_s || e.end_s >= part.duration ||
        typeof e.note !== "string" || !e.note.trim() || e.note.length > 1000) {
      throw new Error("Invalid team event");
    }
    validatePlayer(e, match);
    validateVideoEvidence(e, match);
    if (e.type === "defense" && !["tackle", "interception", "press", "other"].includes(e.action)) {
      throw new Error("Missing defensive action");
    }
    const moment = JSON.stringify([e.team, e.type, e.part, e.time_s]);
    if (moments.has(moment)) throw new Error("Duplicate team event");
    ids.add(e.id); moments.add(moment);
    if (e.type === "attack" &&
        (![true, false, null].includes(e.organized) || !Array.isArray(e.shotIds) || !Array.isArray(e.buildUpIds) ||
         new Set(e.shotIds).size !== e.shotIds.length ||
         new Set(e.buildUpIds).size !== e.buildUpIds.length ||
         (e.organized !== true && e.buildUpIds.length > 0) ||
         (e.outcome === "success") !== (e.shotIds.length > 0))) {
      throw new Error("Invalid attack chain");
    }
  }
  const linkedShots = new Set();
  for (const attack of events.filter((e) => e.type === "attack")) {
    const buildUp = attack.buildUpIds.map((id) => events.find((e) => e.id === id));
    if (buildUp.some((e) => !e || !["pass", "progression"].includes(e.type) ||
        e.outcome !== "success" || e.team !== attack.team || e.part !== attack.part ||
        e.time_s < attack.time_s || e.end_s > attack.end_s ||
        (attack.confidence !== "low" && e.confidence === "low")) ||
        (attack.organized === true && !buildUp.some((e) => e.type === "progression") &&
          buildUp.filter((e) => e.type === "pass").length < 2)) {
      throw new Error("Missing organization evidence");
    }
    for (const id of attack.shotIds) {
      const shot = events.find((e) => e.id === id);
      if (!shot || shot.type !== "shot" || shot.team !== attack.team ||
          shot.part !== attack.part || shot.time_s < attack.time_s ||
          shot.end_s > attack.end_s || linkedShots.has(id) ||
          (attack.confidence !== "low" && shot.confidence === "low")) {
        throw new Error("Invalid or reused shot reference");
      }
      linkedShots.add(id);
    }
  }
  return events;
}

const percentage = (n, d) => d ? Math.round(n / d * 1000) / 10 : null;
function results(events) {
  const success = events.filter((e) => e.outcome === "success").length;
  const failure = events.filter((e) => e.outcome === "failure").length;
  return { total: events.length, success, failure, unknown: events.length - success - failure,
    rate: percentage(success, success + failure) };
}

export function summarizeTeamEvents(events, team) {
  const all = events.filter((e) => e.team === team);
  const accepted = all.filter((e) => e.confidence !== "low");
  const type = (t) => accepted.filter((e) => e.type === t);
  const attacks = type("attack"), shots = type("shot");
  const goals = shots.filter((e) => e.outcome === "goal").length;
  const onTarget = shots.filter((e) => ["goal", "saved"].includes(e.outcome)).length;
  const knownShots = shots.filter((e) => e.outcome !== "unknown").length;
  return {
    accepted: accepted.length, excluded: all.length - accepted.length,
    attacks: results(attacks), defense: results(type("defense")),
    tackles: results(type("defense").filter((e) => e.action === "tackle")),
    passes: results(type("pass")), progression: results(type("progression")),
    organization: results(attacks.filter((e) => e.organized === true)),
    organizationUnknown: attacks.filter((e) => e.organized === null).length,
    shots: { total: shots.length, goals, onTarget, known: knownShots,
      unknown: shots.length - knownShots, onTargetRate: percentage(onTarget, knownShots),
      conversionRate: percentage(goals, knownShots) },
  };
}

export function summarizePlayerEvents(events, team, key) {
  return summarizeTeamEvents(events.filter((e) => playerKey(e) === key), team);
}
