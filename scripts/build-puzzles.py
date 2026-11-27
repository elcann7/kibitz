"""Build the bundled puzzle set from the Lichess puzzle database (CC0).

Streams https://database.lichess.org/lichess_db_puzzle.csv.zst (~310 MB), keeps
well-tested puzzles rated 400-1900, samples them evenly per 100-point rating
bucket and writes public/puzzles/{bucket}.json plus public/puzzles/index.json.

Lichess puzzle format: `FEN` is the position BEFORE the opponent's move;
`Moves[0]` is that opponent move (play it automatically), then the solver plays
Moves[1], the opponent Moves[2], and so on.

Usage:  python scripts/build-puzzles.py            (downloads, or reuses .puzzle-cache)
Needs:  pip install zstandard
"""
from __future__ import annotations

import csv
import io
import json
import random
import sys
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

import zstandard

URL = "https://database.lichess.org/lichess_db_puzzle.csv.zst"
ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".puzzle-cache" / "lichess_db_puzzle.csv.zst"
OUT = ROOT / "public" / "puzzles"

MIN_RATING, MAX_RATING, BUCKET = 400, 1900, 100
PER_BUCKET = 2700  # 15 buckets -> ~40k puzzles
MIN_POPULARITY, MIN_PLAYS, MAX_RD = 80, 500, 90
SEED = 1500


def download() -> None:
    if CACHE.exists() and CACHE.stat().st_size > 100_000_000:
        print(f"using cached {CACHE}")
        return
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    tmp = CACHE.with_suffix(".part")
    req = urllib.request.Request(URL, headers={"User-Agent": "outpost-puzzle-builder/1.0"})
    with urllib.request.urlopen(req) as r, open(tmp, "wb") as f:
        total = int(r.headers.get("Content-Length", 0))
        done = 0
        while chunk := r.read(1 << 20):
            f.write(chunk)
            done += len(chunk)
            if total:
                print(f"\rdownload {done * 100 // total:3d}%", end="", flush=True)
    print()
    tmp.replace(CACHE)


def main() -> int:
    download()
    rng = random.Random(SEED)
    # Reservoir sampling per bucket keeps memory small and the sample unbiased.
    reservoirs: dict[int, list[dict]] = defaultdict(list)
    seen: Counter[int] = Counter()

    with open(CACHE, "rb") as fh:
        reader = zstandard.ZstdDecompressor().stream_reader(fh)
        text = io.TextIOWrapper(reader, encoding="utf-8", newline="")
        rows = csv.DictReader(text)
        for i, row in enumerate(rows):
            if i % 500_000 == 0:
                print(f"rows {i:,}", flush=True)
            try:
                rating = int(row["Rating"])
                if not (MIN_RATING <= rating < MAX_RATING):
                    continue
                if int(row["Popularity"]) < MIN_POPULARITY or int(row["NbPlays"]) < MIN_PLAYS:
                    continue
                if int(row["RatingDeviation"]) > MAX_RD:
                    continue
            except (KeyError, ValueError):
                continue
            b = rating // BUCKET * BUCKET
            item = {
                "id": row["PuzzleId"],
                "fen": row["FEN"],
                "moves": row["Moves"],
                "rating": rating,
                "themes": row["Themes"].split(),
            }
            seen[b] += 1
            res = reservoirs[b]
            if len(res) < PER_BUCKET:
                res.append(item)
            else:
                j = rng.randrange(seen[b])
                if j < PER_BUCKET:
                    res[j] = item

    OUT.mkdir(parents=True, exist_ok=True)
    index = {"source": "Lichess puzzle database (CC0), https://database.lichess.org/#puzzles",
             "format": "fen = before opponent move; moves[0] = opponent move, then solver",
             "buckets": [], "themes": {}}
    themes: Counter[str] = Counter()
    for b in sorted(reservoirs):
        items = sorted(reservoirs[b], key=lambda x: x["rating"])
        for it in items:
            themes.update(it["themes"])
        (OUT / f"{b}.json").write_text(json.dumps(items, separators=(",", ":")), encoding="utf-8")
        index["buckets"].append({"from": b, "to": b + BUCKET - 1, "count": len(items), "file": f"{b}.json"})
        print(f"bucket {b}: {len(items)} (of {seen[b]:,} eligible)")
    index["themes"] = dict(themes.most_common())
    (OUT / "index.json").write_text(json.dumps(index, indent=1), encoding="utf-8")
    print("total", sum(len(v) for v in reservoirs.values()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
