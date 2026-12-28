import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validateAnnotations } from "../docs/match-events.js";
import { playerKey, summarizeTeamEvents, summarizePlayerEvents } from "../docs/match-team-events.js";
import { renderTeamEvidence } from "../docs/match-team-annotations.js";

const match = JSON.parse(fs.readFileSync(new URL("../docs/match/data.json", import.meta.url)));
const video = JSON.parse(fs.readFileSync(new URL("../docs/match/video-annotations.json", import.meta.url)));
const tag = (id, type, changes = {}) => ({
  id, type, team: "white", playerId: null, jerseyNumber: null, part: 2,
  time_s: 10, end_s: 11, video: "match/video/p2.mp4", evidenceTime_s: 10,
  confidence: "high", outcome: "success", note: "Unit-test fixture, not video evidence",
  ...(type === "defense" ? { action: "tackle" } : {}),
  ...(type === "attack" ? { organized: false, shotIds: [], buildUpIds: [] } : {}),
  ...changes,
});
const doc = (teamEvents) => ({ ...video, teamEvents });

test("published tags preserve source offsets, uncertain shot results and unknown identities", () => {
  for (const suffix of ["", ".en", ".zh-Hant"]) {
    const localized = JSON.parse(fs.readFileSync(new URL(`../docs/match/data${suffix}.json`, import.meta.url)));
    validateAnnotations(video, localized);
  }
  const white = summarizeTeamEvents(video.teamEvents, "white");
  assert.equal(white.defense.success, 1);
  assert.equal(white.passes.success, 1);
  assert.equal(white.attacks.rate, null);
  assert.equal(white.shots.conversionRate, null);
  const red = summarizeTeamEvents(video.teamEvents, "red");
  assert.deepEqual(red.shots, { total: 4, goals: 0, onTarget: 3, known: 3, unknown: 1,
    onTargetRate: 100, conversionRate: 0 });
  assert.equal(red.attacks.total, 0);
  assert.equal(red.attacks.rate, null);
  assert.equal(summarizePlayerEvents(video.teamEvents, "white", "white_7").accepted, 0);
  assert.equal(summarizePlayerEvents(video.teamEvents, "white", "unknown").accepted, 2);
  for (const e of video.teamEvents) {
    assert.equal(e.playerId, null);
    assert.equal(e.jerseyNumber, null);
    assert.ok(fs.existsSync(new URL(`../docs/${e.video}`, import.meta.url)));
    assert.equal(e.time_s - e.evidenceTime_s, e.video.includes("/clips/") ? 28 : 0);
  }
});

