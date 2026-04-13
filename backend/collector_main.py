from __future__ import annotations

import argparse
import json

from app.data.collector import run_collection_once


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run one data-collection cycle into SQLite storage.")
    parser.add_argument("--mode", choices=["india", "crypto"], default="india")
    parser.add_argument("--timeframe", default="1m")
    parser.add_argument("--period", default="1d")
    parser.add_argument("--limit-symbols", type=int, default=50)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    summary = run_collection_once(
        mode=args.mode,
        timeframe=args.timeframe,
        period=args.period,
        limit_symbols=args.limit_symbols,
    )
    print(json.dumps(summary.__dict__, indent=2))


if __name__ == "__main__":
    main()
