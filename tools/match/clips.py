#!/usr/bin/env python3
"""为每名球员合成独立的分析片段 mp4(烘焙进:球员圆环/号码、其余球员淡化、近 20 秒轨迹、
模拟 7 人制球场小地图、阵型折线、HUD 与点评字幕)。输入为 480p 比赛视频 + docs/match/data.json,
编码使用 Apple Metal(h264_videotoolbox)。

用法: python3 tools/match/clips.py [data.json] [player_id ...]
输出: docs/match/clips/<player_id>.mp4
"""
import json, math, subprocess, sys, os
import cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DOCS = os.path.join(ROOT, "docs")
DATA = sys.argv[1] if len(sys.argv) > 1 else os.path.join(DOCS, "match", "data.json")
ONLY = set(sys.argv[2:])
W, H, FPS = 854, 480, 25
BAND_W, BAND_H, BAND_X, BAND_Y = 2900, 600, 940, 700  # 与 locate 一致的 4K 裁切带
VW = W  # 跟拍窗口 854x480(4K 像素 1:1,不缩小,球员更清晰)
S = 1.0
WX0 = 0.0  # 当前帧跟拍窗口左边界(带内像素)


def px(nx, ny):
    return int((nx * 3840 - BAND_X - WX0) * S), int((ny * 2160 - BAND_Y) * S)
D = json.load(open(DATA, encoding="utf-8"))
LANG = "en" if DATA.endswith(".en.json") else "zh-Hant" if DATA.endswith(".zh-Hant.json") else "zh-Hans"
SUF = "" if LANG == "zh-Hans" else "." + LANG
TXT = {
    "zh-Hans": dict(red="红队", white="白队", h1="上半场", h2="下半场", cum="累计跑动", sim="模拟"),
    "zh-Hant": dict(red="紅隊", white="白隊", h1="上半場", h2="下半場", cum="累計跑動", sim="模擬"),
    "en": dict(red="Red", white="White", h1="1st half", h2="2nd half", cum="Distance", sim="Simulated"),
}[LANG]
C, P = D["calib"], D["pitch"]
HALF = {p["part"]: p["half"] for p in D["parts"]}
SRC4K = {1: "DJI_20260514173659_0001_D.MP4", 2: "DJI_20260514175713_0002_D.MP4", 3: "DJI_20260514181728_0003_D.MP4", 4: "DJI_20260514183743_0004_D.MP4"}
SRC4K = {k: os.path.join(os.environ.get("MATCH_DIR", "/Users/lokinfey/Downloads/2026.5.14三中VS一中"), v) for k, v in SRC4K.items()}
FONT = "/System/Library/Fonts/STHeiti Medium.ttc"
f_big, f_mid, f_sm = (ImageFont.truetype(FONT, s) for s in (20, 16, 13))
RED, WHITE, YEL = (68, 68, 239), (250, 250, 250), (21, 204, 250)  # BGR
COL = {"red": RED, "white": WHITE}


def by_part(p):
    o = {}
    for r in p["track"]:
        o.setdefault(r[0], []).append(r)
    return o


for p in D["players"]:
    p["_bp"] = by_part(p)


def pos_at(p, part, t):
    a = p["_bp"].get(part)
    if not a:
        return None
    if t <= a[0][1]:
        return a[0] if a[0][1] - t <= 6 else None
    if t >= a[-1][1]:
        return a[-1] if t - a[-1][1] <= 6 else None
    lo, hi = 0, len(a) - 1
    while hi - lo > 1:
        m = (lo + hi) // 2
        if a[m][1] <= t:
            lo = m
        else:
            hi = m
    A, B = a[lo], a[hi]
    gap = B[1] - A[1]
    if gap > 14:
        if t - A[1] <= 6 and t - A[1] < B[1] - t:
            return A
        if B[1] - t <= 6:
            return B
        return None
    k = (t - A[1]) / gap
    return [0, t] + [A[i] + (B[i] - A[i]) * k for i in range(2, 7)]


def trail(p, part, t, span=20, t_min=-1e9):
    pts = [r for r in p["_bp"].get(part, []) if max(t - span, t_min) <= r[1] <= t]
    cur = pos_at(p, part, t)
    if cur:
        pts = pts + [cur]
    return pts


def attack_right(half, team):
    red_left = D["dirs"].get(str(half), {}).get("red", "left") == "left"
    return red_left if team == "red" else not red_left


