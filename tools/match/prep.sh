#!/bin/bash
# 1) 每 10 秒按时间点 seek,Metal(VideoToolbox)硬解 4K HEVC 并裁出场地带状区域,供 gpt-6.3-astra 定位球员
# 2) Metal(VideoToolbox)硬解 + h264_videotoolbox 硬编,转为 480p 供页面播放(磁盘顺序读,逐个处理)
SRC="${SRC:-/Users/lokinfey/Downloads/2026.5.14三中VS一中}"
OUT="$(cd "$(dirname "$0")/../.." && pwd)/docs/match/video"
WORK="${WORK:-/tmp/yt-match}"
STEP=10
mkdir -p "$OUT"
for n in 1 2 3 4; do
  f=$(ls "$SRC"/*000${n}_D.MP4); mkdir -p "$WORK/coarse/p$n"
  dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f"); dur=${dur%.*}
  i=1
  for ((t=0; t<dur-1; t+=STEP)); do
    out=$(printf "%s/coarse/p%d/%04d.jpg" "$WORK" "$n" "$i")
    ffmpeg -hide_banner -loglevel error -y -hwaccel videotoolbox -ss $t -i "$f" -map 0:v:0 -frames:v 1 -vf "crop=2900:600:940:700" -q:v 3 "$out.tmp.jpg" && mv "$out.tmp.jpg" "$out"
    i=$((i+1))
  done
  echo "frames p$n done ($((i-1)))"
done
for n in 1 2 3 4; do
  f=$(ls "$SRC"/*000${n}_D.MP4)
  ffmpeg -hide_banner -loglevel error -y -hwaccel videotoolbox -i "$f" -map 0:v:0 -an \
    -vf "fps=25,scale=854:480:flags=fast_bilinear" -c:v h264_videotoolbox -b:v 450k -maxrate 600k -bufsize 1200k -pix_fmt yuv420p -movflags +faststart "$OUT/p$n.mp4" && echo "video p$n done"
done
echo PREPDONE
