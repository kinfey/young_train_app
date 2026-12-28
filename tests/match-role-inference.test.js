import test from "node:test";
import assert from "node:assert/strict";
import { addRoleMetrics, ROLE_METRICS } from "../docs/match-role-inference.js";
import { renderRoleGroups } from "../docs/match-inference-view.js";

function fixture(times = [0, 10, 20]) {
  const roles = ["goalkeeper", "defender", "defender", "midfielder", "midfielder", "midfielder", "forward"];
  const xy = [[4, 17.5], [16, 10], [20, 26], [30, 17.5], [30, 17.5], [30, 17.5], [40, 17.5]];
  return { pitch: { L: 55, W: 35 }, recoveries: [],
    options: { maxGapSeconds: 10, maxSpeedMps: 8, unavailable: {}, supportMaxM: 15, laneBlockRadiusM: 2 },
    players: ["red", "white"].flatMap((team) => roles.map((role, i) => ({
      id: `${team}-${i}`, team, roles: { 1: role, 2: role },
      positions: times.map((time) => ({ part: 1, half: 1, time, depth: xy[i][0], width: xy[i][1] })),
    }))) };
}
const profile = (d, id, role) => d.roleProfiles.find((p) => p.playerId === id && (!role || p.role === role));
const teamRole = (d, role) => d.roleTeams.find((t) => t.team === "red" && t.role === role);

test("GK outings use hysteresis and reset at a gap, not repeated high samples", () => {
  const d = fixture([0, 10, 20, 30, 40, 50]);
  const keeper = d.players[0];
  keeper.positions.forEach((p, i) => p.depth = [4, 13, 16, 7, 13, 6][i]);
  addRoleMetrics(d);
  const m = profile(d, keeper.id).metrics;
  assert.equal(m.excursions.value, 2);
  assert.equal(m.excursionPeak.value, 16);
  assert.equal(m.goalDistance.value, 9.8);
  assert.equal(m.depthSpan.value, 12);
  assert.equal(m.defenderGap.value, 8.2);
  assert.equal(m.recoveries, undefined);
  keeper.positions[4].time = 70;
  keeper.positions[5].time = 80;
  addRoleMetrics(d);
  assert.equal(profile(d, keeper.id).metrics.excursions.value, 1);
});

test("team back-line frames are deduplicated and incomplete target lines are excluded", () => {
  const d = fixture();
  d.players.find((p) => p.id === "red-3").positions.splice(1, 1);
  addRoleMetrics(d);
  const back = teamRole(d, "defender").metrics;
  assert.equal(back.lineHeight.value, 18);
  assert.equal(back.lineWidth.value, 16);
  assert.equal(back.lineWidth.denominator, 3);
  assert.equal(back.compactness.value, 16.5);
  assert.equal(back.midfielderGap.value, 12);
  assert.equal(back.midfielderGap.denominator, 4);
  assert.equal(profile(d, "red-1").metrics.lineWidth.denominator, 3);
  const mid = teamRole(d, "midfielder").metrics;
  assert.ok(mid.gridArea.value < d.roleProfiles.filter((p) =>
    p.team === "red" && p.role === "midfielder").reduce((s, p) => s + p.metrics.gridArea.value, 0));
  assert.equal(mid.attackingShare.value + mid.defendingShare.value, 100);
});

test("role changes partition metrics; high-speed share uses seconds, not average percentages", () => {
  const d = fixture();
  const changed = d.players.find((p) => p.id === "red-3");
  changed.roles[2] = "defender";
  changed.positions = [
    { part: 1, half: 1, time: 0, depth: 0, width: 17.5 },
    { part: 1, half: 1, time: 10, depth: 50, width: 17.5 },
    { part: 3, half: 2, time: 0, depth: 12, width: 17.5 },
    { part: 3, half: 2, time: 10, depth: 13, width: 17.5 },
  ];
  addRoleMetrics(d);
  const mf = profile(d, changed.id, "midfielder"), df = profile(d, changed.id, "defender");
  assert.equal(mf.metrics.pathM.value, 50);
  assert.equal(df.metrics.pathM.value, 1);
  assert.equal(mf.metrics.highSpeedShare.value, 100);
  assert.equal(df.metrics.highSpeedShare.value, 0);
  assert.equal(teamRole(d, "midfielder").metrics.highSpeedShare.value, 20);
  assert.deepEqual(mf.halves, [1]);
  assert.deepEqual(df.halves, [2]);
  const html = renderRoleGroups(d);
  const rows = [...html.matchAll(/<tr data-inferred-player="red-3"[\s\S]*?<\/tr>/g)].map((m) => m[0]);
  assert.equal(rows.length, 2);
  const midfielder = rows.find((s) => s.includes('data-role="midfielder"'));
  const defender = rows.find((s) => s.includes('data-role="defender"'));
  assert.match(midfielder, /data-role-metric="forwardLinks"/);
  assert.doesNotMatch(midfielder, /data-role-metric="recoveries"|data-role-metric="lineWidth"/);
  assert.match(defender, /data-role-metric="lineWidth"/);
  assert.doesNotMatch(defender, /data-role-metric="forwardLinks"|data-role-metric="excursions"/);
});

test("forward entries and width excursions are counted once; approach is not a tackle", () => {
  const d = fixture([0, 10, 20, 30, 40]);
  const fw = d.players.find((p) => p.id === "red-6");
  fw.positions.forEach((p, i) => {
    p.depth = [39, 45, 46, 40, 45][i];
    p.width = [17.5, 30, 31, 20, 30][i];
  });
  addRoleMetrics(d);
  assert.equal(profile(d, fw.id).metrics.frontEntries.value, 2);
  assert.equal(profile(d, fw.id).metrics.wideRuns.value, 2);
  const approach = fixture();
  approach.players.find((p) => p.id === "red-6").positions.forEach((p, i) => p.depth = 30 + i * 4);
  approach.players.find((p) => p.id === "white-1").positions.forEach((p) => {
    p.depth = 15; p.width = 17.5;
  });
  addRoleMetrics(approach);
  assert.equal(profile(approach, "red-6").metrics.pressingRuns.value, 1);
  assert.equal(profile(approach, "red-6").metrics.tackles, undefined);
});

test("directional movement candidates rearm after reversal, not on every sample", () => {
  const d = fixture([0, 10, 20, 30, 40, 50, 60, 70]);
  const midfielder = d.players.find((p) => p.id === "red-3");
  midfielder.positions.forEach((p, i) => {
    p.depth = [10, 13, 16, 19, 22, 19, 25, 25][i];
    p.width = [5, 8, 11, 14, 17, 14, 20, 20][i];
  });
  addRoleMetrics(d);
  const m = profile(d, midfielder.id).metrics;
  assert.equal(m.pushes.value, 2);
  assert.equal(m.drops.value, 0);
  assert.equal(m.lateralSwitches.value, 2);
  assert.equal(m.lateralM.value, 21);
});

test("all fourteen IDs survive empty data with null rates and only relevant metric sets", () => {
  const d = fixture([]);
  addRoleMetrics(d);
  assert.equal(new Set(d.roleProfiles.map((p) => p.playerId)).size, 14);
  for (const p of d.roleProfiles) {
    assert.deepEqual(Object.keys(p.metrics), [...ROLE_METRICS.common, ...ROLE_METRICS[p.role]]);
    assert.equal(p.metrics.highSpeedShare.value, null);
    assert.equal(p.metrics.meanDepth.value, null);
    assert.equal(p.metrics.pathM.value, 0);
  }
  assert.match(renderRoleGroups(d), /无有效样本/);
});