def wrap(draw, text, font, width):
    units = text.split(" ") if " " in text else list(text)
    sep = " " if " " in text else ""
    lines, cur = [], ""
    for u in units:
        trial = cur + (sep if cur else "") + u
        if draw.textlength(trial, font=font) > width and cur:
            lines.append(cur)
            cur = u
        else:
            cur = trial
    if cur:
        lines.append(cur)
    return lines


def cum_dist(p, part, t):
    half = HALF[part]
    rows = [r for r in p["track"] if HALF[r[0]] == half and (r[0] < part or (r[0] == part and r[1] <= t))]
    d = 0.0
    for a, b in zip(rows, rows[1:]):
        if a[0] != b[0] or b[1] - a[1] > 25:
            continue
        d += math.hypot(b[2] - a[2], b[3] - a[3])
    return d * C.get("tortuosity", 1.0)


def mmss(s):
    return "%d:%02d" % (int(s // 60), int(s % 60))


def label(p):
    return p.get("name") or "%s %s" % (TXT[p["team"]], ("#" + p["number"]) if p.get("number") else p["rank"])


MW, MH, MM = 250, 170, 8


def mini(frame, p, part, t, now, t_min):
    x0, y0 = W - MW - 10, 236
    sub = frame[y0:y0 + MH, x0:x0 + MW]
    sub[:] = (45, 95, 30)
    sx, sy = (MW - 2 * MM) / P["L"], (MH - 2 * MM) / P["W"]
    X = lambda u: int(x0 + MM + u * sx)
    Y = lambda v: int(y0 + MM + v * sy)
    cv2.rectangle(frame, (X(0), Y(0)), (X(P["L"]), Y(P["W"])), (255, 255, 255), 1)
    cv2.line(frame, (X(P["L"] / 2), Y(0)), (X(P["L"] / 2), Y(P["W"])), (255, 255, 255), 1)
    cv2.circle(frame, (X(P["L"] / 2), Y(P["W"] / 2)), int(6 * sx), (255, 255, 255), 1)
    pts = [(X(r[2]), Y(r[3])) for r in trail(p, part, t, 40, t_min)]
    if len(pts) > 1:
        cv2.polylines(frame, [np.array(pts)], False, YEL, 2, cv2.LINE_AA)
    for q, pos in now:
        c = COL[q["team"]]
        cv2.circle(frame, (X(pos[2]), Y(pos[3])), 6 if q is p else 4, c, -1, cv2.LINE_AA)
        if q is p:
            cv2.circle(frame, (X(pos[2]), Y(pos[3])), 8, YEL, 2, cv2.LINE_AA)


def lines(frame, now, half):
    for team in ("red", "white"):
        mine = [(q, pos) for q, pos in now if q["team"] == team]
        if len(mine) < 5:
            continue
        right = attack_right(half, team)
        mine.sort(key=lambda x: x[1][2] if not right else -x[1][2])
        mine.pop(0)  # 门将
        fm = [int(x) for x in "".join(c if c.isdigit() else " " for c in str(D["teams"][team]["formation"].get(str(half), "2-3-1"))).split()]
        if sum(fm) != 6:
            fm = [2, 3, 1]
        i = 0
        for n in fm:
            g = sorted(mine[i:i + n], key=lambda x: x[1][3])
            i += n
            if len(g) > 1:
                cv2.polylines(frame, [np.array([px(pos[4], pos[5]) for _, pos in g])], False, COL[team], 2, cv2.LINE_AA)


def render(p):
    c = p.get("clip")
    if not c:
        return
    part, t0, t1 = c["part"], c["start"], c["end"]
    out = os.path.join(DOCS, "match", "clips", p["id"] + SUF + ".mp4")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    global WX0
    dec = subprocess.Popen(["ffmpeg", "-hide_banner", "-loglevel", "error", "-hwaccel", "videotoolbox", "-ss", str(t0), "-t", str(t1 - t0), "-i", SRC4K[part],
                            "-an", "-vf", f"fps={FPS},crop={BAND_W}:{BAND_H}:{BAND_X}:{BAND_Y}", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE)
    fsz = BAND_W * BAND_H * 3
    follow = None
    enc = subprocess.Popen(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                            "-c:v", "h264_videotoolbox", "-b:v", "1200k", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
    t_min = t0 - 0.1
    A = p.get("analysis", {})
    cap_text = A.get("clip_comment") or A.get("movement") or ""
    half = HALF[part]
    n = int((t1 - t0) * FPS)
    off = ((part - 1) % 2) * 1214.7
    for i in range(n):
        buf = dec.stdout.read(fsz)
        if len(buf) < fsz:
            break
        band = np.frombuffer(buf, np.uint8).reshape(BAND_H, BAND_W, 3)
        t = t0 + i / FPS
        c0 = pos_at(p, part, t)
        tx = (c0[4] * 3840 - BAND_X) if c0 else (follow if follow is not None else BAND_W / 2)
        follow = tx if follow is None else follow * 0.92 + tx * 0.08
        WX0 = float(min(max(follow - VW / 2, 0), BAND_W - VW))
        x0 = int(WX0)
        frame = np.ascontiguousarray(band[:H, x0:x0 + VW])
        now = [(q, pos_at(q, part, t)) for q in D["players"]]
        now = [(q, pos) for q, pos in now if pos]
        ov = frame.copy()
        lines(ov, now, half)
        for q, pos in now:
            if q is p:
                continue
            x, y = px(pos[4], pos[5])
            cv2.ellipse(ov, (x, y), (9, 4), 0, 0, 360, COL[q["team"]], 1, cv2.LINE_AA)
        frame = cv2.addWeighted(ov, 0.55, frame, 0.45, 0)
        tl = trail(p, part, t, 20, t_min)
        if len(tl) > 1:
            cv2.polylines(frame, [np.array([px(r[4], r[5]) for r in tl])], False, YEL, 3, cv2.LINE_AA)
        cur = pos_at(p, part, t)
        if cur:
            (x, y), bh = px(cur[4], cur[5]), max(22, cur[6] * 2160 * S)
            cv2.ellipse(frame, (x, y), (int(bh * .3), int(bh * .12)), 0, 0, 360, YEL, 2, cv2.LINE_AA)
            cv2.circle(frame, (x, int(y - bh * .5)), int(bh * .6), YEL, 2, cv2.LINE_AA)
            cv2.arrowedLine(frame, (x, int(y - bh * 1.9)), (x, int(y - bh * 1.35)), YEL, 2, cv2.LINE_AA, tipLength=.4)
        mini(frame, p, part, t, now, t_min)
        img = Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB), "RGB")
        dr = ImageDraw.Draw(img, "RGBA")
        dr.rectangle((0, 0, W, 44), fill=(0, 0, 0, 150))
        dr.text((12, 9), "%s · %s" % (label(p), p.get("role", "")), font=f_big, fill=(250, 204, 21))
        dr.text((W - 12, 12), "%s %s  |  %s ≈ %d m" % (TXT["h1"] if half == 1 else TXT["h2"], mmss(off + t), TXT["cum"], cum_dist(p, part, t)), font=f_mid, fill=(255, 255, 255), anchor="ra")
        if cap_text:
            ls = wrap(dr, cap_text, f_sm, W - 28)[:3]
            h = 10 + 18 * len(ls)
            dr.rectangle((0, H - h - 6, W, H), fill=(0, 0, 0, 165))
            for k, l in enumerate(ls):
                dr.text((14, H - h + 2 + 18 * k), l, font=f_sm, fill=(255, 255, 255))
        dr.text((W - 14, 236 + MH + 1), "%s %d×%d m" % (TXT["sim"], P["L"], P["W"]), font=f_sm, fill=(255, 255, 255, 200), anchor="ra")
        enc.stdin.write(cv2.cvtColor(np.asarray(img), cv2.COLOR_RGB2BGR).tobytes())
    enc.stdin.close()
    enc.wait()
    dec.stdout.close()
    dec.terminate()
    p["clip"]["video"] = "match/clips/%s%s.mp4" % (p["id"], SUF)
    print("clip", p["id"], os.path.getsize(out) // 1024, "KB", flush=True)


for p in D["players"]:
    if ONLY and p["id"] not in ONLY:
        continue
    render(p)

# 将成品片段路径写回 data.json,供页面直接播放
src = json.load(open(DATA, encoding="utf-8"))
for q in src["players"]:
    mine = next(x for x in D["players"] if x["id"] == q["id"])
    if q.get("clip") and mine["clip"].get("video"):
        q["clip"]["video"] = mine["clip"]["video"]
json.dump(src, open(DATA, "w", encoding="utf-8"), ensure_ascii=False)
