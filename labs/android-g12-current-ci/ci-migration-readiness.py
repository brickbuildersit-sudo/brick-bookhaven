#!/usr/bin/env python3
"""Fail-closed bounded pre-contract qualification of the disposable emulator."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import time


class Unavailable(Exception):
    pass


class Rejected(Exception):
    pass


def qualify(adb, serial, report, deadline, *, run=subprocess.run, now=time.time, sleep=time.sleep):
    if not re.fullmatch(r'emulator-[0-9]+', serial):
        raise Rejected('SERIAL')
    end = min(deadline, now() + 60)
    phase = 'START'
    attempt = 0
    reached = 'START'
    last_rc = None
    report = Path(report)

    def receipt(status, rc=None):
        payload = dict(status=status, phase=phase, attempt=attempt, last_command_completed=reached, return_code=last_rc if rc is None else rc)
        tmp = report.with_suffix('.json.tmp')
        tmp.write_text(json.dumps(payload, sort_keys=True) + '\n', encoding='utf-8')
        os.replace(tmp, report)
        print('Emulator preflight:', json.dumps(payload, sort_keys=True), flush=True)

    def remaining():
        left = end - now()
        if left <= 0:
            raise Rejected('DEADLINE')
        return min(left, 8)

    def command(label, *args, mutation=False, unscoped=False, empty_unavailable=False):
        nonlocal phase, reached, last_rc
        phase = label
        last_rc = None
        receipt('OBSERVING' if not mutation else 'MUTATION_START')
        timeout = remaining()
        try:
            result = run([adb, '-P', '5037', *([] if unscoped else ['-s', serial]), *args],
                         capture_output=True, text=True, timeout=timeout)
        except subprocess.TimeoutExpired:
            receipt('COMMAND_TIMEOUT')
            if mutation:
                raise Rejected('MUTATION_TIMEOUT')
            raise Unavailable('COMMAND_TIMEOUT')
        rc = result.returncode
        last_rc = rc
        receipt('COMMAND_EXIT', rc)
        value = result.stdout.removesuffix('\n') if label == 'AVD_NAME' else result.stdout.rstrip('\r\n')
        if rc:
            # A failed state-changing command is never retried.
            err = result.stderr.lower()
            transport = ('device offline' in err or 'no devices/emulators found' in err
                         or ('device ' in err and 'not found' in err)
                         or (rc == 255 and not value and not err.strip()))
            if not mutation and (transport or (empty_unavailable and rc == 1 and not value and not err.strip())):
                raise Unavailable('TRANSPORT_OR_SERVICE')
            raise Rejected('COMMAND_FAILED')
        reached = label
        return value

    def exact(label, expected, *args):
        value = command(label, *args)
        if not value:
            raise Unavailable('EMPTY_OBSERVATION')
        if value != expected:
            raise Rejected('CONTRADICTORY_VALUE')

    def observe():
        devices = command('DEVICES', 'devices', unscoped=True)
        lines = devices.splitlines()
        if lines in (['List of devices attached'], ['List of devices attached', serial + '\toffline']):
            raise Unavailable('DEVICE_NOT_READY')
        if lines != ['List of devices attached', serial + '\tdevice']:
            raise Rejected('DEVICE_SCOPE')
        exact('GET_STATE', 'device', 'get-state')
        exact('AVD_NAME', 'BookHavenLabCI35\nOK', 'emu', 'avd', 'name')
        for label, prop, expected in (
            ('QEMU', 'ro.kernel.qemu', '1'),
            ('API', 'ro.build.version.sdk', '35'),
            ('BUILD_TYPE', 'ro.build.type', 'user'),
            ('DEBUGGABLE', 'ro.debuggable', '0'),
            ('BOOT_COMPLETED', 'sys.boot_completed', '1'),
        ):
            exact(label, expected, 'shell', 'getprop', prop)
        counts = command('ACCOUNTS', 'shell', "dumpsys account | grep -E '^ *Accounts: [0-9]+$'",
                         empty_unavailable=True).splitlines()
        if not counts:
            raise Unavailable('ACCOUNT_SERVICE_NOT_READY')
        if any(not re.fullmatch(r' *Accounts: 0', row) for row in counts):
            raise Rejected('ACCOUNT_SCOPE')

    try:
        consecutive = 0
        while consecutive < 2:
            remaining()
            attempt += 1
            try:
                observe()
                consecutive += 1
            except Unavailable:
                consecutive = 0
                receipt('READINESS_UNAVAILABLE')
            if consecutive < 2:
                sleep(min(2, remaining()))
        for label, args in (
            ('AIRPLANE_ENABLE', ('shell', 'cmd', 'connectivity', 'airplane-mode', 'enable')),
            ('WIFI_DISABLE', ('shell', 'svc', 'wifi', 'disable')),
            ('DATA_DISABLE', ('shell', 'svc', 'data', 'disable')),
            ('MOBILE_DATA_ZERO', ('shell', 'settings', 'put', 'global', 'mobile_data', '0')),
        ):
            command(label, *args, mutation=True)
        # No retry of any mutation. A new full scope and exact radio settings
        # must be witnessed before contracts or APK/UI actions.
        observe()
        for label, setting, expected in (('AIRPLANE_VERIFY', 'airplane_mode_on', '1'),
                                         ('WIFI_VERIFY', 'wifi_on', '0'),
                                         ('DATA_VERIFY', 'mobile_data', '0')):
            exact(label, expected, 'shell', 'settings', 'get', 'global', setting)
        phase = 'COMPLETE'
        receipt('PASS')
    except (Unavailable, Rejected) as exc:
        receipt('FAIL_' + str(exc))
        raise


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--adb', required=True)
    parser.add_argument('--serial', required=True)
    parser.add_argument('--report', required=True)
    parser.add_argument('--deadline', required=True, type=int)
    args = parser.parse_args()
    try:
        qualify(args.adb, args.serial, args.report, args.deadline)
    except (Unavailable, Rejected):
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
