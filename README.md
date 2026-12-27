# PitchLab 青训 · 足球训练视频智能分析平台

基于 **GitHub Copilot SDK + gpt-6.3-astra** 的青训训练视频分析:对视频抽帧后逐球员评估四个维度,并输出纠正动作与下一场训练建议。

- 计划执行率(项目 / 时长 / 顺序)
- 技术动作规范(关键动作标准度,逐动作纠正)
- 训练完成质量(完成率 + 对抗强度)
- 安全与纪律(危险动作 / 场地 / 集合秩序)
- 每名球员的关键片段:定位 + 标注(圆圈=技术动作,方框=环节位置,红色虚线=安全风险)
- 标准七人制场地测算(人均面积、球数、基础触球目标等)

在线演示(GitHub Pages):https://kinfey.github.io/young_train_app/

## 本地运行 / 重新分析

```bash
npm install
npm start            # http://localhost:3000 ,静态页面在 docs/
```

- 需要 `ffmpeg`/`ffprobe`,并已登录 GitHub Copilot。
- `POST /api/analyze`(表单字段 `video` 或 `localPath`、`plan`、`planMinutes`、`age`)分析视频;`POST /api/annotate` 定位球员并截取片段。
- 页面 `docs/` 为纯 HTML + CSS + JS,逐帧跟踪轨迹由 `python3 tools/track.py`(OpenCV CSRT,以关键帧定位为起点)生成到 `docs/sample-dji-tracks.json`;演示数据来自 `docs/sample-dji.json` 与 `docs/sample-dji-annot.json`。
- 评分基于抽样帧的定性判断,仅供教练参考。

## 多语言 / Languages

支持简体中文、繁體中文、English；右上角切换，或使用 `?lang=en` / `?lang=zh-Hant`。报告数据由 `tools/translate.mjs`（Copilot SDK）翻译生成。

## 首页与 7 vs 7 比赛重温

- `docs/index.html` 为入口:选择 **足球训练**(`training.html`,原页面)或 **7 vs 7 比赛重温**(`match.html`)。
- 比赛重温:对 4 段 4K 斜向机位视频(上/下半场各 2 段)做阵型与逐人分析,**不使用 YOLO,球员定位与分析全部由 gpt-6.3-astra(Copilot SDK)完成**。
  - 页面视频为 480p,由 Apple Metal(`h264_videotoolbox`)硬件转码;叠加模拟 55×35 m 七人制球场网格、阵型折线、球员站位与轨迹。
  - 斜视角处理:由球员身高(像素)随画面行拟合透视比例,校正后映射到模拟球场;跑动距离为球场模拟坐标下的路径长度,以 1 秒密集窗口估计的曲折系数补偿 10 秒抽样并外推到整个半场(估算,误差可达 ±25%)。
  - 每名球员有一段合成好的分析片段(`docs/match/clips/<id>[.zh-Hant|.en].mp4`,4K 跟拍裁切 + 圆环/轨迹/小地图/点评字幕,Metal 编码),并配球员状态、跑位、站位、问题与建议;另有两队优势/问题与对位结论。
  - 局限:球员为"位置槽"(按纵深角色跨半场合并),10 秒抽样无法保证真实身份连续;号码识别不稳定;红队攻防方向由 astra 判定,需人工核对。

流水线(视频路径用环境变量 `MATCH_DIR` 指定,工作目录 `/tmp/yt-match`):

```bash
bash tools/match/prep.sh                       # 抽帧 + 480p Metal 转码 -> docs/match/video/p1..p4.mp4
node tools/match/jobs.mjs --final && node tools/match/locate.mjs /tmp/yt-match/jobs.json 8   # astra 定位球员
node tools/match/dirs.mjs                      # astra 判定红队防守方向
node tools/match/windows.mjs && node tools/match/locate.mjs /tmp/yt-match/jobs_dense.json 8 # 1 秒密集窗口
node tools/match/build.mjs                     # 透视校正 + 模拟球场 + 跟踪 + 距离
node tools/match/analyze.mjs                   # astra 阵型/逐人分析 -> docs/match/data.json
node tools/match/translate.mjs                 # 繁體 / English 数据
python3 tools/match/clips.py [docs/match/data.json|data.zh-Hant.json|data.en.json]   # 合成每名球员片段(依赖 opencv/Pillow)
```
