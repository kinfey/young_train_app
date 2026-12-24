import express from "express";
import multer from "multer";
import { CopilotClient, approveAll } from "@github/copilot-sdk";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODEL = process.env.MODEL || "gpt-6.3-astra";
const MAX_FRAMES = Number(process.env.MAX_FRAMES || 24);
const PORT = Number(process.env.PORT || 3000);

const app = express();
const upload = multer({ dest: path.join(os.tmpdir(), "yt-upload"), limits: { fileSize: 1024 ** 3 } });
app.use(express.static(path.join(__dirname, "docs")));

let client;
async function getClient() {
  if (!client) {
    client = new CopilotClient();
    await client.start();
  }
  return client;
}

async function extractFrames(video, dir) {
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video]);
  const duration = parseFloat(stdout) || 60;
  const n = Math.min(MAX_FRAMES, Math.max(4, Math.ceil(duration / 30)));
  const step = duration / n;
  const frames = [];
  for (let i = 0; i < n; i++) {
    const t = Math.min(duration - 0.1, i * step + step / 2);
    const file = path.join(dir, `frame_${String(i + 1).padStart(2, "0")}_t${Math.round(t)}s.jpg`);
    await run("ffmpeg", ["-y", "-ss", String(t), "-i", video, "-frames:v", "1", "-vf", "scale=1600:-2", "-q:v", "4", file]);
    frames.push({ file, t: Math.round(t) });
  }
  return { duration, frames };
}

const SCHEMA = `{
  "session": {
    "drill_name": "识别出的训练项目名称(如 传接球三角、运球绕桩、1v1对抗、小场地4v4、射门练习、热身跑动)",
    "drill_category": "热身|传控|运球|射门|对抗|体能|防守|其他",
    "drill_normative": "该训练组织是否规范的一句话评价",
    "drill_normative_score": 0-100,
    "segments": [{"start_s":0,"end_s":0,"name":"环节名","note":""}],
    "player_count_detected": 0,
    "scores": {"plan_execution":0-100,"technique":0-100,"completion_quality":0-100,"safety_discipline":0-100},
    "summary": "整场总结(中文)",
    "improvements": ["下一场训练的具体改进建议,按优先级"],
    "next_session_plan": [{"drill":"","minutes":0,"focus":""}]
  },
  "plan_execution": {"project_match":0-100,"duration_match":0-100,"order_match":0-100,"findings":[""]},
  "players": [{
    "id": "球员标识(球衣颜色+号码/位置,如 红衣7号)",
    "role": "位置或角色(如 前锋/中场/门将/未知)",
    "plan_execution": {"score":0-100,"project":0-100,"duration":0-100,"order":0-100,"comment":""},
    "technique": {"score":0-100,"actions":[{"action":"关键动作(传球/接球/运球/射门/转身/防守站位等)","standard":0-100,"issue":"问题","correction":"纠正方法(青训基础,细化到身体姿态/触球部位/支撑脚等)","time_s":0}]},
    "quality": {"score":0-100,"completion_rate":0-100,"intensity":0-100,"comment":""},
    "safety": {"score":0-100,"dangerous_moves":[""],"field_discipline":"场地/站位","assembly_order":"集合秩序","comment":""},
    "strengths": [""],
    "improvements": ["针对该球员的具体改进建议"]
  }],
  "safety_events": [{"time_s":0,"player":"","type":"危险动作|场地隐患|集合秩序","detail":"","advice":""}]
}`;

function buildPrompt(frames, duration, meta) {
  return `你是一名资深青少年足球青训教练与运动分析师(遵循 U8-U14 青训基础原则)。
下面附带了一段训练视频按时间顺序均匀抽取的 ${frames.length} 帧关键帧(文件名含序号和时间秒数,视频总长约 ${Math.round(duration)} 秒)。
请逐一分析视频中【每一位可辨识的球员】的训练过程,并识别训练项目名称及其组织规范性。

训练计划(教练提供,可能为空): ${meta.plan || "未提供,请根据画面推断并评估合理性"}
计划总时长(分钟): ${meta.planMinutes || "未提供"}
拍摄:可能为无人机俯拍(球员较小),请结合球衣颜色与站位辨识。
年龄组: ${meta.age || "U10"};场地: 标准七人制。

必须覆盖四个维度:
1. 计划执行率:项目 / 时长 / 顺序 是否与计划一致;
2. 技术动作规范:关键动作标准度,逐动作指出问题并给出可执行的纠正方法;
3. 训练完成质量:完成率 + 对抗强度;
4. 安全与纪律:危险动作 / 场地 / 集合秩序。

要求:
- 只依据画面可见证据,不要编造具体事件;但所有评分字段必须给出 0-100 的数值估分(依据抽样帧的定性判断),证据不足时给保守分并在 comment/summary 说明置信度低,不得返回 null;
- 未提供计划时,以"热身→技术→对抗"的青训常规结构作为参照评估计划执行;
- 用球衣颜色/号码/站位区分球员,保持各帧中同一球员 id 一致;
- 面向青训基础,语气积极,建议具体到身体姿态、触球部位、支撑脚、视线、步频等;
- 全部使用简体中文;
- 只输出一个 JSON 对象,不要 Markdown 代码围栏,不要任何额外文字,结构如下:
${SCHEMA}`;
}

