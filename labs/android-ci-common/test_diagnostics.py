import hashlib
import json
from pathlib import Path
import struct
import subprocess
import tempfile
import unittest
import zlib

import diagnostics as d

REV = "a" * 40
TREE = "b" * 40
APK_BYTES = b"owned synthetic apk test fixture"
PACKAGE = "org.brick.bookhaven.nativegamelab57"
AVD = "BookHavenLabCI35"
SERIAL = "emulator-5554"
SOURCE = {"repo": d.REPO, "ref": d.REF, "revision": REV, "tree": TREE}
ENV = {"GITHUB_ACTIONS": "true", "RUNNER_OS": "Linux", "GITHUB_REPOSITORY": d.REPO,
       "GITHUB_REF": d.REF, "GITHUB_SHA": REV}
RECEIPT = d.Receipt(PACKAGE, REV, "c" * 64, d.digest(APK_BYTES), "d" * 64, ())


class Fake:
    def __init__(self):
        self.installed = False
        self.package_hash = RECEIPT.sha256
        self.provider = "124.0.6367.219"
        self.account = 0
        self.devices = f"List of devices attached\n{SERIAL}\tdevice\n"
        self.network = "none"
        self.wifi = "0"
        self.font = "1.0"
        self.forward = ""
        self.reverse = ""
        self.target = PACKAGE
        self.focus = PACKAGE
        self.avd_output = AVD + "\nOK"
        self.signer_suffix = ""
        self.calls = []
        self.apk_perms = "package: " + PACKAGE
        self.signer = RECEIPT.signer_sha256
        self.source_dirty = ""
        def chunk(kind,data):return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data))
        self.png = b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",786,1704,8,2,0,0,0))+chunk(b"IDAT",b"fixture")+chunk(b"IEND",b"")

    def __call__(self, command, **kwargs):
        self.calls.append(command)
        if command[0] == "git":
            args = command[3:]
            value = {("rev-parse", "HEAD"): REV, ("rev-parse", "HEAD^{tree}"): TREE,
                     ("status", "--porcelain", "--untracked-files=all"): self.source_dirty}.get(tuple(args))
        elif command[0] == "aapt2":
            value = self.apk_perms
        elif command[0] == "apksigner":
            value = ("Verified using v2 scheme (APK Signature Scheme v2): true\n"
                     "Verified using v3 scheme (APK Signature Scheme v3): true\n"
                     "Number of signers: 1\nSigner #1 certificate SHA-256 digest: " + self.signer + self.signer_suffix)
        else:
            args = command[1:]
            if args[:2] == ["-s", SERIAL]:
                args = args[2:]
            value = self.adb(args)
        if value is None:
            raise AssertionError(("unknown command", command))
        return subprocess.CompletedProcess(command, 0, value if isinstance(value, bytes) else value.encode(), b"")

    def adb(self, args):
        key = tuple(args)
        fixed = {("devices",): self.devices, ("emu", "avd", "name"): self.avd_output,
                 ("forward", "--list"): self.forward, ("reverse", "--list"): self.reverse,
                 ("shell", "dumpsys", "account"): f"User 0:\n  Accounts: {self.account}\n",
                 ("shell", "dumpsys", "webviewupdate"):
                    f"Current WebView package (name, version): (com.google.android.webview, {self.provider})",
                 ("shell", "settings", "list", "global"):
                    "mobile_data=0\nmobile_data_always_on=0\ndevice_provisioning_mobile_data=0",
                 ("shell", "cmd", "connectivity", "airplane-mode"): "enabled",
                 ("shell", "getprop", "gsm.sim.state"): "ABSENT",
                 ("shell", "dumpsys", "connectivity"):
                    f"Active default network: {self.network}\n\nCurrent Networks:\n\nStatus for known UIDs:\n",
                 ("shell", "ip", "-4", "route", "show", "table", "all"):
                    "unreachable default dev lo table 100\nlocal 127.0.0.1 dev lo",
                 ("shell", "ip", "-6", "route", "show", "table", "all"):
                    "default dev dummy0 table 1002 proto static metric 1024 pref medium",
                 ("shell", "pm", "list", "packages", PACKAGE): "package:" + PACKAGE if self.installed else "",
                 ("shell", "pm", "path", PACKAGE): "package:/data/app/~~abc/" + PACKAGE + "-abc/base.apk",
                 ("shell", "dumpsys", "activity", "activities"):
                    "topResumedActivity=ActivityRecord{fixture u0 " + self.target + "/.MainActivity t1}",
                 ("shell", "dumpsys", "window"): "mCurrentFocus=Window{fixture u0 "+self.focus+"/.MainActivity}",
                 ("exec-out", "screencap", "-p"): self.png}
        if key in fixed:
            return fixed[key]
        if key[:2] == ("shell", "getprop"):
            return d.PROPS.get(key[2])
        if key[:4] == ("shell", "settings", "get", "global"):
            return {"device_provisioned": "1", "mobile_data": "0", "airplane_mode_on": "1",
                    "wifi_on": self.wifi}.get(key[4])
        if key[:4] == ("shell", "settings", "get", "system"):
            return {"accelerometer_rotation": "0", "user_rotation": "0", "font_scale": self.font}.get(key[4])
        if key[:2] == ("shell", "sha256sum"):
            return self.package_hash + "  " + key[2]

    def guard(self, **overrides):
        args = dict(adb="adb", serial=SERIAL, avd=AVD, expected_packages=[PACKAGE],
                    source=SOURCE, expected_permissions={PACKAGE:()}, run=self, sleep=lambda _:None, env=ENV)
        args.update(overrides)
        return d.DisposableAndroidPreflight(**args)


