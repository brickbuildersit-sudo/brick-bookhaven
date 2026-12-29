#!/usr/bin/env python3
"""Negative controls for the offline pinned classpath validator (synthetic files only)."""
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

SPEC = importlib.util.spec_from_file_location('android_verify_classpath', Path(__file__).with_name('android-verify-classpath.py'))
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)

def digest(data):
    return hashlib.sha256(data).hexdigest()

class ClosureTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.cache = self.root / 'cache'
        (self.cache / 'android-35').mkdir(parents=True)
        (self.cache / 'maven').mkdir()
        self.sdk = b'synthetic-sdk'
        self.ecj = b'synthetic-ecj'
        (self.cache / 'android-35/android.jar').write_bytes(self.sdk)
        (self.cache / 'ecj-3.40.0.jar').write_bytes(self.ecj)
        self.rows = []
        for i in range(28):
            runtime = i < 12
            ext = 'aar' if i == 0 else ('jar' if i < 14 else 'pom')
            name = f'item-{i}.{ext}'
            target = self.cache / 'maven' / name
            if ext == 'aar':
                with zipfile.ZipFile(target, 'w') as archive:
                    archive.writestr('classes.jar', b'synthetic-class-archive')
            else:
                target.write_bytes(f'fixture-{i}'.encode())
            raw = target.read_bytes()
            self.rows.append(dict(file=name, runtime=runtime, bytes=len(raw), sha256=digest(raw)))
        self.lock=self.root/'lock.json'
        self.output=self.root/'verified'

    def tearDown(self): self.tmp.cleanup()

    def run_closure(self, old_lock=False):
        raw=json.dumps(dict(schema=1,artifacts=self.rows)).encode()
        self.lock.write_bytes(raw)
        return MODULE.closure(self.cache,self.output,self.lock,'0'*64 if old_lock else digest(raw),digest(self.sdk),digest(self.ecj))

    def assert_rejected(self):
        with self.assertRaises(ValueError): self.run_closure()
        self.assertFalse(self.output.exists())

    def test_complete_closure(self):
        r=self.run_closure()
        self.assertEqual(r['verified'],28)
        self.assertEqual(len(r['classpath'].split(MODULE.os.pathsep)),15)
        self.assertEqual((self.output/'item-0-classes.jar').read_bytes(),b'synthetic-class-archive')
        with self.assertRaises(FileExistsError): self.run_closure()

    def test_missing_sdk(self):
        (self.cache/'android-35/android.jar').unlink();self.assert_rejected()

    def test_wrong_ecj(self):
        (self.cache/'ecj-3.40.0.jar').write_bytes(b'not the compiler');self.assert_rejected()

    def test_lock_drift(self):
        with self.assertRaises(ValueError): self.run_closure(old_lock=True)
        self.assertFalse(self.output.exists())

    def test_metadata_hash_drift(self):
        p=self.cache/'maven'/'item-27.pom';p.write_bytes(b'0'*p.stat().st_size);self.assert_rejected()

    def test_duplicate_maven_member(self):
        self.rows[-1]=dict(self.rows[0]);self.assert_rejected()

    def test_path_traversal(self):
        self.rows[-1]['file']='../item.pom';self.assert_rejected()

    def test_missing_runtime_member(self):
        (self.cache/'maven'/'item-2.jar').unlink();self.assert_rejected()

if __name__ == '__main__': unittest.main()
