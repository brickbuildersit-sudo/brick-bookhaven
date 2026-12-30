import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {migrationManifest,fallback} from './stage-migration-pair.mjs';
const base='4d84849711d51963e719a6e50d749e483e4dec2f';
const read=rev=>execFileSync('git',['show',rev+':android-build/AndroidManifest.xml'],{encoding:'utf8'});
test('migration arms retain real launcher, restricted same package and monotonic version',()=>{
 const a=migrationManifest(read(base),'base'),b=migrationManifest(read('HEAD'),'candidate');
 for(const s of [a,b]){
  assert.match(s,/package="org\.brick\.bookhaven\.refactorcandidate"/);
  assert.match(s,/org\.brick\.bookhaven\.r13\.MainActivity/);
  assert.match(s,/android:allowBackup="false"/);
  assert.doesNotMatch(s,/android\.permission\.(INTERNET|REQUEST_INSTALL_PACKAGES)/);
 }
 assert.match(a,/android:versionCode="7001"/);assert.match(b,/android:versionCode="7002"/);
 assert.doesNotMatch(a,/CATALOG_(AUTHORITY|CANDIDATE_PACKAGE)/);
 assert.match(b,/CATALOG_AUTHORITY" android:value="native-candidate-v1"/);
 assert.match(b,/CATALOG_CANDIDATE_PACKAGE" android:value="org\.brick\.bookhaven\.refactorcandidate"/);
 assert.match(b,/CbrService" android:exported="false" android:isolatedProcess="true"/);
});
test('invalid arm and manifest marker drift fail closed',()=>{
 assert.throws(()=>migrationManifest(read(base),'unknown'));
 assert.throws(()=>migrationManifest(read(base)+'<!-- org.brick.bookhaven.CATALOG_AUTHORITY -->','base'));
});
test('fallback only serves original synthetic graphic placeholder',()=>{
 assert.match(fallback,/rel\.startsWith\("assets\/"\)/);
 assert.match(fallback,/image\/svg\+xml/);
 assert.doesNotMatch(fallback,/https:\/\/(?!www\.w3\.org)/);
 assert.doesNotMatch(fallback,/catalogMigration|localStorage|indexedDB/);
});