test("fourteen provisional entries remain visible without invented samples or shirt numbers", () => {
  validateAnnotations(video, match);
  const html = renderTeamEvidence(video, "zh-Hans", match);
  for (const team of ["red", "white"]) {
    const roster = video.roster.filter((p) => p.team === team);
    assert.equal(roster.length, 7);
    for (const p of roster) {
      const row = html.match(new RegExp(`<tr data-player="${p.id}">[\\s\\S]*?</tr>`))?.[0];
      assert.ok(row);
      assert.match(row, /无有效样本/);
      assert.doesNotMatch(row, /#\d|100%/);
    }
  }
  assert.match(html, /不等于已辨认14名真实个体/);
  for (const roster of [
    video.roster.slice(1), [...video.roster.slice(0, -1), video.roster[0]],
    video.roster.map((p, i) => i ? p : { ...p, jerseyNumber: 30 }),
    video.roster.map((p, i) => i ? p : { ...p, team: "white" }),
  ]) assert.throws(() => validateAnnotations({ ...video, roster }, match));
});

test("repaired-video coverage follows the audit and excludes missing frames as evidence", () => {
  for (const source of video.review.videos.filter((v) => v.audit)) {
    const audit = JSON.parse(fs.readFileSync(new URL(`../docs/${source.audit}`, import.meta.url)));
    assert.deepEqual(source.unavailableIntervals_s, audit.unavailableIntervals_s);
    assert.equal(audit.sourceUnchanged, true);
    for (const e of [...video.events, ...video.teamEvents].filter((e) => e.video === source.video)) {
      for (const [start, end] of source.unavailableIntervals_s) {
        assert.ok(e.end_s < start || e.time_s >= end, `${e.id} overlaps unavailable footage`);
      }
    }
  }
});

test("team rates use known outcomes, distinct attacking possessions and exclude low confidence", () => {
  const events = [
    tag("pass-ok", "pass", { playerId: "white_7" }),
    tag("pass-no", "pass", { time_s: 12, evidenceTime_s: 12, end_s: 13, outcome: "failure" }),
    tag("pass-unknown", "pass", { time_s: 14, evidenceTime_s: 14, end_s: 15, outcome: "unknown" }),
    tag("pass-low", "pass", { time_s: 16, evidenceTime_s: 16, end_s: 17, confidence: "low" }),
    tag("red-pass", "pass", { team: "red", jerseyNumber: 9 }),
    tag("goal", "shot", { outcome: "goal" }),
    tag("save", "shot", { time_s: 12, evidenceTime_s: 12, end_s: 13, outcome: "saved" }),
    tag("block", "shot", { time_s: 14, evidenceTime_s: 14, end_s: 15, outcome: "blocked" }),
    tag("shot-unknown", "shot", { time_s: 16, evidenceTime_s: 16, end_s: 17, outcome: "unknown" }),
    tag("attack", "attack", { time_s: 1, evidenceTime_s: 1, end_s: 15, shotIds: ["goal", "save", "block"], organized: true, buildUpIds: ["progression"] }),
    tag("failed-attack", "attack", { time_s: 20, evidenceTime_s: 20, end_s: 30, shotIds: [], organized: false, outcome: "failure" }),
    tag("unknown-attack", "attack", { time_s: 31, evidenceTime_s: 31, end_s: 35, shotIds: [], organized: null, outcome: "unknown" }),
    tag("defense", "defense", { outcome: "failure" }),
    tag("progression", "progression"),
  ];
  validateAnnotations(doc(events), match);
  const s = summarizeTeamEvents(events, "white");
  assert.deepEqual(s.passes, { total: 3, success: 1, failure: 1, unknown: 1, rate: 50 });
  assert.equal(s.excluded, 1);
  assert.equal(s.attacks.rate, 50);
  assert.equal(s.organization.total, 1);
  assert.equal(s.organization.rate, 100);
  assert.equal(s.organizationUnknown, 1);
  assert.equal(s.defense.rate, 0);
  assert.equal(s.tackles.rate, 0);
  assert.equal(s.progression.rate, 100);
  assert.deepEqual(s.shots, { total: 4, goals: 1, onTarget: 2, known: 3, unknown: 1, onTargetRate: 66.7, conversionRate: 33.3 });
  assert.equal(summarizePlayerEvents(events, "white", "white_7").passes.rate, 100);
  assert.equal(summarizePlayerEvents(events, "red", "jersey:red:9").passes.total, 1);
  const keys = new Set(events.filter((e) => e.team === "white").map(playerKey));
  assert.equal([...keys].reduce((n, key) => n + summarizePlayerEvents(events, "white", key).accepted, 0), s.accepted);
  assert.equal(summarizeTeamEvents(events.filter((e) => e.id !== "goal"), "white").shots.goals, 0);
});

test("reject contradictions, duplicate events, invalid identities, media and shot chains", () => {
  for (const changes of [
    { team: "blue" }, { playerId: "red_7" }, { playerId: "missing" }, { playerId: undefined },
    { jerseyNumber: -1 }, { jerseyNumber: "7" }, { jerseyNumber: 100 },
    { time_s: -1 }, { end_s: 0 }, { end_s: 9999 }, { part: 9 },
    { evidenceTime_s: 11 }, { video: "javascript:alert(1)" }, { confidence: "guess" },
    { type: "made-up" }, { outcome: "goal" }, { note: "" },
  ]) assert.throws(() => validateAnnotations(doc([tag("bad", "pass", changes)]), match));
  const pass = tag("same", "pass");
  assert.throws(() => validateAnnotations(doc([pass, pass]), match));
  assert.throws(() => validateAnnotations(doc([pass, { ...pass, id: "duplicate-moment" }]), match));
  assert.throws(() => validateAnnotations(doc([tag("attack", "attack", { organized: true, shotIds: ["missing"] })]), match));
  const shot = tag("shot", "shot", { outcome: "goal" });
  const attack = tag("attack", "attack", { organized: false, shotIds: ["shot"], end_s: 15 });
  for (const badShot of [
    { ...shot, team: "red" }, { ...shot, confidence: "low" },
    { ...shot, time_s: 16, evidenceTime_s: 16, end_s: 17 },
  ]) assert.throws(() => validateAnnotations(doc([attack, badShot]), match));
  assert.throws(() => validateAnnotations(doc([attack, shot,
    { ...attack, id: "reuse", time_s: 9, evidenceTime_s: 9 }]), match));
  assert.throws(() => validateAnnotations({ ...video, source: "example" }, match));
  assert.throws(() => validateAnnotations(doc([{ ...attack, organized: true }, shot]), match));
  assert.throws(() => validateAnnotations(doc([{ ...attack, organized: true, buildUpIds: ["shot"] }, shot]), match));
  assert.throws(() => validateAnnotations(doc([tag("defense", "defense", { action: "made-up" })]), match));
});

test("all-language UI exposes teams, all players, unknown identities, rates and evidence", () => {
  for (const lang of ["zh-Hans", "zh-Hant", "en"]) {
    const html = renderTeamEvidence(video, lang, match);
    assert.match(html, /white_7/);
    assert.match(html, /red_7/);
    assert.match(html, /100% \(1\/1\)/);
    assert.match(html, /— \(0\/0\)/);
    assert.match(html, /match\/clips\/white_7.mp4#t=6.5/);
    assert.match(html, /match\/clips\/white_7.mp4#t=7.5/);
    assert.doesNotMatch(html, /NaN|Infinity|undefined/);
  }
  assert.match(renderTeamEvidence(video, "zh-Hans", match), /未知球员（可能包含不同人）/);
  const escaped = renderTeamEvidence(doc([{ ...video.teamEvents[0], note: "<script>alert(1)</script>" }]), "en", match);
  assert.doesNotMatch(escaped, /<script>/);
  assert.match(escaped, /&lt;script&gt;/);
});
