import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { buildInference } from "../docs/match-inference.js";
import { renderInference, loadInference } from "../docs/match-inference-view.js";
import { validateAnnotations, summarizeRecoveryEvents } from "../docs/match-events.js";
import { summarizeTeamEvents } from "../docs/match-team-events.js";

const options = { redDefends: { 1: "left", 3: "right" }, windows: { 1: [0, 100], 3: [0, 100] }, unavailable: {} };
function fixture(times = [0, 10, 20, 30, 40]) {
  return { pitch: { L: 55, W: 35 },
    parts: [{ part: 1, half: 1, duration: 110, video: "match/video/p1.repaired.mp4" },
      { part: 3, half: 2, duration: 110, video: "match/video/p3.repaired.mp4" }],
    players: ["red", "white"].flatMap((team) => Array.from({ length: 7 }, (_, i) => ({
      id: `${team}_${i + 1}`, team,
      track: times.map((t) => [1, t, team === "red" ? 2 + i * 4 : 53 - i * 4, 4 + i * 4]),
    }))) };
}

test("role-slot retreat is one hypothesis, never a tackle, regain, counter or confirmed event", () => {
  const match = fixture();
  const forward = match.players.find((p) => p.id === "red_7");
  forward.track = [35, 23, 22, 21, 35].map((u, i) => [1, i * 10, u, 28]);
  for (const p of match.players.filter((p) => p.team === "red" && p !== forward)) {
    for (const r of p.track) if (r[1] >= 30) r[2] += 8;
  }
  const original = JSON.stringify(match);
  const d = buildInference(match, options), events = d.recoveries.filter((e) => e.team === "red");
  assert.equal(events.length, 1);
  assert.equal(events[0].observedOwnHalfSeconds, 20);
  assert.equal(events[0].retreatDepthM, 14);
  assert.equal(events[0].start_s, 0);
  assert.equal(events[0].end_s, 40);
  assert.equal(events[0].endReason, "returned-to-attacking-half");
  assert.equal(events[0].teamRegainedPossession, null);
  assert.equal(events[0].counterattack, null);
  assert.equal(events[0].defensiveParticipation, "unknown");
  assert.equal(events[0].forwardShapeShift, true);
  assert.equal(events[0].forwardShiftM, 6.6);
  assert.equal(summarizeRecoveryEvents(events).total, 0);
  assert.equal(JSON.stringify(match), original);
  assert.equal(d.players.length, 14);
  assert.equal(d.players.find((p) => p.id === "red-position-7").sourceSlots[1], "red_7");
});

test("gaps, missing footage, outside samples and part boundaries cannot fabricate retreat continuity", () => {
  for (const changes of ["gap", "missing", "boundary", "nonconsecutive"]) {
    const match = fixture([0, 10, 20, 30]);
    const forward = match.players.find((p) => p.id === "red_7");
    forward.track = [[1, 0, 45, 28], [1, 10, 23, 28], [1, 20, 22, 28], [1, 30, 45, 28]];
    let settings = options;
    if (changes === "gap") forward.track.splice(1, 1);
    if (changes === "missing") settings = { ...options, unavailable: { 1: [[9, 11]] } };
    if (changes === "boundary") forward.track[2] = [3, 0, 33, 28];
    if (changes === "nonconsecutive") forward.track = [[1, 0, 35, 28], [1, 10, 23, 28], [1, 20, 27, 28], [1, 30, 22, 28], [1, 40, 35, 28]];
    const d = buildInference(match, settings);
    assert.equal(d.recoveries.filter((e) => e.team === "red").length, 0, changes);
  }
  const match = fixture([0, 10]);
  match.players[0].track.push([1, 20, -2, 8], [1, 10, 2, 4], [1, 30, 9, 40], [1, 5, 4, 4]);
  const d = buildInference(match, options);
  assert.equal(d.players.find((p) => p.sourceSlots[1] === "red_1").statistics.samples, 2);
  assert.ok(d.players.every((p) => p.statistics.sampledPathM === 0));
});

