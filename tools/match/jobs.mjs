// 生成 coarse 定位任务(跳过尚在写入的最新一帧)。用法: node jobs.mjs [--final]
import fs from "node:fs";
const W = process.env.WORK || "/tmp/yt-match";
const final = process.argv.includes("--final");
fs.mkdirSync(`${W}/loc`, { recursive: true });
const jobs = [];
for (let p = 1; p <= 4; p++) {
  const dir = `${W}/coarse/p${p}`;
  if (!fs.existsSync(dir)) continue;
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".jpg") && !f.includes(".tmp")).sort();
  if (!final) files.pop();
  for (const f of files) jobs.push({ image: `${dir}/${f}`, out: `${W}/loc/c_p${p}_${f.replace(".jpg", "")}.json` });
}
fs.writeFileSync(`${W}/jobs.json`, JSON.stringify(jobs));
console.log(jobs.length, "jobs");