function parseJson(text) {
  const s = text.indexOf("{"), e = text.lastIndexOf("}");
  if (s < 0 || e < 0) throw new Error("模型未返回 JSON");
  return JSON.parse(text.slice(s, e + 1));
}

app.post("/api/analyze", upload.single("video"), async (req, res) => {
  const localPath = req.body.localPath?.trim();
  if (!req.file && !localPath) return res.status(400).json({ error: "请上传视频文件或填写本机路径" });
  const videoPath = req.file?.path ?? localPath;
  if (!req.file) {
    const ok = await fs.stat(videoPath).then((st) => st.isFile(), () => false);
    if (!ok) return res.status(400).json({ error: "本机路径不存在: " + videoPath });
  }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "yt-frames-"));
  let session;
  try {
    const { duration, frames } = await extractFrames(videoPath, dir);
    const c = await getClient();
    session = await c.createSession({
      model: MODEL,
      onPermissionRequest: approveAll,
      availableTools: [],
      systemMessage: { mode: "append", content: "你是足球青训视频分析引擎,只输出符合要求的 JSON。" },
    });
    const reply = await session.sendAndWait(
      {
        prompt: buildPrompt(frames, duration, req.body),
        attachments: frames.map((f) => ({ type: "file", path: f.file, displayName: path.basename(f.file) })),
      },
      600000,
    );
    const result = parseJson(reply?.data?.content || "");
    res.json({ model: MODEL, duration, frameCount: frames.length, result });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: String(err.message || err) });
  } finally {
    await session?.disconnect().catch(() => {});
    fs.rm(dir, { recursive: true, force: true });
    if (req.file) fs.rm(req.file.path, { force: true });
  }
});


// ---- 球员定位 + 片段截取 ----
const MEDIA = path.join(__dirname, "docs", "media");

async function locateFrame(c, frame, players) {
  const session = await c.createSession({ model: MODEL, onPermissionRequest: approveAll, availableTools: [],
    systemMessage: { mode: "append", content: "你是足球训练视频的目标定位引擎,只输出 JSON。" } });
  try {
    const prompt = `附图是训练视频第 ${frame.t} 秒的一帧(可能为无人机俯拍)。请在图中定位下列球员,返回每人的边界框。
球员(id 含球衣颜色/号码/袜色等特征): ${players.map((p) => p.id).join(" | ")}
规则: bbox 为 [x,y,w,h],均为相对整幅图的 0-1 归一化值(左上角为原点);看不到或无法确认的球员 bbox 置 null,宁缺毋滥;confidence 0-1。
只输出 JSON: {"boxes":[{"id":"...","bbox":[0,0,0,0],"confidence":0.0}]}`;
    const r = await session.sendAndWait({ prompt, attachments: [{ type: "file", path: frame.file, displayName: path.basename(frame.file) }] }, 300000);
    return parseJson(r?.data?.content || "").boxes || [];
  } finally { await session.disconnect().catch(() => {}); }
}

async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k], k); } catch (e) { console.error("locate fail", e.message); out[k] = []; } } }));
  return out;
}

app.post("/api/annotate", express.json({ limit: "20mb" }), async (req, res) => {
  const { localPath, result } = req.body || {};
  if (!localPath || !result?.players?.length) return res.status(400).json({ error: "需要 localPath 与 result" });
  const id = Date.now().toString(36);
  const dir = path.join(MEDIA, id);
  await fs.mkdir(dir, { recursive: true });
  try {
    const { duration, frames } = await extractFrames(localPath, dir);
    const c = await getClient();
    const players = result.players;
    const boxesPer = await pool(frames, 4, (f) => locateFrame(c, f, players));
    const out = [];
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i], base = `f${String(i + 1).padStart(2, "0")}`;
      const clip = `${base}.mp4`;
      await fs.rename(f.file, path.join(dir, `${base}.jpg`));
      const start = Math.max(0, f.t - 4);
      await run("ffmpeg", ["-y", "-ss", String(start), "-i", localPath, "-t", "8", "-an", "-vf", "scale=1280:-2", "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path.join(dir, clip)]);
      out.push({ t: f.t, clipStart: start, image: `media/${id}/${base}.jpg`, clip: `media/${id}/${clip}`, boxes: boxesPer[i] });
    }
    const data = { duration, frames: out };
    await fs.writeFile(path.join(dir, "annotations.json"), JSON.stringify(data));
    res.json(data);
  } catch (err) { console.error(err); res.status(500).json({ error: String(err.message || err) }); }
});

app.get("/api/health", (_req, res) => res.json({ ok: true, model: MODEL }));

app.listen(PORT, () => console.log(`青训分析平台: http://localhost:${PORT}  model=${MODEL}`));
process.on("SIGINT", async () => { await client?.stop(); process.exit(0); });
