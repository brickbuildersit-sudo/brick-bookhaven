// Explicit synthetic secure host admission. JS facades may be installed after this check.
const ORIGIN='https://appassets.androidplatform.net';
const LEGACY=Object.freeze(['BookhavenAndroid','BookhavenLocalSpeech','BookhavenUpdates']);
export function requireSecureHost(host){
 if(host.top!==host||host.location?.origin!==ORIGIN)throw Error('Untrusted LAB origin');
 if(LEGACY.some(key=>key in host))throw Error('Legacy LAB bridge present');
 if(typeof host.BookhavenSecureNative?.postMessage!=='function')throw Error('Secure LAB channel unavailable');
}
