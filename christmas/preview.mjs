import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {renderChristmasGate,gateHeaders} from './render-gate.mjs';
import {renderChristmasDenied,deniedHeaders} from './render-denied.mjs';
const image='data:image/webp;base64,'+(await readFile(new URL('./assets/scene.webp',import.meta.url))).toString('base64');
const deniedArt=Object.fromEntries(await Promise.all([['deniedSceneUrl','denied-scene.webp'],['hatMotionUrl','hat-reaction.webm'],['hatMotionMp4Url','hat-reaction.mp4'],['hatRestUrl','hat-rest.webp']].map(async ([k,file])=>[k,'data:'+(file.endsWith('.webm')?'video/webm':file.endsWith('.mp4')?'video/mp4':'image/webp')+';base64,'+(await readFile(new URL('./assets/'+file,import.meta.url))).toString('base64')])));
const port=Number(process.env.PORT||4173);
const previewStarted=Date.now(),previewAnchor=process.env.PREVIEW_NOW?Date.parse(process.env.PREVIEW_NOW):previewStarted;
if(!Number.isFinite(previewAnchor))throw new Error('Invalid preview timestamp');
http.createServer((req,res)=>{
 const u=new URL(req.url,'http://localhost'),nonce=randomBytes(18).toString('hex');
 if(u.pathname==='/__bookhaven/login' && req.method==='POST'){
   // Preview only: never verify or persist passwords, never connect to production.
   let bytes=0;req.on('data',chunk=>{bytes+=chunk.length;if(bytes>4096)req.destroy()});req.on('end',()=>{res.writeHead(404,deniedHeaders(nonce));res.end(renderChristmasDenied({nonce,...deniedArt}))});return;
 }
 if(u.pathname!=='/'||!['GET','HEAD'].includes(req.method)){res.writeHead(404);res.end();return}
 const now=previewAnchor+Date.now()-previewStarted;
 res.writeHead(200,gateHeaders(nonce));res.end(req.method==='HEAD'?'':renderChristmasGate({now,nonce,sceneUrl:image,recipientName:process.env.PREVIEW_RECIPIENT||'',message:u.searchParams.get('preview')?'Vista local de prueba: no se validó ni se guardó la clave.':''}));
}).listen(port,'0.0.0.0',()=>console.log('Vista aislada de Navidad: '+port));
