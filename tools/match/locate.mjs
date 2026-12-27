// 用 gpt-6.3-astra(Copilot SDK)定位场上每位球员。用法: node locate.mjs <jobs.json> [并发]
// jobs.json: [{ "image": "/path.jpg", "out": "/path.json" }];已存在的 out 会跳过(可断点续跑)
import { CopilotClient, approveAll } from "@github/copilot-sdk";
import fs from "node:fs/promises";

const MODEL = process.env.MODEL || "gpt-6.3-astra";
const [jobsFile, conc = "6"] = process.argv.slice(2);
const jobs = JSON.parse(await fs.readFile(jobsFile, "utf8"));

const PROMPT = (w, h) => `附图是 7 人制足球比赛(红队 vs 白队)固定机位的裁切图,尺寸 ${w}x${h} 像素,镜头为斜向广角,远处球员很小。
请找出【正在场上比赛】的所有球员,并给出每人的像素边界框(含头到脚)。
- team: "red" 红衣球员 | "white" 白衣球员 | "gk" 门将(穿与两队都不同的颜色,如绿/黄/蓝) | "ref" 裁判 | "other" 场外观众/替补/路人(不在比赛场地内的人)
- box: [x1,y1,x2,y2] 像素坐标,必须包住该球员全身;脚底中心 = ((x1+x2)/2, y2)
- number: 背号(清晰可见才填,否则 null);
- state: 跑动|快跑|慢跑|站立|行走|争抢|倒地 之一;action: 简短动作(带球/传球/射门/防守/跑位/盯人/无球移动/站桩等);
- 球:ball:{"x":,"y":} 像素中心,看不到则 null。
规则:只标可确认的人,宁缺毋滥;相邻重叠的球员要分别标出;场外的人一律标 "other"。
只输出 JSON,不要围栏:{"players":[{"team":"","box":[0,0,0,0],"number":null,"state":"","action":""}],"ball":null}`;

function parse(t) {
  const s = t.indexOf("{"), e = t.lastIndexOf("}");
  return JSON.parse(t.slice(s, e + 1));
}

const client = new CopilotClient();
await client.start();
let next = 0, done = 0, skipped = 0;
async function worker() {
  while (next < jobs.length) {
    const j = jobs[next++];
    if (await fs.stat(j.out).then(() => true, () => false)) { skipped++; continue; }
    for (let attempt = 0; attempt < 3; attempt++) {
      let session;
      try {
        session = await client.createSession({
          model: MODEL, onPermissionRequest: approveAll, availableTools: [],
          systemMessage: { mode: "append", content: "你是足球比赛视频的目标检测引擎,只输出 JSON。" },
        });
        const w = j.w || 2900, h = j.h || 600;
        const r = await session.sendAndWait({ prompt: PROMPT(w, h), attachments: [{ type: "file", path: j.image, displayName: "frame.jpg" }] }, 400000);
        const out = parse(r?.data?.content || "");
        await fs.writeFile(j.out, JSON.stringify(out));
        done++;
        if (done % 10 === 0) console.log(`done ${done}/${jobs.length - skipped}`);
        break;
      } catch (e) {
        console.error("fail", j.image, attempt, String(e.message || e).slice(0, 120));
      } finally { await session?.disconnect().catch(() => {}); }
    }
  }
}
await Promise.all(Array.from({ length: Number(conc) }, worker));
console.log(`finished: done=${done} skipped=${skipped}`);
await client.stop();
