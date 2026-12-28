import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { MATCH_ID, validateAnnotations, summarizeRecoveryEvents } from "../docs/match-events.js";

const match = JSON.parse(fs.readFileSync(new URL("../docs/match/data.json", import.meta.url)));
const video = JSON.parse(fs.readFileSync(new URL("../docs/match/video-annotations.json", import.meta.url)));
// Synthetic events are confined to unit tests, never published as match evidence.
const event = (changes = {}) => ({
  id: "test-recovery", type: "striker_recovery", playerId: "white_7",
  part: 1, time_s: 30, tackle: "success", counterattack: true, goal: true, note: "", ...changes,
});
const document = (events) => ({ version: 1, matchId: MATCH_ID, source: "manual", events });

test("video review does not turn unidentified movement into confirmed recoveries", () => {
  validateAnnotations(video, match);
  const stats = summarizeRecoveryEvents(video.events);
  assert.deepEqual(stats, { total: 0, tackles: 0, failures: 0, unknown: 0, successRate: null, counterattacks: 0, goals: 0 });
  assert.equal(video.review.status, "partial");
});

test("shared statistics preserve unknown outcomes and use the documented denominator", () => {
  const empty = summarizeRecoveryEvents([]);
  assert.equal(empty.successRate, null);
  const failed = event({ tackle: "failure", counterattack: false, goal: false });
  const unknown = event({ id: "unknown", time_s: 50, tackle: "unknown", counterattack: false, goal: false });
  validateAnnotations(document([failed, unknown]), match);
  const stats = summarizeRecoveryEvents([failed, unknown]);
  assert.equal(stats.unknown, 1);
  assert.equal(stats.successRate, 0);
  const mixed = summarizeRecoveryEvents([event(), unknown, failed]);
  assert.equal(mixed.successRate, 33.3);
  assert.equal(mixed.counterattacks, 1);
  assert.equal(mixed.goals, 1);
});

test("reject malformed, out-of-video and contradictory event chains", () => {
  for (const changes of [
    { time_s: -1 }, { time_s: NaN }, { time_s: Infinity }, { time_s: "30" },
    { time_s: match.parts[0].duration }, { part: 5 }, { part: "1" },
    { playerId: "missing" }, { type: "other" }, { id: "" },
    { tackle: "invalid" }, { counterattack: "false" }, { goal: 1 },
    { tackle: "failure", counterattack: true }, { tackle: "unknown", counterattack: true },
    { counterattack: false, goal: true }, { note: null }, { note: "x".repeat(501) },
  ]) assert.throws(() => validateAnnotations(document([event(changes)]), match), JSON.stringify(changes));
  for (const data of [null, {}, { ...video, version: 3 }, { ...video, matchId: "other" }, { ...video, source: "ai" }, { ...video, events: {} }]) {
    assert.throws(() => validateAnnotations(data, match));
  }
  validateAnnotations(document([event({ time_s: 0 }), event({ id: "last", time_s: 1214.699 })]), match);
});

test("prevent duplicate IDs and player timestamps, while allowing distinct segments", () => {
  assert.throws(() => validateAnnotations(document([event(), event({ time_s: 100 })]), match));
  assert.throws(() => validateAnnotations(document([event(), event({ id: "duplicate" })]), match));
  validateAnnotations(document([event(), event({ id: "part2", part: 2 })]), match);
  validateAnnotations(document([event(), event({ id: "other", playerId: "red_7" })]), match);
});

test("v2 unknown-player recovery evidence remains unassigned; low confidence never inflates totals", () => {
  const observed = event({
    playerId: null, team: "white", jerseyNumber: null, confidence: "medium",
    video: match.parts[0].video, evidenceTime_s: 30, end_s: 35,
    tackle: "unknown", counterattack: false, goal: false,
  });
  const low = { ...observed, id: "low", time_s: 40, evidenceTime_s: 40, end_s: 45, confidence: "low" };
  const data = { ...video, source: "manual", events: [observed, low], teamEvents: [] };
  validateAnnotations(data, match);
  assert.equal(summarizeRecoveryEvents(data.events).total, 1);
  assert.equal(summarizeRecoveryEvents(data.events).unknown, 1);
  assert.equal(summarizeRecoveryEvents(data.events.filter((e) => e.playerId === "white_7")).total, 0);
  assert.throws(() => validateAnnotations({ ...data, events: [{ ...observed, evidenceTime_s: 5 }] }, match));
  assert.throws(() => validateAnnotations(document([event({ video: "javascript:alert(1)" })]), match));
  assert.throws(() => validateAnnotations({ ...document([]), teamEvents: video.teamEvents }, match));
});
