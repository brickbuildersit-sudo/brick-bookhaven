#!/usr/bin/env python3
"""Validate the complete pinned compile closure; local cache only, no fetching."""
import hashlib
import json
import os
from pathlib import Path
import sys
import zipfile

ROOT = Path(__file__).resolve().parent.parent
LOCK = ROOT / 'android-build/lab/g17-webkit/dependencies.lock.json'
LOCK_SHA = 'ef89638e0563bbb8ada56144944a4bd14132ac282b9d929294878505b0862151'
SDK_SHA = '4566663c3876e022b4fa4ced8c8697c4ab1688267f090114fd92d027b32e619b'
ECJ_SHA = '05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b'

def verify(path, digest, size=None):
    if not path.is_file() or (size is not None and path.stat().st_size != size):
        raise ValueError(f'missing or wrong-size pinned input: {path.name}')
    sha = hashlib.sha256()
    with path.open('rb') as stream:
        for data in iter(lambda: stream.read(1048576), b''):
            sha.update(data)
    if sha.hexdigest() != digest:
        raise ValueError(f'wrong SHA256 for pinned input: {path.name}')
    return path

def closure(cache, output, lock=LOCK, lock_sha=LOCK_SHA, sdk_sha=SDK_SHA, ecj_sha=ECJ_SHA):
    sdk = verify(cache / 'android-35/android.jar', sdk_sha)
    ecj = verify(cache / 'ecj-3.40.0.jar', ecj_sha)
    manifest = json.loads(verify(lock, lock_sha).read_text())
    artifacts = manifest['artifacts']
    if manifest['schema'] != 1 or len(artifacts) != 28 or len({x['file'] for x in artifacts}) != 28:
        raise ValueError('invalid pinned Maven closure')
    verified = []
    for item in artifacts:
        name = item['file']
        if Path(name).name != name or Path(name).suffix not in ('.jar', '.aar', '.pom'):
            raise ValueError('invalid pinned member name')
        path = verify(cache / 'maven' / name, item['sha256'], item['bytes'])
        if item['runtime'] or path.suffix == '.jar':
            if path.suffix not in ('.jar', '.aar'):
                raise ValueError('non-code runtime member')
            verified.append(path)
    if len(verified) != 14:
        raise ValueError('unexpected compile closure size')
    output.mkdir(parents=True, exist_ok=False)
    classpath = [sdk]
    for path in verified:
        if path.suffix == '.aar':
            with zipfile.ZipFile(path) as aar:
                if aar.namelist().count('classes.jar') != 1:
                    raise ValueError('missing or duplicate AAR classes.jar')
                entry = aar.getinfo('classes.jar')
                if not 0 < entry.file_size <= 32 * 1024 * 1024:
                    raise ValueError('AAR class member exceeds bound')
                out = output / (path.stem + '-classes.jar')
                with out.open('xb') as target:
                    target.write(aar.read(entry))
                path = out
        classpath.append(path)
    return {'ecj': str(ecj), 'sdk': str(sdk), 'classpath': os.pathsep.join(map(str, classpath)), 'verified': len(artifacts)}

if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit('Usage: android-verify-classpath.py TOOLCHAIN_DIR FRESH_OUTPUT_DIR')
    try:
        print(json.dumps(closure(Path(sys.argv[1]).resolve(strict=True), Path(sys.argv[2]).resolve())))
    except (ValueError, OSError, KeyError, zipfile.BadZipFile) as error:
        raise SystemExit(str(error)) from None
