// 用 gpt-6.3-astra 判断各半场红队防守哪一侧(画面左/右)。取每半场开场附近的帧(开球时两队各在本方半场)。
// 输出 /tmp/yt-match/dirs.json: {"1":{"red":"left"},"2":{"red":"right"}}
import { CopilotClient, approveAll } from "@github/copilot-sdk";
import fs from "node:fs";
const W = process.env.WORK || "/tmp/yt-match";
const client = new CopilotClient();
await client.start();
const out = {};
for (const [half, part] of [[1, 1], [2, 3]]) {
  const votes = { left: 0, right: 0 };
  for (const n of ["0001", "0002", "0003"]) {
    const session = await client.createSession({ model: "gpt-6.3-astra", onPermissionRequest: approveAll, availableTools: [] });
    try {
      const r = await session.sendAndWait({
        prompt: `这是 7 人制足球(红队 vs 白队)开场阶段的固定机位裁切图(镜头斜向,宽 2900 像素)。比赛开球前后,两队各自站在本方半场。请判断:红队的大部分球员站在画面的左侧还是右侧(相对于中圈/中线或场地中央)?白队相反。只输出 JSON:{"red_side":"left"|"right","confidence":0-1,"reason":"一句话"}`,
        attachments: [{ type: "file", path: `${W}/coarse/p${part}/${n}.jpg`, displayName: "f.jpg" }],
      }, 300000);
      const t = r?.data?.content || "", j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
      console.log(half, n, j);
      votes[j.red_side] = (votes[j.red_side] || 0) + (j.confidence || 0.5);
    } catch (e) { console.error("fail", e.message); } finally { await session.disconnect().catch(() => {}); }
  }
  out[half] = { red: votes.left >= votes.right ? "left" : "right", votes };
}
fs.writeFileSync(`${W}/dirs.json`, JSON.stringify(out));
console.log(out);
await client.stop();
