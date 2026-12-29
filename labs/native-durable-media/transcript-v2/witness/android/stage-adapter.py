#!/usr/bin/env python3
"""Create an isolated opt-in candidate from the exact v2 adapter; never edit it."""
import hashlib
import pathlib
import subprocess
import sys

BASE = "3e040daa88cd2fc0b630bcd44f788c8bad0f3be01164da57641d4a8d51aac213"
PATCH = "d41c166a19d519ac8b21771bf6232868b91205d18772d73db1057d52af5361d1"
EXPECTED = "566a155bb03123b1e15b10ca2f6be5bf99628d34ddfa8d80923767006ecad5cd"

def digest(data):
    return hashlib.sha256(data).hexdigest()

def main():
    if len(sys.argv) != 3:
        raise SystemExit("Usage: stage-adapter.py exact-v2-source new-output-dir")
    src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
    original = src.read_bytes()
    overlay = pathlib.Path(__file__).with_name("adapter-overlay.diff").read_bytes()
    if digest(original) != BASE or digest(overlay) != PATCH:
        raise SystemExit("Unexpected exact baseline or overlay")
    out.mkdir(parents=True, exist_ok=False)
    staged = out / "TranscriptSqlite.java"
    staged.write_bytes(original)
    subprocess.run(["patch", "-p1", "--batch", "--forward", "--fuzz=0"], cwd=out, input=overlay, check=True)
    if digest(staged.read_bytes()) != EXPECTED or digest(src.read_bytes()) != BASE:
        raise SystemExit("Unexpected candidate digest or source mutation")
    print("Verified isolated staged witness adapter", EXPECTED)

if __name__ == "__main__":
    main()
