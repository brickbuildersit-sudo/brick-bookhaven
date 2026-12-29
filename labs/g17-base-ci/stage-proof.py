#!/usr/bin/env python3
"""BASE-PUBLIC-only, stage-only proof injection. No checkout mutation."""
import argparse, hashlib, pathlib, re, subprocess, sys
p=argparse.ArgumentParser()
p.add_argument('--repo',type=pathlib.Path,required=True)
p.add_argument('--stage',type=pathlib.Path,required=True)
a=p.parse_args(); repo=a.repo.resolve(); stage=a.stage.resolve()
lab=repo/'labs/native-durable-media/game-vertical'; proto=stage/'assets/prototype'
assert stage!=repo and repo not in stage.parents, 'Stage must be outside checkout'
for f in ('synthetic-loopback-tls-enabled','synthetic-native-drive-enabled','synthetic-legacy-derived-enabled','synthetic-update-status-enabled'):
 assert (stage/f).is_file(), 'not exact composed BASE-PUBLIC: '+f
assert (stage/'synthetic-base-loopback-enabled').is_file() and not (stage/'selected-vendor-overlay-required').exists() and not (stage/'AndroidManifest.xml').exists() and not (stage/'selected-vendor-static.json').exists(), 'explicit non-selected base stage only'
fixture=stage/'assets/fixtures/new.txt'
assert fixture.stat().st_size==10519 and hashlib.sha256(fixture.read_bytes()).hexdigest()=='799e45afabd1656d81a11d2e780d776f5452ba9e1c0b02fa90847f44222e9e46'
# Preserve exact independent frame/bridge adversarial implementation.
subprocess.run(['node','--input-type=module','-e','import {stageComposedHostNegative} from '+repr((lab/'stage-composed-host-negative.mjs').as_uri())+';stageComposedHostNegative(process.argv[1]);',str(stage)],check=True)
# Strengthen the existing direct Drive proof: fail if prerequisite is skipped;
# witness exact source fingerprint and a real slow-transfer cancellation.
def replace_once(s, old, new):
 assert s.count(old)==1, 'unexpected proof preimage: '+old[:65]
 return s.replace(old,new)
drive=(lab/'native-drive-proof.mjs').read_text(encoding='utf-8')
drive=replace_once(drive,"async function reject(job){try{await job();}catch{return;}throw Error('Unexpected native success');}", "async function reject(job){try{await job();}catch(error){require(['STORAGE_OPERATION_FAILED','STORAGE_DENIED'].includes(error?.message),'Missing explicit native denial');return;}throw Error('Unexpected native success');}")
drive=replace_once(drive,'if(before.pending||before.books.length!==4)return;', "require(before.mode==='ACTIVE'&&!before.pending&&before.books.length===6&&before.books.map(x=>x.record.format).sort().join(',')==='cbr,cbr,cbz,epub,pdf,txt'&&before.books.filter(x=>x.record.sourceRepresentation==='legacy-derived-v1').length===4,'Expected fresh ACTIVE exact six-fixture mixed baseline');")
drive=replace_once(drive,"await call('libraryDriveConnect');", "try{await call('libraryDriveConnect');}catch(error){require(error?.message==='STORAGE_OPERATION_FAILED','Missing explicit native TLS denial');console.info('BH_G17_CONNECT_DENIED');throw error;}")
drive=replace_once(drive,"require(!wrong.ok,'Query not denied')","require(wrong.status===404,'Query was not explicitly denied')")
drive=replace_once(drive,"require(!replay.ok,'One use expected')","require(replay.status===404,'One-use grant replay was not explicitly denied')")
drive=replace_once(drive,'const hash=await contentFingerprint(data);','const hash=await contentFingerprint(data);require(hash===fixtureHash,\'Exact source SHA mismatch\');')
drive=replace_once(drive,'const grant=await download(good),url=grant.url;', """const slow=child.books.find(b=>b.id==='fixture-cancel');
 const request=await call('libraryDriveStart',slow.id,slow.format,slow.modifiedTime,slow.size);
 await pause(550);
 const pending=await call('libraryDrivePoll',request);require(pending.status==='PENDING','Slow download was not pending');
 await call('libraryDriveCancel');await reject(()=>call('libraryDrivePoll',request));count++;
 await reject(()=>call('libraryDriveClaim',good.id,good.modifiedTime,fixtureHash,good.size));count++;
 // Cancel changes native epoch and retains catalog admission; prove fresh session admission explicitly.
 await call('libraryDriveDisconnect');await call('libraryDriveConnect');const recatalog=await call('libraryDrivePage','fixture-child','');require(recatalog.books.length===3,'Catalog after reconnect');
 const grant=await download(good),url=grant.url;""")
