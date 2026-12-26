import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {APP_VERSION,APP_BUILD} from '../../prototype/app-about.mjs';
import {APK_NAME,APK_SIZE,APK_VERSION,APK_SHA256} from '../../christmas/secure-apk.mjs';
import {parseRelease} from '../../christmas/private-updates.mjs';
const json=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
test('official release descriptor remains authoritative across APK, UI and Worker',()=>{
 const m=json('../../christmas/official-release.json');
 assert.ok(parseRelease(JSON.stringify(m)));assert.equal(APP_VERSION,m.versionName);assert.equal(APP_BUILD,m.versionCode);
 assert.equal(json('../../package.json').version,m.versionName);assert.equal(APK_NAME,'BookHaven-'+m.versionCode+'.apk');assert.equal(APK_VERSION,m.versionName);assert.equal(APK_SIZE,m.bytes);assert.equal(APK_SHA256,m.sha256);
 const manifest=readFileSync(new URL('../../android-build/AndroidManifest.xml',import.meta.url),'utf8');
 assert.ok(manifest.includes('package="'+m.packageName+'"'));
});
