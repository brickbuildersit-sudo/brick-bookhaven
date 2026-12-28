import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
export function stageComposedHostNegative(out){
 const proto=join(out,'assets/prototype');
 copyFileSync(join(dirname(fileURLToPath(import.meta.url)),'composed-host-negative.mjs'),join(proto,'composed-host-negative.mjs'));
 writeFileSync(join(proto,'hostile-frame.html'),'<!doctype html><p>Synthetic frame only</p>');
 writeFileSync(join(proto,'opaque-frame-test.js'),"(()=>{let parentDenied=false;try{void parent.BookhavenSecureNative}catch(e){parentDenied=e.name==='SecurityError'}const bridge=typeof window.BookhavenSecureNative!=='undefined';parent.postMessage({kind:'BH_OPAQUE_NEGATIVE',bridge,parentDenied},'*')})()");
 const p=join(proto,'native-game-composition.mjs'),s=readFileSync(p,'utf8'),anchor='await readyFrame();if(main)main.inert=false;';
 if(s.split(anchor).length!==2)throw Error('Composed proof readiness anchor');
 // Verify after positive game boot; proof failure is visible and retires channel.
 writeFileSync(p,s.replace(anchor,"await readyFrame();await (await import('./composed-host-negative.mjs')).proveComposedHost(secure);if(main)main.inert=false;"));
 writeFileSync(join(out,'synthetic-composed-host-negative-enabled'),'1');
}
