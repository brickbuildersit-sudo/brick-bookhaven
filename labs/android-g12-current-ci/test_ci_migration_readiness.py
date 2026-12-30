#!/usr/bin/env python3
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('readiness', Path(__file__).with_name('ci-migration-readiness.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class PreflightTests(unittest.TestCase):
    def exercise(self, overrides=None, deadline=120):
        self.actions = []
        self.calls = {}
        self.time = 0
        self.overrides = overrides or {}
        props = {'ro.kernel.qemu':'1', 'ro.build.version.sdk':'35',
                 'ro.build.type':'user', 'ro.debuggable':'0', 'sys.boot_completed':'1'}
        radios = {'airplane_mode_on':'1', 'wifi_on':'0', 'mobile_data':'0'}
        def run(args, **kwargs):
            self.assertLessEqual(kwargs['timeout'], 8)
            tail = tuple(args[3:] if args[3] == 'devices' else args[5:])
            count = self.calls[tail] = self.calls.get(tail, 0) + 1
            if tail == ('devices',):
                out = 'List of devices attached\nemulator-5554\tdevice\n\n'
            elif tail == ('get-state',):
                out = 'device\n'
            elif tail == ('emu','avd','name'):
                out = 'BookHavenLabCI35\nOK\n'
            elif tail[:2] == ('shell','getprop'):
                out = props[tail[2]] + '\n'
            elif tail[0] == 'shell' and 'dumpsys account' in tail[1]:
                out = '  Accounts: 0\n'
            elif tail[:4] == ('shell','settings','get','global'):
                out = radios[tail[4]] + '\n'
            else:
                self.actions.append(tail)
                out = ''
            rc, out, err = self.overrides.get((tail, count), self.overrides.get(tail, (0,out,'')))
            return subprocess.CompletedProcess(args,rc,out,err)
        def sleep(seconds):
            self.time += seconds
        with tempfile.TemporaryDirectory() as temp:
            p = Path(temp)/'receipt.json'
            with contextlib.redirect_stdout(io.StringIO()):
                try:
                    m.qualify('adb','emulator-5554',p,deadline,run=run,now=lambda:self.time,sleep=sleep)
                except (m.Rejected,m.Unavailable):
                    pass
            self.assertFalse(p.with_suffix('.json.tmp').exists())
            return json.loads(p.read_text())

    def test_unavailable_then_ready(self):
        r = self.exercise({(('emu','avd','name'),1):(255,'','')})
        self.assertEqual(r['status'],'PASS')
        self.assertEqual(len(self.actions),4)
        self.assertEqual(self.calls[('emu','avd','name')],4)

    def test_empty_service_then_ready(self):
        account=('shell',"dumpsys account | grep -E '^ *Accounts: [0-9]+$'")
        r=self.exercise({(account,1):(1,'','')})
        self.assertEqual(r['status'],'PASS')
        self.assertEqual(len(self.actions),4)

    def test_foreign_device_rejected(self):
        r=self.exercise({('devices',):(0,'List of devices attached\nemulator-5554\tdevice\nother\tdevice\n','')})
        self.assertEqual(r['phase'],'DEVICES')
        self.assertEqual(r['status'],'FAIL_DEVICE_SCOPE')
        self.assertFalse(self.actions)

    def test_exact_avd_name_and_ok(self):
        for out in ('BookHavenLabCI35\nOTHER\nOK\n','Wrong\nOK\n','BookHavenLabCI35\nOK\n\n'):
            r=self.exercise({('emu','avd','name'):(0,out,'')})
            self.assertEqual(r['status'],'FAIL_CONTRADICTORY_VALUE')
            self.assertFalse(self.actions)

    def test_wrong_identity(self):
        for prop,val in [('ro.kernel.qemu','0'),('ro.build.version.sdk','34'),
                         ('ro.build.type','userdebug'),('ro.debuggable','1')]:
            r=self.exercise({('shell','getprop',prop):(0,val+'\n','')})
            self.assertEqual(r['status'],'FAIL_CONTRADICTORY_VALUE')
            self.assertFalse(self.actions)

    def test_account_nonzero(self):
        account=('shell',"dumpsys account | grep -E '^ *Accounts: [0-9]+$'")
        r=self.exercise({account:(0,'Accounts: 0\nAccounts: 1\n','')})
        self.assertEqual(r['status'],'FAIL_ACCOUNT_SCOPE')
        self.assertFalse(self.actions)

    def test_deadline(self):
        r=self.exercise({('emu','avd','name'):(255,'','')},deadline=5)
        self.assertEqual(r['status'],'FAIL_DEADLINE')
        self.assertEqual(r['phase'],'AVD_NAME')
        self.assertFalse(self.actions)

    def test_expired_before_action(self):
        r=self.exercise(deadline=0)
        self.assertEqual(r['status'],'FAIL_DEADLINE')
        self.assertFalse(self.calls)
        self.assertFalse(self.actions)

    def test_mutation_never_retried(self):
        wifi=('shell','svc','wifi','disable')
        r=self.exercise({wifi:(255,'','device offline')})
        self.assertEqual(r['status'],'FAIL_COMMAND_FAILED')
        self.assertEqual(r['phase'],'WIFI_DISABLE')
        self.assertEqual(r['return_code'],255)
        self.assertEqual(len(self.actions),2)
        self.assertEqual(self.calls[wifi],1)

    def test_radio_contradiction(self):
        r=self.exercise({('shell','settings','get','global','wifi_on'):(0,'1\n','')})
        self.assertEqual(r['status'],'FAIL_CONTRADICTORY_VALUE')
        self.assertEqual(r['phase'],'WIFI_VERIFY')
        self.assertEqual(len(self.actions),4)

    def test_unexpected_error_not_retried(self):
        r=self.exercise({('emu','avd','name'):(1,'','authentication failed')})
        self.assertEqual(r['status'],'FAIL_COMMAND_FAILED')
        self.assertEqual(r['return_code'],1)
        self.assertFalse(self.actions)
        self.assertEqual(self.calls[('emu','avd','name')],1)

if __name__ == '__main__':
    unittest.main()