class Reports(unittest.TestCase):
    def setUp(self):
        phases=("SOURCE", "BUILD", "RUNTIME", "CLEANUP", "OPTIONAL")
        self.report = d.OutcomeReport(SOURCE, phases, optional=("OPTIONAL",),
                                      allowed_codes={p:("ACTUAL_ASSERTION","MISSING_READY","FAKE_GREEN") for p in phases})
        self.sha = "e" * 64

    def finish(self, phase, state="PASS", sha=None):
        self.report.begin(phase)
        self.report.finish(phase, state, "ACTUAL_ASSERTION", self.sha if sha is None else sha)

    def test_empty_is_not_run_nonzero(self):
        self.assertEqual(self.report.render()["status"], "NOT_RUN")
        self.assertEqual(self.report.exit_code(), 1)

    def test_partial_is_blocked_and_required_unobserved(self):
        self.finish("SOURCE")
        self.assertEqual(self.report.render()["status"], "BLOCKED")
        self.assertEqual(self.report.render()["requiredUnobserved"], ["BUILD", "RUNTIME", "CLEANUP"])

    def test_all_required_and_optional_not_attempted(self):
        for p in ("SOURCE", "BUILD", "RUNTIME", "CLEANUP"):
            self.finish(p)
        self.assertEqual(self.report.exit_code(), 0)
        self.assertEqual(self.report.render()["gate"], "NOT_RUN")

    def test_optional_begun_cannot_be_silent_green(self):
        for p in ("SOURCE", "BUILD", "RUNTIME", "CLEANUP"):
            self.finish(p)
        self.report.begin("OPTIONAL")
        self.assertEqual(self.report.render()["status"], "BLOCKED")

    def test_real_failure_sticky_no_overwrite(self):
        self.finish("RUNTIME", "FAIL")
        self.assertEqual(self.report.render()["status"], "FAIL")
        with self.assertRaises(d.DiagnosticError):
            self.report.finish("RUNTIME", "PASS", "INVALID_REWRITE", self.sha)

    def test_blocked_not_product_observed(self):
        self.report.begin("RUNTIME")
        self.report.finish("RUNTIME", "BLOCKED", "MISSING_READY")
        row = self.report.render()["phases"]["RUNTIME"]
        self.assertTrue(row["attempted"])
        self.assertFalse(row["assertionObserved"])
        self.assertEqual(self.report.exit_code(), 1)

    def test_no_pass_without_actual_evidence(self):
        self.report.begin("RUNTIME")
        with self.assertRaises(d.DiagnosticError):
            self.report.finish("RUNTIME", "PASS", "FAKE_GREEN")

    def test_unknown_and_duplicate_phase_rejected(self):
        with self.assertRaises(d.DiagnosticError):
            self.report.begin("INVENTED")
        self.report.begin("BUILD")
        with self.assertRaises(d.DiagnosticError):
            self.report.begin("BUILD")

    def test_unsafe_reason_and_hash_rejected(self):
        self.report.begin("BUILD")
        for code,sha in (("free text",self.sha),("CODE","raw-output")):
            with self.assertRaises(d.DiagnosticError):
                self.report.finish("BUILD", "FAIL", code, sha)

    def test_atomic_report_digest(self):
        with tempfile.TemporaryDirectory() as p:
            path = Path(p) / "report.json"
            self.finish("SOURCE")
            self.assertEqual(self.report.write(path), hashlib.sha256(path.read_bytes()).hexdigest())
            self.assertEqual(json.loads(path.read_text())["gate"], "NOT_RUN")
            with self.assertRaisesRegex(d.DiagnosticError,"REPORT_EXISTS"):
                self.report.write(path)


