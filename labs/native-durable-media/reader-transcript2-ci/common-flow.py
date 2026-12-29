# Inserted into the exact private runner; shared diagnostics module remains in repo.
import sys
sys.dont_write_bytecode=True
sys.path.insert(0,str(pathlib.Path(os.environ["GITHUB_WORKSPACE"])/"labs/android-ci-common"))
import diagnostics as dh
common_source=dh.verified_source(os.environ["GITHUB_WORKSPACE"],os.environ["GITHUB_SHA"])
COMMON_PHASES=("SOURCE","APK_ARCHIVE","DEVICE_PREFLIGHT","BUILD_ARTIFACT","INSTALL","BOOT_UI","DIGITAL_READER","SAF_ORIGINAL","HEADPHONES","PAUSE","RESUME","COLD")
common=dh.OutcomeReport(common_source,COMMON_PHASES,allowed_codes={phase:("ASSERTION_OBSERVED","OBSERVED_FAILURE","ASSERTION_UNOBSERVED") for phase in COMMON_PHASES})
common_device=None
common_active=None
def common_begin(phase):
    global common_active
    common.begin(phase);common_active=phase
def common_pass(phase,evidence):
    global common_active
    common.finish(phase,"PASS","ASSERTION_OBSERVED",dh.digest(dh.stable_json(evidence)));common_active=None
def common_setup():
    global common_device
    common_device=dh.DisposableAndroidPreflight(a.adb,a.serial,a.avd_name,[PACKAGE],common_source,expected_permissions={PACKAGE:()})
    return common_device.setup_witness()
def common_prepare():
    assert common_device is not None
    stage=json.loads((pathlib.Path(a.report).parent/"stage-report.json").read_text())
    assert stage["candidateRevision"]==common_source["revision"] and stage["status"]=="PASS" and stage["stageFiles"]>100
    common_pass("DEVICE_PREFLIGHT",common_device.preflight())
    common_begin("BUILD_ARTIFACT")
    receipt=dh.Receipt(PACKAGE,common_source["revision"],stage["stageSha256"],a.sha256.lower(),a.signer_sha256.lower(),())
    proof=common_device.register_artifact(receipt,a.apk,a.aapt2,a.apksigner,stage["stageSha256"])
    common_pass("BUILD_ARTIFACT",proof)
def common_screen(name):
    png,witness=common_device.owned_screenshot(PACKAGE)
    path=pathlib.Path(a.report).parent/(name+".png")
    with path.open("xb") as stream:stream.write(png)
    return witness
def common_failure(error):
    # Stage-specific finite marker projection only. Device/file ownership remains
    # the common verified helper; no raw logcat, XML, provider dumps or arbitrary screenshot.
    if common_active is None:return
    row={"phase":common_active,"native":[],"js":[],"admission":[],"screen":None,"explicitAssertion":isinstance(error,AssertionError)}
    if common_active in COMMON_PHASES[5:] and common_device is not None:
        try:
            if common_device.foreground_owned(PACKAGE):
                pid=tran_pid()
                native=tran_logs(pid,"BH_TRANSCRIPT2_BOOT_NATIVE")
                native_pattern=r"(?:LOAD|PAGE_STARTED|PAGE_FINISHED (?:ACTIVE|INACTIVE)|PORT_INIT|PORT_READY|VAULT_OPEN|CATALOG_OPEN|SCHEMA_START|SCHEMA_OK|PROOF_ADMIT|PROOF_HASH|PROOF_COUNT_OK|PROOF_CURRENT|PROOF_FAIL (?:IO|RUNTIME|OTHER)|(?:INVOKE|ACK|DENY) library(?:Snapshot|Shadow|Activate|PendingImport|Fixture|ReleaseFixture|Transcript2(?:Open|Status|Close|Issue|Meta|Start|Migrate|Begin|Push|Seal|Read|ReadChunk|Index|Cancel|Reset)))"
                row["native"]=[m.group(1) for line in native.splitlines() if (m:=re.search(r": ("+native_pattern+r")$",line))][-80:]
                ui=tran_logs(pid,"BH_TRANSCRIPT2_UI")
                row["js"]=[m.group(1) for line in ui.splitlines() if (m:=re.search(r": (BH_TRANSCRIPT2_BOOT (?:START|SECURE|ACTIVATE|AUTHORITY|AUDIT|GAME_IMPORT|VISIBLE_FRAME|READY|FAIL_(?:START|SECURE|ACTIVATE|AUTHORITY|AUDIT|GAME_IMPORT|VISIBLE_FRAME|READY))|BH_TRANSCRIPT2_AUDIT_PHASE (?:START|OWNER_NEGATIVES|OPEN|PROOF|RANGE_NEGATIVES|RANGE_POSITIVE|REPLAY|CLOSE|COMPLETE))$",line))][-80:]
                admission=tran_logs(pid,"BH_G17_REAL")
                row["admission"]=[m.group(1) for line in admission.splitlines() if (m:=re.search(r": (DENY_(?:INACTIVE|VIEW|FRAME|ORIGIN|TYPE|SIZE|SCHEMA|GENERATION_OR_REPLAY|SCHEMA_OR_DISPATCH)|DROP_REPLY)$",line))][-40:]
                row["screen"]=common_screen("failure-owned")
        except (dh.DiagnosticError,RuntimeError,AssertionError,subprocess.SubprocessError,OSError):pass
    # Underlying boot FAIL only if finite marker observed; UI label absent alone is
    # an unobserved assertion (BLOCKED). Existing runner still exits nonzero.
    explicit=row["explicitAssertion"] or any(s.startswith("BH_TRANSCRIPT2_BOOT FAIL_") for s in row["js"])
    evidence=dh.stable_json(row)+b"\n"
    (pathlib.Path(a.report).parent/"failure-observation.json").write_bytes(evidence)
    common.finish(common_active,"FAIL" if explicit else "BLOCKED","OBSERVED_FAILURE" if explicit else "ASSERTION_UNOBSERVED",dh.digest(evidence))

common_begin("SOURCE");common_pass("SOURCE",common_source)
