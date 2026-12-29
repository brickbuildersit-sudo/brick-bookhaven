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
(proto/'native-drive-proof.mjs').write_text(drive,encoding='utf-8',newline='\n')
comp=proto/'native-game-composition.mjs'; s=comp.read_text(encoding='utf-8')
# Running before release of inert game main keeps failures observable and fail closed.
anchor="await (await import('./composed-host-negative.mjs')).proveComposedHost(secure);if(main)main.inert=false;"
s=replace_once(s,anchor,"await (await import('./composed-host-negative.mjs')).proveComposedHost(secure);await (await import('./native-drive-proof.mjs')).proveNativeDrive(secure);if(main)main.inert=false;")
comp.write_text(s,encoding='utf-8',newline='\n')
subprocess.run(['node','--check',str(proto/'native-drive-proof.mjs')],check=True)
subprocess.run(['node','--check',str(comp)],check=True)
print('PASS stage-only G17 script injection; no runtime evidence yet')
