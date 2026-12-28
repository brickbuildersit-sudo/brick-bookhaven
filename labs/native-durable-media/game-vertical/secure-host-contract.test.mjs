import test from 'node:test';import assert from 'node:assert/strict';
import {requireSecureHost} from './secure-host-contract.mjs';
const host=()=>{const h={location:{origin:'https://appassets.androidplatform.net'},BookhavenSecureNative:{postMessage(){}}};h.top=h;return h;};
test('exact secure host admitted; origin, frame, channel and each legacy presence denied',()=>{
 assert.doesNotThrow(()=>requireSecureHost(host()));
 for(const name of ['BookhavenAndroid','BookhavenLocalSpeech','BookhavenUpdates']){const h=host();h[name]=undefined;assert.throws(()=>requireSecureHost(h),/Legacy/);}
 const inherited=host();Object.setPrototypeOf(inherited,{BookhavenAndroid:{}});assert.throws(()=>requireSecureHost(inherited),/Legacy/);
 for(const origin of ['http://appassets.androidplatform.net','https://appassets.androidplatform.net.attacker.test','null']){const h=host();h.location.origin=origin;assert.throws(()=>requireSecureHost(h),/origin/);}
 const child=host();child.top={};assert.throws(()=>requireSecureHost(child),/origin/);
 const absent=host();delete absent.BookhavenSecureNative;assert.throws(()=>requireSecureHost(absent),/unavailable/);
});
