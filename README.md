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
