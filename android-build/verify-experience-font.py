#!/usr/bin/env python3
"""Fail closed for real BookHaven experience packages; not a synthetic fixture gate."""
import argparse
import hashlib
import json
import pathlib
import re
import sys
import zipfile

FONT = "prototype/CormorantGaramond.ttf"
LICENSE = "prototype/font-license.txt"
CSS = "prototype/style.css"
FONT_PIN = (666632, "7b99138ffa3baab8616d8491dc6d75961c5ae568b206c5031fbc7bb127385428")
LICENSE_PIN = (4387, "60700d351cac4650c51f3f9db318d2a420f8b45052dba2715eb5fec41f0f6956")
FONT_URL = re.compile(
    r"""@font-face\s*\{[^{}]*\bsrc\s*:\s*url\(\s*(?:'\./CormorantGaramond\.ttf'|"\./CormorantGaramond\.ttf"|\./CormorantGaramond\.ttf)\s*\)""",
)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def pinned(path, content, expected):
    actual = (len(content), hashlib.sha256(content).hexdigest())
    require(actual == expected, f"{path}: size/SHA-256 differs from approved R50.5 pin")


def verify_manifest(manifest):
    records = json.loads(manifest.read_text(encoding="utf-8"))["files"]
    require(isinstance(records, list) and all(isinstance(row, dict) for row in records),
            "invalid private asset manifest records")
    entries = [row for row in records if row.get("path") == FONT]
    require(len(entries) == 1, f"private asset manifest must declare {FONT} exactly once")
    require((entries[0]["size"], entries[0]["sha256"]) == FONT_PIN,
            "private asset manifest font pin differs from approved R50.5")


def verify_content(read):
    font = read(FONT, FONT_PIN[0])
    license_text = read(LICENSE, LICENSE_PIN[0])
    stylesheet = read(CSS, None)
    pinned(FONT, font, FONT_PIN)
    pinned(LICENSE, license_text, LICENSE_PIN)
    require(font.startswith(b"\x00\x01\x00\x00"), "Cormorant Garamond TTF signature missing")
    require(b"SIL Open Font License, Version 1.1" in license_text,
            "original OFL-1.1 notice missing")
    require(FONT_URL.search(stylesheet.decode("utf-8")) is not None,
            "style.css does not declare the exact bundled Cormorant Garamond path")


def verify_source(root):
    root = root.resolve(strict=True)
    def read(rel, size):
        path = root / rel
        require(path.is_file() and not path.is_symlink() and path.resolve().is_relative_to(root),
                f"missing or unsafe real experience input: {rel}")
        if size is not None:
            require(path.stat().st_size == size, f"{rel}: unexpected byte size")
        return path.read_bytes()
    verify_content(read)


def verify_apk(apk):
    with zipfile.ZipFile(apk) as archive:
        names = archive.namelist()
        require(len(names) == len(set(names)), "duplicate ZIP path")
        def read(rel, size):
            path = "assets/" + rel
            require(path in names and not archive.getinfo(path).is_dir(),
                    f"missing real experience APK asset: {path}")
            if size is not None:
                require(archive.getinfo(path).file_size == size, f"{path}: unexpected byte size")
            return archive.read(path)
        verify_content(read)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=pathlib.Path,
                        default=pathlib.Path(__file__).resolve().parents[1] / "private-assets-manifest.json")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--source", type=pathlib.Path, help="approved private runtime source root")
    mode.add_argument("--apk", type=pathlib.Path, help="real experience APK (unsigned or signed)")
    args = parser.parse_args()
    try:
        verify_manifest(args.manifest)
        if args.source is not None:
            verify_source(args.source)
        else:
            verify_apk(args.apk)
    except (OSError, ValueError, KeyError, TypeError, zipfile.BadZipFile, UnicodeError) as exc:
        print(f"EXPERIENCE FONT GATE FAIL: {exc}", file=sys.stderr)
        return 2
    print("EXPERIENCE FONT GATE PASS: approved font, original OFL-1.1 license, CSS route")
    return 0


if __name__ == "__main__":
    sys.exit(main())
