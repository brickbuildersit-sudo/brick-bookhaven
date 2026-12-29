"""Shared read-only CI witness and fail-closed outcome envelope.

No workflow dispatch, device setup, install, user data, or gate scoring.
Only fixed public repo, ref and disposable API35 user AVDs. Callers retain
their actual action oracles and original exit semantics.
"""
from dataclasses import dataclass
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import time
import zlib

REPO = "brickbuildersit-sudo/brick-bookhaven"
REF = "refs/heads/refactor/r50.5-engineering"
AVDS = frozenset(("BookHavenLabCI35", "BookHavenG14PDFCI",
                  "BookHavenTranscriptV2CI35", "BookHavenTranscriptV3CI35",
                  "BookHavenOcrNativeCI35", "BookHavenChunkSeal64CI35",
                  "BookHavenRangedSeal64CI35", "BookHavenCBZCI35",
                  "BookHavenOCRCI35", "BookHavenPDFCI35", "BookHavenReaderTranscript2CI35"))
PACKAGE = re.compile(r"org\.brick\.bookhaven\.(?:nativegamelab[0-9]{1,3}|g(?:12|13|14|15|17|18)[a-z0-9]{1,60})")
SHA = re.compile(r"[a-f0-9]{64}")
REV = re.compile(r"[a-f0-9]{40}")
CODE = re.compile(r"[A-Z][A-Z0-9_]{1,79}")
STATES = frozenset(("PASS", "FAIL", "BLOCKED", "NOT_RUN"))
PROPS = {"ro.kernel.qemu": "1", "ro.build.type": "user",
         "ro.debuggable": "0", "ro.build.version.sdk": "35", "sys.boot_completed": "1"}
ROOT = Path(__file__).resolve().parents[2]

class DiagnosticError(RuntimeError):
    """Only bounded, predeclared diagnostic codes, never raw command output."""


def require(condition, code):
    if not condition:
        raise DiagnosticError(code)


