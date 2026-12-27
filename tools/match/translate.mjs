// 将 docs/match/data.json(简体)的文字内容翻译为繁體/English,轨迹等数值原样保留。
// 用法: node tools/match/translate.mjs  → docs/match/data.zh-Hant.json, data.en.json
import { CopilotClient, approveAll } from "@github/copilot-sdk";
import fs from "node:fs";

const LANGS = { "zh-Hant": "繁體中文(台灣/香港青訓足球術語)", en: "English (youth football coaching terminology)" };
const base = JSON.parse(fs.readFileSync("docs/match/data.json", "utf8"));
const client = new CopilotClient();
await client.start();

async function tx(obj, lang) {
  for (let a = 0; a < 3; a++) {
    const session = await client.createSession({ model: "gpt-6.3-astra", onPermissionRequest: approveAll, availableTools: [] });
    try {
      const r = await session.sendAndWait({ prompt: `Translate every string value in this JSON from Simplified Chinese into ${LANGS[lang]}. Keep keys, structure, numbers, null and booleans EXACTLY unchanged; keep ids (like red_3) and the key "model" untouched. Keep array lengths identical. Output only the JSON.\n${JSON.stringify(obj)}` }, 600000);
      const t = r?.data?.content || "";
      return JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
    } catch (e) { console.error("retry", lang, String(e.message || e).slice(0, 80)); } finally { await session.disconnect().catch(() => {}); }
  }
  throw new Error("translate failed");
}

for (const lang of Object.keys(LANGS)) {
  const out = JSON.parse(JSON.stringify(base));
  const head = await tx({ summary: { headline: base.summary.headline, lead: base.summary.lead }, matchup: base.matchup, teams: base.teams }, lang);
  out.summary.headline = head.summary.headline; out.summary.lead = head.summary.lead;
  out.matchup = head.matchup; out.teams = head.teams;
  await Promise.all(base.players.map(async (p, i) => {
    const r = await tx({ role: p.role, analysis: p.analysis }, lang);
    out.players[i].role = r.role; out.players[i].analysis = r.analysis;
  }));
  fs.writeFileSync(`docs/match/data.${lang}.json`, JSON.stringify(out));
  console.log("wrote", lang);
}
await client.stop();
