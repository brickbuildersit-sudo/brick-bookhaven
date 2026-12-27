"""Bounded public artifact contract; no external services or archive extraction."""
import hashlib
import json
import os
import pathlib
import re
import shutil
import sys

SOURCE = "6f7a14d9988277aa115ef9b6c83a4aaae8e0ff0aa5861ed1e743dbd81f4d7454"
IMAGE = "emscripten/emsdk@sha256:be96eff5810e42c632f3f8b795388a6b596e4fb21ec28b9e1fb1bc49bb3b1eef"
LIMITS = {"bsdtar-core.wasm": 2*1024*1024, "bsdtar-core.js": 2*1024*1024, "LICENSE": 128*1024}
MANIFEST = "manifest.json"


def require(condition, detail):
    if not condition:
        raise SystemExit("BLOCKED: " + detail)


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def regular(path, limit):
    require(path.is_file() and not path.is_symlink(), "not regular: " + path.name)
    require(0 < path.stat().st_size <= limit, "file size: " + path.name)
    return path.read_bytes()


def expected_metadata(slot):
    require(slot in ("a", "b"), "invalid matrix slot")
    commit = os.environ.get("GITHUB_SHA", "")
    run = os.environ.get("GITHUB_RUN_ID", "")
    attempt = os.environ.get("GITHUB_RUN_ATTEMPT", "")
    require(re.fullmatch(r"[0-9a-f]{40}", commit) is not None, "invalid commit")
    require(run.isdecimal() and attempt.isdecimal(), "invalid run identity")
    builder = pathlib.Path(__file__).with_name("build-rar-only-wasm.sh")
    return {"schema": 1, "sourceSha256": SOURCE, "image": IMAGE,
            "recipeSha256": sha256(builder.read_bytes()), "commit": commit,
            "run": run, "attempt": attempt, "slot": slot}


def descriptors(folder):
    files = {}
    for name, limit in LIMITS.items():
        data = regular(folder/name, limit)
        if name.endswith(".wasm"):
            require(data[:8] == b"\x00asm\x01\x00\x00\x00", "invalid WASM header")
        files[name] = {"bytes": len(data), "sha256": sha256(data)}
    return files


def create(slot, source, output):
    require(not output.exists(), "output is not fresh")
    metadata = expected_metadata(slot)
    metadata["files"] = descriptors(source)
    output.mkdir()
    for name in LIMITS:
        shutil.copyfile(source/name, output/name)
    require(descriptors(output) == metadata["files"], "copy integrity")
    (output/MANIFEST).write_text(json.dumps(metadata, sort_keys=True, indent=2)+"\n")
    print("Preserved exact public build", slot)


def unique_keys(pairs):
    d = {}
    for k, v in pairs:
        require(k not in d, "duplicate manifest key")
        d[k] = v
    return d


def verify(slot, folder):
    require(folder.is_dir() and not folder.is_symlink(), "invalid artifact directory")
    require({x.name for x in folder.iterdir()} == set(LIMITS) | {MANIFEST}, "unexpected asset inventory")
    got = json.loads(regular(folder/MANIFEST, 16384), object_pairs_hook=unique_keys)
    expected = expected_metadata(slot)
    expected["files"] = descriptors(folder)
    require(got == expected, "manifest provenance or payload mismatch: "+slot)
    return expected["files"]


def main():
    if len(sys.argv) == 5 and sys.argv[1] == "create":
        create(sys.argv[2], pathlib.Path(sys.argv[3]), pathlib.Path(sys.argv[4]))
    elif len(sys.argv) == 4 and sys.argv[1] == "verify-pair":
        a, b = pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3])
        require(verify("a", a) == verify("b", b), "build hashes differ")
        for name, limit in LIMITS.items():
            require(regular(a/name, limit) == regular(b/name, limit), "build bytes differ: "+name)
        print("PASS current run/attempt, exact inventory, source/image/recipe/commit, identical binary/glue/license")
    else:
        raise SystemExit("usage: create SLOT SOURCE OUTPUT | verify-pair A B")


if __name__ == "__main__":
    main()
