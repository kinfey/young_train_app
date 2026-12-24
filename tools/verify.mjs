// Verify jersey numbers of located boxes with the vision model; writes docs/sample-dji-verify.json
// { "<frameIdx>|<id>": { read: "32"|null, ok: true|false|null } }   (run from repo root: env -u COPILOT_CLI_PATH node tools/verify.mjs)
import { CopilotClient, approveAll } from "@github/copilot-sdk";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const MODEL = process.env.MODEL || "gpt-6.3-astra";
const ann = JSON.parse(fs.readFileSync("docs/sample-dji-annot.json", "utf8"));
const tmp = fs.mkdtempSync("/tmp/verify-");
const numOf = (id) => (id.match(/\d+/) || [null])[0];

const jobs = [];
ann.frames.forEach((f, fi) => f.boxes.forEach((b) => { if (b.bbox && (b.confidence ?? 0) >= 0.5 && numOf(b.id)) jobs.push({ fi, f, b }); }));
console.log("jobs", jobs.length);

const client = new CopilotClient(); await client.start();
const out = {};
async function verify({ fi, f, b }) {
  const [x, y, w, h] = b.bbox, W = 1600, H = 900;
  const cx = (x + w / 2) * W, cy = (y + h / 2) * H, s = Math.max(w * W, h * H) * 1.8 + 40;
  const file = path.join(tmp, `${fi}_${Math.random().toString(36).slice(2)}.png`);
  // crop around the player, upscale 6x, no overlay so the digits stay clean; the player is at the image centre
  execFileSync("ffmpeg", ["-y", "-i", path.join("docs", f.image), "-vf", `crop=${Math.round(s)}:${Math.round(s)}:${Math.max(0, Math.round(cx - s / 2))}:${Math.max(0, Math.round(cy - s / 2))},scale=640:640:flags=lanczos`, file], { stdio: "ignore" });
  const session = await client.createSession({ model: MODEL, onPermissionRequest: approveAll, availableTools: [], systemMessage: { mode: "append", content: "只输出 JSON。" } });
  try {
    const r = await session.sendAndWait({ prompt: `图片正中央的红衣球员(约占画面 1/3 高度)就是被追踪的目标。请读出他球衣背/前的号码。只看正中央那一个人,不要读旁边球员的号码;看不清就 read 置 null,不要猜。只输出 JSON: {"read":"32"|null,"note":"一句话"}`, attachments: [{ type: "file", path: file, displayName: "crop.png" }] }, 300000);
    const m = (r?.data?.content || "").match(/\{[\s\S]*\}/); const j = m ? JSON.parse(m[0]) : {};
    const read = j.read == null ? null : String(j.read).replace(/\D/g, "") || null;
    out[`${fi}|${b.id}`] = { read, ok: read == null ? null : read === numOf(b.id), note: j.note };
  } catch (e) { out[`${fi}|${b.id}`] = { read: null, ok: null, note: "err " + e.message }; }
  finally { await session.disconnect().catch(() => {}); }
}
let i = 0;
await Promise.all(Array.from({ length: 4 }, async () => { while (i < jobs.length) { const k = i++; await verify(jobs[k]); if (k % 10 === 0) console.log(k, "/", jobs.length); } }));
fs.writeFileSync("docs/sample-dji-verify.json", JSON.stringify(out, null, 1));
const v = Object.values(out);
console.log("ok", v.filter((x) => x.ok === true).length, "bad", v.filter((x) => x.ok === false).length, "unread", v.filter((x) => x.ok === null).length);
await client.stop(); fs.rmSync(tmp, { recursive: true, force: true });
