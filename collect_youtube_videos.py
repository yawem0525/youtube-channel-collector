#!/usr/bin/env python3
"""Collect public long-form videos from a YouTube channel's Videos tab.

Outputs a UTF-8 CSV with columns:
video_id,title,publish_date,duration_sec,views,likes,comments,url

Shorts and live streams are excluded by reading the channel's /videos tab.
Fields that cannot be retrieved are left blank instead of guessed.
"""

from __future__ import annotations

import argparse
import csv
import datetime
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from zoneinfo import ZoneInfo

from yt_dlp import YoutubeDL

FIELDS = ["video_id", "title", "publish_date", "duration_sec",
          "views", "likes", "comments", "url"]


def videos_tab_url(channel: str) -> str:
    channel = channel.strip().rstrip("/")
    if channel.startswith("@"):
        return f"https://www.youtube.com/{channel}/videos"
    if channel.endswith("/videos"):
        return channel
    return f"{channel}/videos"


def ydl_opts(lang: str) -> dict:
    return {
        "skip_download": True,
        "quiet": True,
        "no_warnings": True,
        "socket_timeout": 30,
        "retries": 2,
        "extractor_retries": 2,
        "extractor_args": {"youtube": {"lang": [lang]}},
    }


def list_videos(url: str, lang: str, limit: int | None) -> list[dict]:
    opts = {**ydl_opts(lang), "extract_flat": "in_playlist"}
    if limit:
        opts["playlist_items"] = f"1:{limit}"
    with YoutubeDL(opts) as ydl:
        info = ydl.extract_info(url, download=False)
    return [e for e in info.get("entries", []) if e and e.get("id")]


def fetch_video(entry: dict, lang: str, tz: ZoneInfo) -> dict:
    vid = entry["id"]
    row = {
        "video_id": vid,
        "title": entry.get("title") or "",
        "publish_date": "",
        "duration_sec": entry.get("duration") or "",
        "views": "",
        "likes": "",
        "comments": "",
        "url": f"https://www.youtube.com/watch?v={vid}",
    }
    try:
        with YoutubeDL(ydl_opts(lang)) as ydl:
            d = ydl.extract_info(row["url"], download=False)
    except Exception as exc:  # keep title/duration from the listing, blank the rest
        print(f"warning: {vid}: {exc}", file=sys.stderr)
        return row
    if d.get("was_live") or d.get("live_status") == "is_live":
        row["_exclude"] = True
        return row
    row["title"] = d.get("title") or row["title"]
    if d.get("timestamp"):
        row["publish_date"] = (
            datetime.datetime.fromtimestamp(d["timestamp"], tz).date().isoformat()
        )
    for src, dst in [("duration", "duration_sec"), ("view_count", "views"),
                     ("like_count", "likes"), ("comment_count", "comments")]:
        if d.get(src) is not None:
            row[dst] = int(d[src])
    return row


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("channel", help="Channel URL or @handle, e.g. @helloiamhook")
    p.add_argument("-o", "--output", default="videos.csv", help="Output CSV path")
    p.add_argument("--workers", type=int, default=4, help="Parallel workers (default 4)")
    p.add_argument("--lang", default="zh-TW", help="Metadata language (default zh-TW)")
    p.add_argument("--timezone", default="Asia/Taipei",
                   help="Timezone for publish_date (default Asia/Taipei)")
    p.add_argument("--limit", type=int, default=None,
                   help="Only collect the newest N videos (for testing)")
    args = p.parse_args()

    started = datetime.datetime.now(ZoneInfo(args.timezone))
    entries = list_videos(videos_tab_url(args.channel), args.lang, args.limit)
    print(f"Found {len(entries)} videos on the Videos tab.", file=sys.stderr)

    rows: list[dict | None] = [None] * len(entries)
    lock = threading.Lock()
    done = 0

    def work(index_entry):
        nonlocal done
        i, entry = index_entry
        rows[i] = fetch_video(entry, args.lang, ZoneInfo(args.timezone))
        with lock:
            done += 1
            if done % 25 == 0 or done == len(entries):
                print(f"\r{done}/{len(entries)}", end="", file=sys.stderr)

    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as ex:
        list(ex.map(work, enumerate(entries)))
    print(file=sys.stderr)

    # The Videos tab is already newest-first; keep that order so rows with a
    # blank publish_date stay in their chronological position.
    final = [{k: r.get(k, "") for k in FIELDS} for r in rows if r and not r.get("_exclude")]
    with open(args.output, "w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(final)

    blanks = sum(1 for r in final for v in r.values() if v == "")
    finished = datetime.datetime.now(ZoneInfo(args.timezone))
    print(f"total={len(final)} blank_cells={blanks} "
          f"started={started:%Y-%m-%d %H:%M:%S %Z} finished={finished:%Y-%m-%d %H:%M:%S %Z} "
          f"output={args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
