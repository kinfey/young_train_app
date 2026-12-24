"""Track every located player through each 8 s clip (OpenCV CSRT), seeded from the model's key-frame bbox.
Usage: python3 tools/track.py   ->  docs/sample-dji-tracks.json  { clipFile: { playerId: [[x,y,w,h] per 0.1 s] } }"""
import json, cv2, sys
from multiprocessing import Pool

DOCS = "docs/"
FPS_OUT = 10
STEP = 2  # track every 2nd video frame

def read(path):
    cap = cv2.VideoCapture(path); fps = cap.get(cv2.CAP_PROP_FPS) or 50; fr = []
    while True:
        ok, im = cap.read()
        if not ok: break
        fr.append(im)
    return fr, fps

def run(tr, frames, idxs, box):
    H, W = frames[0].shape[:2]
    x, y, w, h = box[0] * W, box[1] * H, box[2] * W, box[3] * H
    px, py = max(4, w * 0.25), max(4, h * 0.1)  # slightly larger init box gives CSRT more texture
    r = (x - px, y - py, w + 2 * px, h + 2 * py)
    tracker = cv2.TrackerCSRT_create(); tracker.init(frames[idxs[0]], tuple(int(v) for v in r))
    out = {idxs[0]: list(box)}; last = list(box)
    for i in idxs[1:]:
        ok, b = tracker.update(frames[i])
        if ok:
            bx, by, bw, bh = b
            nb = [(bx + px) / W, (by + py) / H, w / W, h / H]
            # reject jumps (tracker drift onto another player)
            if abs(nb[0] - last[0]) < 0.05 and abs(nb[1] - last[1]) < 0.05: last = nb
        out[i] = list(last)
    return out

def do_clip(args):
    clip, keyt, boxes = args
    frames, fps = read(DOCS + clip)
    if not frames: return clip, {}
    k = min(len(frames) - 1, int(round(keyt * fps))); res = {}
    n = len(frames)
    for pid, box in boxes.items():
        fwd = list(range(k, n, STEP)); bwd = list(range(k, -1, -STEP))
        a = run(None, frames, fwd, box); b = run(None, frames, bwd, box) if len(bwd) > 1 else {}
        allp = {**b, **a}
        series = []
        for s in range(int(8 * FPS_OUT) + 1):
            i = min(n - 1, int(round(s / FPS_OUT * fps)))
            j = min(allp, key=lambda q: abs(q - i)); series.append([round(v, 4) for v in allp[j]])
        res[pid] = series
    return clip, res

if __name__ == "__main__":
    ann = json.load(open(DOCS + "sample-dji-annot.json"))
    jobs = [(f["clip"], f["t"] - f["clipStart"], {b["id"]: b["bbox"] for b in f["boxes"] if b.get("bbox") and (b.get("confidence") or 0) >= 0.5}) for f in ann["frames"]]
    with Pool() as p:
        out = dict(p.imap_unordered(do_clip, jobs))
    json.dump(out, open(DOCS + "sample-dji-tracks.json", "w"), separators=(",", ":"))
    print("clips", len(out), "tracks", sum(len(v) for v in out.values()))