def load_helper(name, file):
    spec = importlib.util.spec_from_file_location(name, ROOT / "labs/android-g14-smoke-ci" / file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

# Reuse the proven G14 strict parsers and predicates, not a looser substring oracle.
provider = load_helper("g14_shared_provider", "provider_oracle.py")
offline = load_helper("g14_shared_offline", "offline-oracle.py")


def permitted_profile(package, permissions):
    # No implicit defaults, arbitrary normal grants, Internet, or storage.
    return isinstance(permissions, tuple) and permissions == ()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def file_hash(path):
    h = hashlib.sha256()
    with Path(path).open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def stable_json(data):
    return json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode()


def verified_source(checkout, expected_revision, env=None, run=subprocess.run):
    """Check actual CI identity and clean checkout; stage is separately hashed."""
    env = os.environ if env is None else env
    require(env.get("GITHUB_ACTIONS") == "true" and env.get("RUNNER_OS") == "Linux"
            and env.get("GITHUB_REPOSITORY") == REPO and env.get("GITHUB_REF") == REF
            and env.get("GITHUB_SHA") == expected_revision and REV.fullmatch(expected_revision),
            "CI_SOURCE_SCOPE_REFUSED")
    def git(*args):
        result = run(["git", "-C", str(checkout), *args], capture_output=True, timeout=15)
        require(result.returncode == 0, "SOURCE_GIT_UNAVAILABLE")
        return result.stdout.decode("ascii").strip()
    revision = git("rev-parse", "HEAD")
    tree = git("rev-parse", "HEAD^{tree}")
    require(revision == expected_revision and REV.fullmatch(tree), "SOURCE_REVISION_MISMATCH")
    require(not git("status", "--porcelain", "--untracked-files=all"), "SOURCE_DIRTY")
    return {"repo": REPO, "ref": REF, "revision": revision, "tree": tree}


@dataclass(frozen=True)
class Receipt:
    package: str
    revision: str
    stage_sha256: str
    sha256: str
    signer_sha256: str
    permissions: tuple

    def __post_init__(self):
        require(PACKAGE.fullmatch(self.package) and REV.fullmatch(self.revision)
                and all(SHA.fullmatch(x) for x in (self.stage_sha256, self.sha256, self.signer_sha256))
                and permitted_profile(self.package, self.permissions),
                "INVALID_BUILD_RECEIPT")

    def verify(self, apk, revision, aapt2, apksigner, run=subprocess.run):
        require(self.revision == revision and file_hash(apk) == self.sha256, "APK_SOURCE_OR_HASH_MISMATCH")
        def tool(*args):
            result = run(list(args), capture_output=True, timeout=60)
            require(result.returncode == 0 and len(result.stdout) < 1024 * 1024,
                    "APK_TOOL_UNAVAILABLE")
            return result.stdout.decode("utf-8", errors="strict")
        perms = tool(aapt2, "dump", "permissions", str(apk)).strip().splitlines()
        expected = ["package: " + self.package] + ["uses-permission: name='"+p+"'" for p in self.permissions]
        require(perms == expected, "APK_PACKAGE_OR_PERMISSION_MISMATCH")
        sig = tool(apksigner, "verify", "--verbose", "--print-certs", str(apk))
        lines = sig.splitlines()
        expected_signers = [x for x in lines if x.startswith("Number of signers:")]
        v2 = [x for x in lines if x.startswith("Verified using v2 scheme")]
        v3 = [x for x in lines if x.startswith("Verified using v3 scheme")]
        certs = [x for x in lines if "certificate SHA-256 digest:" in x]
        require(expected_signers == ["Number of signers: 1"] and
                v2 == ["Verified using v2 scheme (APK Signature Scheme v2): true"] and
                v3 == ["Verified using v3 scheme (APK Signature Scheme v3): true"] and
                certs == ["Signer #1 certificate SHA-256 digest: " + self.signer_sha256],
                "APK_SIGNER_MISMATCH")
        # Caller MUST retain its own exact synthetic asset/fixture/stage inventory
        # oracle. The receipt binds a previously independently computed stage hash.
        return {"package": self.package, "revision": revision, "stageSha256": self.stage_sha256,
                "apkSha256": self.sha256, "signerSha256": self.signer_sha256, "permissions": list(self.permissions)}


class OutcomeReport:
    """Finite phase ledger, immutable terminal results; no implied gate PASS."""
    def __init__(self, source, phases, *, allowed_codes, optional=()):
        require(set(source) == {"repo", "ref", "revision", "tree"} and source["repo"] == REPO
                and source["ref"] == REF and all(REV.fullmatch(source[k]) for k in ("revision", "tree")),
                "INVALID_REPORT_SOURCE")
        phases, optional = tuple(phases), frozenset(optional)
        require(0 < len(phases) <= 48 and len(set(phases)) == len(phases)
                and all(CODE.fullmatch(x) for x in phases) and optional <= set(phases)
                and "SOURCE" in phases and "SOURCE" not in optional, "INVALID_PHASE_CONTRACT")
        require(isinstance(allowed_codes, dict) and set(allowed_codes) == set(phases)
                and all(isinstance(c, tuple) and 0 < len(c) <= 32
                        and len(c) == len(set(c)) and all(CODE.fullmatch(x) for x in c)
                        and "NOT_ATTEMPTED" not in c for c in allowed_codes.values()),
                "INVALID_REASON_CONTRACT")
        self.allowed_codes = {p: frozenset(c) for p, c in allowed_codes.items()}
        self.source = dict(source)
        self.optional = optional
        self.rows = {p: {"result": "NOT_RUN", "attempted": False, "assertionObserved": False,
                         "code": "NOT_ATTEMPTED", "evidenceSha256": None} for p in phases}
        self.started = set()

    def begin(self, phase):
        require(phase in self.rows and phase not in self.started
                and self.rows[phase]["result"] == "NOT_RUN", "PHASE_REPLAY_OR_UNKNOWN")
        self.started.add(phase)
        self.rows[phase]["attempted"] = True

    def finish(self, phase, result, code, evidence_sha256=None):
        require(phase in self.started and self.rows[phase]["result"] == "NOT_RUN"
                and result in STATES - {"NOT_RUN"} and code in self.allowed_codes[phase],
                "INVALID_TERMINAL_PHASE")
        require(evidence_sha256 is None or SHA.fullmatch(evidence_sha256), "INVALID_EVIDENCE_DIGEST")
        observed = result in ("PASS", "FAIL")
        require(not observed or evidence_sha256 is not None, "OBSERVED_RESULT_WITHOUT_EVIDENCE")
        self.rows[phase] = {"result": result, "attempted": True, "assertionObserved": observed,
                            "code": code, "evidenceSha256": evidence_sha256}

    def render(self):
        rows = {p: dict(r) for p, r in self.rows.items()}
        required = [r for p, r in rows.items() if p not in self.optional]
        if any(r["result"] == "FAIL" for r in rows.values()):
            status = "FAIL"
        elif any(r["result"] == "BLOCKED" or (r["attempted"] and r["result"] == "NOT_RUN")
                 for r in rows.values()):
            status = "BLOCKED"
        elif all(r["result"] == "PASS" for r in required):
            status = "PASS"
        elif any(r["attempted"] for r in rows.values()):
            status = "BLOCKED"
        else:
            status = "NOT_RUN"
        return {"schema": "bookhaven-ci-diagnostic-v1", "source": dict(self.source),
                "sourceIdentityObserved": rows["SOURCE"]["result"] == "PASS",
                "status": status, "gate": "NOT_RUN", "phases": rows,
                "requiredUnobserved": [p for p, r in rows.items()
                                       if p not in self.optional and not r["assertionObserved"]]}

    def write(self, path):
        # Write one finite JSON envelope atomically; contains no raw logs/paths.
        data = stable_json(self.render()) + b"\n"
        require(len(data) <= 65536, "REPORT_TOO_LARGE")
        path = Path(path)
        temp = path.with_suffix(path.suffix + ".tmp")
        with temp.open("xb") as stream:
            stream.write(data)
        try:
            os.link(temp, path)  # Atomic create, refuses existing destination.
        except FileExistsError:
            raise DiagnosticError("REPORT_EXISTS") from None
        finally:
            temp.unlink()
        return digest(data)

    def exit_code(self):
        return 0 if self.render()["status"] == "PASS" else 1


def png_dimensions(png):
    """Strict bounded PNG framing/CRC, before any artifact can be retained."""
    require(45 <= len(png) <= 10000000 and png[:8] == b"\x89PNG\r\n\x1a\n",
            "SCREENSHOT_UNVERIFIED")
    pos = 8
    dimensions = None
    seen_data = False
    count = 0
    while pos + 12 <= len(png):
        length = struct.unpack(">I", png[pos:pos+4])[0]
        end = pos+12+length
        require(end <= len(png), "SCREENSHOT_TRUNCATED")
        kind, data = png[pos+4:pos+8], png[pos+8:pos+8+length]
        crc = struct.unpack(">I", png[pos+8+length:end])[0]
        require(zlib.crc32(kind+data) == crc, "SCREENSHOT_CRC_MISMATCH")
        if count == 0:
            require(kind == b"IHDR" and length == 13, "SCREENSHOT_IHDR_UNVERIFIED")
            dimensions = struct.unpack(">II", data[:8])
        else:
            require(kind != b"IHDR", "SCREENSHOT_DUPLICATE_IHDR")
        if kind == b"IDAT":
            seen_data = seen_data or bool(data)
        if kind == b"IEND":
            require(length == 0 and end == len(png) and seen_data, "SCREENSHOT_END_UNVERIFIED")
            return dimensions
        pos = end
        count += 1
        require(count <= 4096, "SCREENSHOT_CHUNK_LIMIT")
    raise DiagnosticError("SCREENSHOT_END_UNVERIFIED")


class DisposableAndroidPreflight:
    """Read-only device proof; caller owns explicit disposable setup/actions."""
    def __init__(self, adb, serial, avd, expected_packages, source, *, expected_permissions, run=subprocess.run,
                 sleep=time.sleep, env=None):
        env = os.environ if env is None else env
        require(env.get("GITHUB_ACTIONS") == "true" and env.get("RUNNER_OS") == "Linux"
                and env.get("GITHUB_REPOSITORY") == REPO and env.get("GITHUB_REF") == REF,
                "CI_DEVICE_SCOPE_REFUSED")
        require(re.fullmatch(r"emulator-[0-9]{1,6}", serial) and avd in AVDS,
                "NON_DISPOSABLE_PROFILE_REFUSED")
        pkgs = tuple(expected_packages)
        require(1 <= len(pkgs) <= 4 and len(set(pkgs)) == len(pkgs)
                and all(PACKAGE.fullmatch(p) for p in pkgs), "UNAPPROVED_PACKAGE_SCOPE")
        require(isinstance(expected_permissions, dict) and set(expected_permissions) == set(pkgs)
                and all(permitted_profile(p, expected_permissions[p]) for p in pkgs),
                "UNAPPROVED_PERMISSION_PROFILE")
        require(source.get("repo") == REPO and source.get("ref") == REF
                and source.get("revision") == env.get("GITHUB_SHA"), "DEVICE_SOURCE_MISMATCH")
        self.adb, self.serial, self.avd = adb, serial, avd
        self.packages, self.run, self.sleep = pkgs, run, sleep
        self.expected_permissions = dict(expected_permissions)
        self.source = source
        self.identity = None
        self.setup_identity = None
        self.receipts = {}
        self.verified_artifacts = {}
        self.original_display = None

    def _call(self, *args, scoped=True, binary=False, preserve=False, limit=262144):
        command = [self.adb] + (["-s", self.serial] if scoped else []) + list(args)
        try:
            result = self.run(command, capture_output=True, timeout=35)
        except (subprocess.SubprocessError, OSError):
            raise DiagnosticError("ADB_COMMAND_UNAVAILABLE") from None
        require(result.returncode == 0 and not result.stderr.strip()
                and len(result.stdout) <= limit, "ADB_COMMAND_UNVERIFIED")
        if binary:return result.stdout
        text = result.stdout.decode("utf-8", errors="strict")
        return text if preserve else text.strip()

    def _shell(self, *args, **kwargs):
        return self._call("shell", *args, **kwargs)

    def _identity(self):
        raw = self._call("devices", scoped=False)
        require([x.split() for x in raw.splitlines()[1:] if x.strip()] == [[self.serial, "device"]],
                "ONE_DISPOSABLE_DEVICE_REQUIRED")
        name = self._call("emu", "avd", "name", preserve=True, limit=128)
        require(any(name in (self.avd+eol+"OK", self.avd+eol+"OK"+eol)
                    for eol in ("\n", "\r\n")), "WRONG_AVD")
        require({k: self._shell("getprop", k) for k in PROPS} == PROPS, "WRONG_ANDROID_IDENTITY")
        try:
            count = offline.account_count(self._shell("dumpsys", "account"))
            version = provider.parse_provider(self._shell("dumpsys", "webviewupdate"))
        except (offline.OracleError, provider.ProviderError):
            raise DiagnosticError("ACCOUNT_OR_PROVIDER_UNVERIFIED") from None
        require(count == 0, "ACCOUNT_PRESENT")
        require(self.identity is None or version == self.identity, "WEBVIEW_PROVIDER_OR_VERSION_CHANGED")
        return version

    def _offline(self):
        def setting(key):
            return self._shell("settings", "get", "global", key)
        data = offline.settings_rows(self._shell("settings", "list", "global"))
        provisioning, base, air, wifi = (setting(k) for k in
            ("device_provisioned", "mobile_data", "airplane_mode_on", "wifi_on"))
        require(all(x in ("0", "1") for x in (provisioning, base, air, wifi))
                and data.get("mobile_data") == base, "RADIO_SETTINGS_UNVERIFIED")
        command = self._shell("cmd", "connectivity", "airplane-mode")
        require(command in ("enabled", "disabled"), "AIRPLANE_COMMAND_UNKNOWN")
        sim = [x.strip() for x in self._shell("getprop", "gsm.sim.state").split(",")]
        require(sim and all(x in offline.SIM for x in sim), "SIM_STATE_UNKNOWN")
        row = {"sim_states": sorted(sim), "airplane_mode": air, "airplane_command": command,
               "wifi_on": wifi, "base_mobile_data": base, "mobile_data_key_count": len(data),
               "mobile_data_enabled_key_count": sum(v == "1" for v in data.values()),
               "always_on_key": data.get("mobile_data_always_on", "not_present"),
               "provisioning_key": data.get("device_provisioning_mobile_data", "not_present"),
               "device_provisioned": provisioning}
        row.update(offline.connectivity(self._shell("dumpsys", "connectivity")))
        for ver in ("4", "6"):
            usable, dummy, other = offline.routes(self._shell("ip", "-" + ver, "route", "show", "table", "all"))
            row["usable_ipv" + ver + "_default_routes"] = usable
            row["aosp_dummy0_ipv" + ver + "_blackhole_defaults"] = dummy
            row["other_ipv" + ver + "_routes"] = other
        return row

    def package_absent(self, package):
        require(package in self.packages, "UNAPPROVED_PACKAGE")
        values = self._shell("pm", "list", "packages", package).splitlines()
        require(all(re.fullmatch(r"package:[a-zA-Z0-9_.]+", x) for x in values),
                "PACKAGE_LIST_UNVERIFIED")
        return "package:" + package not in values

    def setup_witness(self):
        """Before caller-owned radio setup: safe exact identity/absence only.

        This is NOT offline preflight and does not authorize runtime actions.
       ."""
        require(self.setup_identity is None and self.identity is None, "SETUP_ALREADY_WITNESSED")
        initial = self._identity()
        require(all(self.package_absent(p) for p in self.packages), "PREEXISTING_PACKAGE")
        require(self._call("forward", "--list", scoped=False) == "" and
                self._call("reverse", "--list") == "", "PREEXISTING_FORWARD_OR_REVERSE")
        self.setup_identity = initial
        self.original_display = self._display()
        return {"avd": self.avd, "api": 35, "userBuild": True, "accountCount": 0,
                "provider": provider.marker(initial), "packagesAbsent": list(self.packages),
                "originalDisplay": dict(self.original_display), "offline": "NOT_RUN"}

    def preflight(self):
        require(self.identity is None, "PREFLIGHT_ALREADY_RUN")
        if self.setup_identity is None:
            self.setup_witness()
        initial = self.setup_identity
        require(initial == self._identity(), "WEBVIEW_PROVIDER_OR_VERSION_CHANGED")
        require(all(self.package_absent(p) for p in self.packages), "PREEXISTING_PACKAGE")
        receipt = self._offline_pair()
        require(initial == self._identity(), "WEBVIEW_PROVIDER_OR_VERSION_CHANGED")
        require(self.original_display == self._display(), "DISPLAY_CHANGED_BEFORE_PREFLIGHT")
        self.identity = initial
        return {"avd": self.avd, "api": 35, "userBuild": True, "accountCount": 0,
                "provider": provider.marker(initial), "offline": receipt, "packagesAbsent": list(self.packages),
                "originalDisplay": dict(self.original_display)}

    def _offline_pair(self):
        try:
            first = self._offline()
            self.sleep(2)
            second = self._offline()
            require(first == second and offline.qualifies(first) and offline.qualifies(second),
                    "NO_TWO_STABLE_OFFLINE_OBSERVATIONS")
            return {"first": first, "second": second}
        except offline.OracleError:
            raise DiagnosticError("OFFLINE_OBSERVATION_UNVERIFIED") from None

    def _display(self):
        settings = {k: self._shell("settings", "get", "system", k) for k in
                    ("accelerometer_rotation", "user_rotation", "font_scale")}
        require(all(re.fullmatch(r"null|[0-9]{1,3}(?:\.[0-9]{1,4})?", v)
                    for v in settings.values()), "DISPLAY_STATE_UNVERIFIED")
        return {k: None if v == "null" else float(v) for k, v in settings.items()}

    def checkpoint(self):
        require(self.identity is not None, "PREFLIGHT_NOT_VERIFIED")
        marker = provider.marker(self._identity())
        radio = self._offline_pair()
        require(marker == provider.marker(self._identity()), "WEBVIEW_PROVIDER_OR_VERSION_CHANGED")
        return {"provider": marker, "offline": radio, "accountCount": 0}

    def postflight(self):
        result = self.checkpoint()
        display = self._display()
        require(display == self.original_display, "DISPLAY_NOT_RESTORED")
        absent = {p: self.package_absent(p) for p in self.packages}
        require(all(absent.values()), "OWNED_PACKAGE_NOT_REMOVED")
        require(self._call("forward", "--list", scoped=False) == "" and
                self._call("reverse", "--list") == "", "FORWARD_OR_REVERSE_REMAINS")
        result.update(display=display, packagesAbsent=absent)
        return result

    def register_artifact(self, receipt, apk, aapt2, apksigner, verified_stage_sha256):
        """Register independently verified stage and exact signed APK before install."""
        require(self.identity is not None and receipt.package in self.packages
                and receipt.package not in self.verified_artifacts
                and receipt.stage_sha256 == verified_stage_sha256
                and receipt.permissions == self.expected_permissions[receipt.package], "UNAPPROVED_BUILD_RECEIPT")
        require(self.package_absent(receipt.package), "PREEXISTING_PACKAGE")
        result = receipt.verify(apk, self.source["revision"], aapt2, apksigner, run=self.run)
        self.verified_artifacts[receipt.package] = receipt
        return result

    def witness_installed(self, package):
        """After explicit caller installation; common code issues no installs."""
        require(self.identity is not None and package in self.verified_artifacts
                and package not in self.receipts, "UNAPPROVED_INSTALL_RECEIPT")
        receipt = self.verified_artifacts[package]
        self._verify_installed(receipt)
        self.receipts[package] = receipt
        return {"package": package, "apkSha256": receipt.sha256}

    def authorize_owned_cleanup(self, package):
        """Caller may uninstall only after this exact package/hash witness."""
        require(package in self.receipts, "UNOWNED_PACKAGE")
        self._verify_installed(self.receipts[package])
    def _verify_installed(self, receipt):
        paths = self._shell("pm", "path", receipt.package).splitlines()
        require(len(paths) == 1 and re.fullmatch(r"package:/data/app/[A-Za-z0-9_~+=./-]+/base\.apk", paths[0])
                and ".." not in paths[0], "INSTALLED_PATH_UNVERIFIED")
        actual = self._shell("sha256sum", paths[0].removeprefix("package:"))
        require(actual.split() and actual.split()[0] == receipt.sha256, "INSTALLED_HASH_MISMATCH")

    def foreground_owned(self, package):
        require(package in self.receipts, "UNOWNED_PACKAGE")
        self._verify_installed(self.receipts[package])
        dump = self._shell("dumpsys", "activity", "activities")
        # Exact component token on a resumed/top-resumed record; never substring.
        rows = [line for line in dump.splitlines() if re.search(r"(?i)\b(?:mResumedActivity|topResumedActivity)\b", line)]
        found = set()
        for line in rows:
            found.update(re.findall(r"\bu0 ([a-zA-Z0-9_.]+)/[a-zA-Z0-9_.]+(?=\s|\})", line))
        if found != {package}:
            return False
        focus = self._shell("dumpsys", "window")
        focused = [line.strip() for line in focus.splitlines() if "mCurrentFocus=" in line]
        if len(focused) != 1:return False
        match = re.fullmatch(r"mCurrentFocus=Window\{[^{}\n]*\bu0 ([a-zA-Z0-9_.]+)/[a-zA-Z0-9_.]+(?:\s[^{}]*)?\}", focused[0])
        return bool(match and match.group(1) == package)

    def owned_screenshot(self, package):
        require(self.foreground_owned(package), "OWNED_FOREGROUND_UNVERIFIED")
        png = self._call("exec-out", "screencap", "-p", binary=True, limit=10000000)
        width, height = png_dimensions(png)
        require(1 <= width <= 8192 and 1 <= height <= 8192 and self.foreground_owned(package),
                "SCREENSHOT_FOREGROUND_CHANGED")
        return png, {"sha256": digest(png), "px": [width, height]}
