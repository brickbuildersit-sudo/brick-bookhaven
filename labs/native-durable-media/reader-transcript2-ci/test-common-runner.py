"""Source oracle for our exact generated runner; no emulator or UI claims."""
import ast,pathlib,sys
p=pathlib.Path(sys.argv[1]);text=p.read_text();tree=ast.parse(text)
func={n.name:ast.get_source_segment(text,n) for n in tree.body if isinstance(n,ast.FunctionDef)}
pre=func['preflight']
assert pre.index('common_setup()')<pre.index('airplane-mode","enable')<pre.index('settings","put","global')
assert pre.index('emulator-5554')<pre.index('common_setup()')
assert 'BookHavenReaderTranscript2CI35' in pre and 'org.brick.bookhaven.nativegamelab65' in pre
assert 'common_device.setup_witness()' in func['common_setup'] and 'common_device.preflight()' in func['common_prepare']
assert 'common_device.register_artifact' in func['common_prepare'] and 'common_device.witness_installed' in text
assert 'common_device.owned_screenshot' in func['common_screen'] and 'common_device.foreground_owned' in func['common_failure']
assert 'assertionObserved' not in func['common_failure'] # only OutcomeReport may assign status/evidence
assert 'OBSERVED_FAILURE' in func['common_failure'] and 'ASSERTION_UNOBSERVED' in func['common_failure']
assert 'common.exit_code()!=0' in text and 'if any(report.get(k)!="PASS" for k in required)' in text
assert 'common.write(pathlib.Path(a.report).parent/"common-outcome.json")' in text
assert 'wait_label("NATIVE_GAME_READY",seconds=120 if a.legacy_kill else 90)' in text
assert 'wait_label("Audiolibro preparado",seconds=600)' in func['actual_transcript2_flow']
assert 'common_begin("SOURCE");common_pass("SOURCE",common_source)' in text
print('PASS exact generated runner retains original UI oracle/nonzero exit; common strict setup precedes radio, signed artifact and screenshot identity, finite failure projection')