drive=replace_once(drive,"console.info('BH_NATIVE_DRIVE_PROOF PASS '+count);","require(count===11,'Expected eleven denial assertions');console.info('BH_NATIVE_DRIVE_PROOF PASS '+count+' SHA '+hash);")
# Diagnostic-only phase receipts. Never forward arbitrary JS console text or enable CDP.
phase_names=('START','SECURE_HOST_READY','ACTIVATED','AUTHORITY_READY','GAME_IMPORTED','FRAME_READY','COMPOSED_START','COMPOSED_PASS','DRIVE_START','SIX_FIXTURE_PASS','CONNECT_START','CONNECT_ACCEPTED','DRIVE_PASS','BOOTSTRAP_FAILED','BOOTSTRAP_BRIDGE_TIMEOUT','BOOTSTRAP_FRAME_TIMEOUT')
def phase(n):
 assert n in phase_names
 return "console.info('BH_G17_PHASE "+n+"');"
drive=replace_once(drive,"require(before.mode==='ACTIVE'",phase('DRIVE_START')+"require(before.mode==='ACTIVE'")
drive=replace_once(drive,"let count=0;",phase('SIX_FIXTURE_PASS')+"let count=0;")
drive=replace_once(drive,"try{await call('libraryDriveConnect');}",phase('CONNECT_START')+"try{await call('libraryDriveConnect');"+phase('CONNECT_ACCEPTED')+"}")
(proto/'native-drive-proof.mjs').write_text(drive,encoding='utf-8',newline='\n')
comp=proto/'native-game-composition.mjs'; s=comp.read_text(encoding='utf-8')
# Running before release of inert game main keeps failures observable and fail closed.
anchor="await (await import('./composed-host-negative.mjs')).proveComposedHost(secure);if(main)main.inert=false;"
s=replace_once(s,anchor,"await (await import('./composed-host-negative.mjs')).proveComposedHost(secure);await (await import('./native-drive-proof.mjs')).proveNativeDrive(secure);if(main)main.inert=false;")
s=replace_once(s,'export async function startNativeGame(){','export async function startNativeGame(){'+phase('START'))
s=replace_once(s,"{timeout:5000,maxPending:8});}catch(error)","{timeout:5000,maxPending:8});"+phase('SECURE_HOST_READY')+"}catch(error)")
s=replace_once(s,'await activate(secure,localStorage);','await activate(secure,localStorage);'+phase('ACTIVATED'))
s=replace_once(s,"window.addEventListener('pagehide',()=>authority?.close()",phase('AUTHORITY_READY')+"window.addEventListener('pagehide',()=>authority?.close()")
s=replace_once(s,"await import('./ui-effects.mjs');","await import('./ui-effects.mjs');"+phase('GAME_IMPORTED'))
s=replace_once(s,"await readyFrame();await (await import('./composed-host-negative.mjs')).proveComposedHost(secure);await (await import('./native-drive-proof.mjs')).proveNativeDrive(secure);","await readyFrame();"+phase('FRAME_READY')+phase('COMPOSED_START')+"await (await import('./composed-host-negative.mjs')).proveComposedHost(secure);"+phase('COMPOSED_PASS')+"await (await import('./native-drive-proof.mjs')).proveNativeDrive(secure);"+phase('DRIVE_PASS'))
s=replace_once(s,'}catch(error){secure.close();notify(error);',"}catch(error){if(error?.message==='BRIDGE_TIMEOUT'){"+phase('BOOTSTRAP_BRIDGE_TIMEOUT')+"}else if(error?.message==='Native game frame not ready'){"+phase('BOOTSTRAP_FRAME_TIMEOUT')+"}else{"+phase('BOOTSTRAP_FAILED')+"}secure.close();notify(error);")
# Finite exact message equality, no arbitrary strings, URLs, nonce, stack or payload.
activity=stage/'src/org/brick/bookhaven/r13/NativeGameLabActivity.java';j=activity.read_text(encoding='utf-8')
allowed=['BH_G17_PHASE '+n for n in phase_names]+['BH_G17_CONNECT_DENIED','BH_NATIVE_DRIVE_PROOF PASS 11 SHA 799e45afabd1656d81a11d2e780d776f5452ba9e1c0b02fa90847f44222e9e46']
conditions='||'.join('"'+m+'".equals(message)' for m in allowed)
chrome='web.setWebChromeClient(new WebChromeClient(){@Override public boolean onConsoleMessage(ConsoleMessage m){String message=m.message();if('+conditions+')android.util.Log.i("BH_G17_PHASE",message);return true;}});'
j=replace_once(j,'web.setWebViewClient(new WebViewClient(){',chrome+'web.setWebViewClient(new WebViewClient(){')
activity.write_text(j,encoding='utf-8',newline='\n')
comp.write_text(s,encoding='utf-8',newline='\n')
subprocess.run(['node','--check',str(proto/'native-drive-proof.mjs')],check=True)
subprocess.run(['node','--check',str(comp)],check=True)
print('PASS stage-only G17 script injection; no runtime evidence yet')
