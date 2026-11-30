"""Verify an equal-duration shot replacement in the first video/audio tracks."""

import argparse
import subprocess
from pathlib import Path


def read_checksums(path):
    # Decode video in presentation order. Copy audio packets to catch timing,
    # priming and payload changes even if they are hard to hear on playback.
    command = [
        "ffmpeg", "-nostdin", "-v", "error", "-xerror", "-copyts", "-i", str(path),
        "-map", "0:v:0", "-map", "0:a:0?", "-c:v", "rawvideo", "-threads:v", "2",
        "-fps_mode:v", "passthrough", "-enc_time_base:v", "1:90000",
        "-c:a", "copy", "-f", "framehash", "-hash", "sha256", "-",
    ]
    output = subprocess.run(command, stdout=subprocess.PIPE, text=True, check=True)
    headers, video, audio = [], [], []
    for line in output.stdout.splitlines():
        if line.startswith("#"):
            headers.append(line)
            continue
        fields = [value.strip() for value in line.split(",")]
        (video if fields[0] == "0" else audio).append(fields[1:])
    return headers, video, audio


def verify(original, revised, start, stop):
    if not 0 <= start < stop:
        raise ValueError("帧区间须满足 0 ≤ 起帧 < 止帧。")
    old_headers, old_video, old_audio = read_checksums(original)
    new_headers, new_video, new_audio = read_checksums(revised)
    if old_headers != new_headers:
        raise ValueError("两版音视频流的格式、尺寸或时间基有变化。")
    if len(old_video) != len(new_video) or stop > len(old_video):
        raise ValueError(f"请核对替换区间与总帧数。旧版 {len(old_video)} 帧，新版 {len(new_video)} 帧。")
    if old_audio != new_audio:
        raise ValueError("首路音频的编码包、时间戳或附加信息有变化。")

    changed = 0
    for index, (before, after) in enumerate(zip(old_video, new_video)):
        # framehash columns following stream number: DTS, PTS, duration, size, hash.
        if before[:3] != after[:3]:
            raise ValueError(f"第 {index} 帧的时间戳或时长有变化。")
        if before[3:] != after[3:]:
            if not start <= index < stop:
                raise ValueError(f"第 {index} 帧位于替换区间外，解码画面有变化。")
            changed += 1
    if not changed:
        raise ValueError("替换区间里没有检测到变化，请核对新旧文件。")
    outside = len(old_video) - (stop - start)
    audio_result = f"首路音频 {len(old_audio)} 个编码包一致" if old_audio else "两版均无音轨"
    print(f"通过。共 {len(old_video)} 帧，区间内 {changed} 帧有变化，区间外 {outside} 帧一致。{audio_result}。")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("original", type=Path)
    parser.add_argument("revised", type=Path)
    parser.add_argument("start", type=int, help="first replacement frame, zero-based")
    parser.add_argument("stop", type=int, help="first frame after the replacement")
    args = parser.parse_args()
    try:
        verify(args.original, args.revised, args.start, args.stop)
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"校验失败。{error}\n")


if __name__ == "__main__":
    main()
