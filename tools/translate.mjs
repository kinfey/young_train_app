import { CopilotClient, approveAll } from "@github/copilot-sdk";
import fs from "node:fs/promises";

const [src, out, lang] = process.argv.slice(2);
const LANGS = { "zh-Hant": "繁體中文(台灣/香港青訓足球術語)", en: "English (youth football coaching terminology)" };
const data = JSON.parse(await fs.readFile(src, "utf8"));
const client = new CopilotClient();
await client.start();
const session = await client.createSession({ model: "gpt-6.3-astra", onPermissionRequest: approveAll, availableTools: [] });
const prompt = `Translate every human-readable string value in the following JSON from Simplified Chinese into ${LANGS[lang]}.
Rules:
- Keep the JSON structure, keys, numbers, nulls and booleans EXACTLY unchanged.
- Do NOT translate or alter the values of the key "id" inside result.players[] (identifiers) and keep "model" unchanged. All other strings, including safety_events[].player, MUST be translated.
- Add a top-level key "names": an object mapping EVERY distinct player id (from result.players[].id) to a short translated display name (e.g. "Red #30" for English, "紅衣30號" for 繁體).
- Output only the JSON object, no code fences.

${JSON.stringify(data)}`;
const r = await session.sendAndWait({ prompt }, 900000);
const t = r?.data?.content || "";
const j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
await fs.writeFile(out, JSON.stringify(j));
console.log("ok", lang, t.length);
await session.disconnect(); await client.stop();
