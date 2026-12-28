#!/usr/bin/env python3
"""Recover samples displaced by a duplicated moov; never overwrite the source."""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import subprocess


def nal_types(data, pos, size):
    end, types = pos + size, []
    if end > len(data):
        return None
    while pos + 4 < end:
        length = struct.unpack_from(">I", data, pos)[0]
        if length <= 0 or pos + 4 + length > end:
            return None
        kind = data[pos + 4] & 31
        if not 0 < kind < 24:
            return None
        types.append(kind)
        pos += 4 + length
    return types if pos == end else None


def repair(source, output, work):
    if source.resolve() == output.resolve() or output.exists():
        raise ValueError("Output must be a new file")
    data = source.read_bytes()
    size = struct.unpack_from(">I", data, 32)[0]
    if data[36:40] != b"moov" or data[36 + size:40 + size] != b"moov":
        raise ValueError("Expected the observed consecutive moov collision")
    if data[32 + 16:32 + size] != data[32 + size + 16:32 + size * 2]:
        raise ValueError("Sample tables differ; automatic displacement repair is unsafe")
    packets = json.loads(subprocess.check_output([
        "ffprobe", "-v", "quiet", "-select_streams", "v:0",
        "-show_entries", "packet=pts_time,pos,size", "-of", "json", str(source),
    ]))["packets"]
    recovered = bytearray(data)
    header = 32 + size
    recovered[header:header + 8] = struct.pack(">I4s", 8, b"free")
    recovered[header + 8:header + 16] = struct.pack(">I4s", len(data) - header - 8, b"mdat")
    recovered[header + 16:header + 20] = data[header + size + 16:header + size + 20]
    shifted, invalid, gaps, gap = 0, 0, [], None
    for packet in packets:
        pos, length, time = int(packet["pos"]), int(packet["size"]), float(packet["pts_time"])
        types = nal_types(data, pos, length)
        if types is None:
            types = nal_types(data, pos + size, length)
            if types is not None:
                recovered[pos:pos + length] = data[pos + size:pos + size + length]
                shifted += 1
        if types is None:
            invalid += 1
            if gap is None:
                gap = time
        elif gap is not None and 5 in types:
            gaps.append([gap, time])
            gap = None
    if gap is not None:
        gaps.append([gap, float(packets[-1]["pts_time"]) + 0.04])
    work.mkdir(parents=True, exist_ok=True)
    output.parent.mkdir(parents=True, exist_ok=True)
    intermediate = work / (source.stem + "-index-recovered.mp4")
    log = work / (source.stem + "-reencode.log")
    intermediate.write_bytes(recovered)
    filters = ["fps=25:start_time=0"]
    for start, end in gaps:
        filters.append(f"drawbox=color=black:t=fill:enable='gte(t,{start})*lt(t,{end})'")
    with log.open("w") as errors:
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "warning", "-err_detect", "ignore_err",
            "-fflags", "+discardcorrupt", "-i", str(intermediate), "-map", "0:v:0",
            "-an", "-vf", ",".join(filters), "-c:v", "libx264", "-crf", "18",
            "-preset", "veryfast", "-movflags", "+faststart", "-n", str(output),
        ], stderr=errors, check=True)
    report = {
        "source": source.as_posix(), "output": output.as_posix(),
        "sourceSha256": hashlib.sha256(data).hexdigest(),
        "sourceUnchanged": hashlib.sha256(source.read_bytes()).digest() == hashlib.sha256(data).digest(),
        "displacementBytes": size, "recoveredPackets": shifted, "invalidPackets": invalid,
        "unavailableIntervals_s": gaps,
        "method": "Copy structurally valid AVC samples from displaced positions, retain valid original samples, rebuild free/mdat headers, then re-encode. Missing intervals through the next IDR are black, not invented match frames.",
    }
    output.with_suffix(".audit.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(report, ensure_ascii=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--work", type=Path, default=Path(".video-review"))
    args = parser.parse_args()
    repair(args.source, args.output, args.work)
