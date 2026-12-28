import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createEvidencePanel } from "../docs/match-evidence.js";

const match = JSON.parse(fs.readFileSync(new URL("../docs/match/data.json", import.meta.url)));
const video = JSON.parse(fs.readFileSync(new URL("../docs/match/video-annotations.json", import.meta.url)));

test("read-only evidence preserves teams, players and review notes without the removed editor", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, "match/video-annotations.json");
    return { ok: true, json: async () => video };
  });
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true,
    get() { throw new Error("Evidence must not access old manual data"); } });
  t.after(() => previous ? Object.defineProperty(globalThis, "localStorage", previous) : delete globalThis.localStorage);
  const root = { innerHTML: "" };
  const panel = await createEvidencePanel(root, match);
  for (const lang of ["zh-Hans", "zh-Hant", "en"]) {
    panel.update(match, lang);
    assert.match(root.innerHTML, /data-player="red_7"/);
    assert.match(root.innerHTML, /data-player="white_7"/);
    assert.match(root.innerHTML, /match\/video\/p3.repaired.mp4#t=999.5/);
    assert.match(root.innerHTML, /100% \(3\/3\)/);
    assert.doesNotMatch(root.innerHTML, /<form|<select|<button|annotationForm|recoveryRows|recoveryConclusion/);
    assert.doesNotMatch(root.innerHTML, /单中锋主动回撤 · 视频标签与数据支撑|單中鋒主動回撤 · 視頻標籤與資料支持|Striker defensive recoveries · video evidence/);
  }
  panel.update(match, "zh-Hans");
  assert.match(root.innerHTML, /确认统计 · 球队与球员|复核范围与局限/);
});

test("unavailable or non-video evidence cannot masquerade as zero confirmed statistics", async (t) => {
  for (const response of [
    { ok: false },
    { ok: true, json: async () => ({ ...video, source: "manual" }) },
    { ok: true, json: async () => ({}) },
  ]) {
    t.mock.method(globalThis, "fetch", async () => response);
    const root = { innerHTML: "" };
    const panel = await createEvidencePanel(root, match);
    panel.update(match);
    assert.match(root.innerHTML, /role="alert".*视频标签加载失败/);
    assert.doesNotMatch(root.innerHTML, /<table|<button|人工标注|0 次回撤/);
    t.mock.restoreAll();
  }
});