class Guard(unittest.TestCase):
    def setUp(self):
        self.fake = Fake()

    def test_verified_source_exact_ci_and_clean(self):
        self.assertEqual(d.verified_source(".", REV, ENV, self.fake), SOURCE)
        self.fake.source_dirty = " M prototype/game.mjs"
        with self.assertRaisesRegex(d.DiagnosticError, "SOURCE_DIRTY"):
            d.verified_source(".", REV, ENV, self.fake)

    def test_ref_repo_physical_and_production_package_rejected_before_adb(self):
        for kwargs in ({"serial":"physical-phone"}, {"avd":"Unknown"},
                       {"env":{**ENV,"GITHUB_REF":"refs/heads/main"}},
                       {"expected_packages":["org.brick.bookhaven"]}):
            with self.assertRaises(d.DiagnosticError):
                self.fake.guard(**kwargs)
        self.assertFalse(self.fake.calls)

    def test_permissions_required_explicit_exact_profiles(self):
        with self.assertRaisesRegex(d.DiagnosticError, "UNAPPROVED_PERMISSION_PROFILE"):
            self.fake.guard(expected_permissions={})
        with self.assertRaisesRegex(d.DiagnosticError, "UNAPPROVED_PERMISSION_PROFILE"):
            self.fake.guard(expected_permissions={PACKAGE:("android.permission.ACCESS_NETWORK_STATE",)})
        with self.assertRaisesRegex(d.DiagnosticError, "INVALID_BUILD_RECEIPT"):
            d.Receipt(PACKAGE,REV,"c"*64,RECEIPT.sha256,RECEIPT.signer_sha256,("android.permission.INTERNET",))
        g12="org.brick.bookhaven.g12flowcand"
        nonzero=("android.permission.ACCESS_NETWORK_STATE","android.permission.FOREGROUND_SERVICE",
                 "android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK")
        with self.assertRaisesRegex(d.DiagnosticError,"INVALID_BUILD_RECEIPT"):
            d.Receipt(g12,REV,"c"*64,RECEIPT.sha256,RECEIPT.signer_sha256,nonzero)
    def test_exact_preflight_and_postflight(self):
        guard=self.fake.guard()
        r=guard.preflight()
        self.assertEqual(r["provider"]["version"], self.fake.provider)
        self.assertEqual(r["offline"]["first"], r["offline"]["second"])
        self.assertEqual(guard.postflight()["packagesAbsent"], {PACKAGE:True})
        self.assertTrue(all(not any(x in cmd for x in ("install","uninstall","put","delete","force-stop")) for cmd in self.fake.calls))

    def test_read_only_setup_witness_not_offline_or_install(self):
        self.fake.wifi="1";guard=self.fake.guard();self.assertEqual(guard.setup_witness()["offline"],"NOT_RUN")
        with self.assertRaises(d.DiagnosticError):self.register(guard)
        self.fake.wifi="0";guard.preflight()
    def test_png_corruption_and_trailing_payload_rejected(self):
        with self.assertRaises(d.DiagnosticError):d.png_dimensions(self.fake.png+b"private")
        with self.assertRaises(d.DiagnosticError):d.png_dimensions(self.fake.png[:-1]+b"x")

    def test_two_devices_refused_prior_to_account(self):
        self.fake.devices += "other\tdevice\n"
        with self.assertRaisesRegex(d.DiagnosticError, "ONE_DISPOSABLE_DEVICE_REQUIRED"):
            self.fake.guard().preflight()
        self.assertFalse(any("account" in x for x in self.fake.calls))

    def test_single_account_or_preexisting_package_refused(self):
        self.fake.account=1
        with self.assertRaisesRegex(d.DiagnosticError, "ACCOUNT_PRESENT"):
            self.fake.guard().preflight()
        self.fake.account=0;self.fake.installed=True
        with self.assertRaisesRegex(d.DiagnosticError, "PREEXISTING_PACKAGE"):
            self.fake.guard().preflight()

    def test_route_and_wifi_block(self):
        for network,wifi in (("100","0"),("none","1")):
            self.fake.network=network;self.fake.wifi=wifi
            with self.assertRaisesRegex(d.DiagnosticError, "NO_TWO_STABLE_OFFLINE_OBSERVATIONS"):
                self.fake.guard().preflight()

    def test_changed_provider_and_display_postflight(self):
        guard=self.fake.guard();guard.preflight()
        self.fake.provider="125.0.1.2"
        with self.assertRaisesRegex(d.DiagnosticError, "WEBVIEW_PROVIDER_OR_VERSION_CHANGED"):
            guard.postflight()
        self.fake.provider="124.0.6367.219";self.fake.font="2.0"
        with self.assertRaisesRegex(d.DiagnosticError, "DISPLAY_NOT_RESTORED"):
            guard.postflight()

    def register(self, guard):
        with tempfile.TemporaryDirectory() as p:
            apk=Path(p)/"fixture.apk";apk.write_bytes(APK_BYTES)
            return guard.register_artifact(RECEIPT,apk,"aapt2","apksigner",RECEIPT.stage_sha256)

    def test_unverified_receipt_and_wrong_signer_refused(self):
        guard=self.fake.guard();guard.preflight()
        with self.assertRaisesRegex(d.DiagnosticError, "UNAPPROVED_INSTALL_RECEIPT"):
            guard.witness_installed(PACKAGE)
        self.fake.signer="f"*64
        with self.assertRaisesRegex(d.DiagnosticError, "APK_SIGNER_MISMATCH"):
            self.register(guard)

    def test_owned_install_screenshot_cleanup(self):
        guard=self.fake.guard();guard.preflight();self.register(guard)
        self.fake.installed=True;guard.witness_installed(PACKAGE)
        png,meta=guard.owned_screenshot(PACKAGE)
        self.assertEqual(meta,{"sha256":d.digest(png),"px":[786,1704]})
        guard.authorize_owned_cleanup(PACKAGE)
        self.fake.installed=False;guard.postflight()

    def test_wrong_window_overlay_no_screenshot(self):
        guard=self.fake.guard();guard.preflight();self.register(guard)
        self.fake.installed=True;guard.witness_installed(PACKAGE);self.fake.focus="com.android.systemui"
        with self.assertRaisesRegex(d.DiagnosticError,"OWNED_FOREGROUND_UNVERIFIED"):
            guard.owned_screenshot(PACKAGE)
        self.assertFalse(any("screencap" in x for x in self.fake.calls))

    def test_avd_console_exact_and_duplicate_signer_refused(self):
        self.fake.avd_output=AVD+"\nERROR"
        with self.assertRaisesRegex(d.DiagnosticError,"WRONG_AVD"):self.fake.guard().preflight()
        self.fake.avd_output=AVD+"\r\nOK\r\n";guard=self.fake.guard();guard.preflight()
        self.fake.signer_suffix="\nNumber of signers: 2"
        with self.assertRaisesRegex(d.DiagnosticError,"APK_SIGNER_MISMATCH"):self.register(guard)

    def test_wrong_foreground_no_screenshot(self):
        guard=self.fake.guard();guard.preflight();self.register(guard)
        self.fake.installed=True;guard.witness_installed(PACKAGE)
        self.fake.target=PACKAGE+"other"
        with self.assertRaisesRegex(d.DiagnosticError, "OWNED_FOREGROUND_UNVERIFIED"):
            guard.owned_screenshot(PACKAGE)
        self.assertFalse(any("screencap" in x for x in self.fake.calls))

    def test_hash_changed_cleanup_refused(self):
        guard=self.fake.guard();guard.preflight();self.register(guard)
        self.fake.installed=True;guard.witness_installed(PACKAGE)
        self.fake.package_hash="f"*64
        with self.assertRaisesRegex(d.DiagnosticError, "INSTALLED_HASH_MISMATCH"):
            guard.authorize_owned_cleanup(PACKAGE)

    def test_caller_cleanup_not_assumed(self):
        guard=self.fake.guard();guard.preflight();self.register(guard)
        self.fake.installed=True;guard.witness_installed(PACKAGE)
        with self.assertRaisesRegex(d.DiagnosticError, "OWNED_PACKAGE_NOT_REMOVED"):
            guard.postflight()


if __name__ == "__main__":
    unittest.main()