test("roles are recomputed from positions, direction flips are not distance, empty slots stay visible", () => {
  const match = fixture([0, 10]);
  for (const p of match.players) p.track.push(...p.track.map((r) => [3, r[1], 55 - r[2], r[3]]));
  match.players[0].track = [[1, 0, 50, 4], [1, 10, 50, 4], [3, 0, 5, 4], [3, 10, 5, 4]];
  const d = buildInference(match, options);
  const advanced = d.players.find((p) => p.id === "red-position-7");
  assert.equal(advanced.sourceSlots[1], "red_1");
  assert.equal(advanced.statistics.sampledPathM, 0);
  assert.equal(advanced.statistics.connectedSeconds, 20);
  assert.equal(advanced.statistics.meanDepthM, 50);
  const empty = fixture();
  empty.players.forEach((p) => p.track = []);
  const blank = buildInference(empty, options);
  assert.equal(blank.players.length, 14);
  assert.ok(blank.players.every((p) => p.statistics.meanDepthM === null && p.statistics.samples === 0));
  assert.match(renderInference(blank), /无有效样本/);
});

test("spatial opportunities merge frames and never become passes or possession statistics", () => {
  const match = fixture([0, 10, 20]);
  for (const p of match.players) {
    const i = Number(p.id.split("_")[1]) - 1;
    p.track = [0, 10, 20].map((t) => [1, t, p.team === "red" ? 2 + i * 4 : 53 - i * 4, p.team === "red" ? 4 : 30]);
  }
  const d = buildInference(match, options);
  const link = d.supportLinks.find((e) => e.from === "red-position-1" && e.to === "red-position-2");
  assert.equal(link.episodes, 1);
  assert.equal(link.sampledFrames, 3);
  for (const t of d.teams) {
    assert.equal(t.passes, null);
    assert.equal(t.possessionTransfers, null);
    assert.equal(d.players.filter((p) => p.team === t.team).reduce((v, p) => v + p.supportEpisodes, 0), t.supportEpisodes * 2);
  }
});

test("published inference is reproducible, covers fourteen slots and leaves confirmed tags unchanged", () => {
  const bytes = fs.readFileSync(new URL("../docs/match/data.json", import.meta.url));
  const match = JSON.parse(bytes);
  const published = JSON.parse(fs.readFileSync(new URL("../docs/match/position-inferences.json", import.meta.url)));
  const recomputed = buildInference(match);
  recomputed.provenance.inputSha256 = createHash("sha256").update(bytes).digest("hex");
  assert.deepEqual(published, recomputed);
  const confirmed = JSON.parse(fs.readFileSync(new URL("../docs/match/video-annotations.json", import.meta.url)));
  validateAnnotations(confirmed, match);
  assert.equal(summarizeRecoveryEvents(confirmed.events).total, 0);
  assert.equal(summarizeTeamEvents(confirmed.teamEvents, "red").shots.total, 4);
  assert.throws(() => validateAnnotations(published, match));
  for (const lang of ["zh-Hans", "zh-Hant", "en"]) {
    const html = renderInference(published, lang);
    assert.equal(new Set([...html.matchAll(/data-inferred-player="([^"]+)"/g)].map((m) => m[1])).size, 14);
    assert.doesNotMatch(html, /NaN|Infinity|undefined/);
    assert.match(html, /data-source="inference"/);
    assert.match(html, /低置信度|low confidence/);
  }
  for (const t of published.teams) {
    assert.equal(t.heat.reduce((n, v) => n + v, 0), t.samples);
    assert.equal(t.recoveryCandidates, published.recoveries.filter((e) => e.team === t.team).length);
  }
});

test("load failure is explicit and cannot appear as zero inferred events", async () => {
  const root = { innerHTML: "", textContent: "" };
  await loadInference(root, "zh-Hans", async () => ({ ok: false }));
  assert.match(root.textContent, /加载失败/);
  assert.equal(root.innerHTML, "");
  await loadInference(root, "en", async () => ({ ok: true, json: async () => ({ source: "video" }) }));
  assert.match(root.textContent, /unavailable/);
});
