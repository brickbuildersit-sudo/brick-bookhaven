import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDownloadSelection} from '../../prototype/library-download-use-case.mjs';
const a={id:'a',type:'Cómics',path:[{id:'image',title:'Image'}]},b={...a,id:'b'},c={...a,id:'c',local:true};
function make(start=true){
 const events=[];
 return {events,command:createDownloadSelection({
  canDownload:b=>!b.unavailable,isLocal:b=>!!b.local,typeOf:b=>b.type,
  mergeSelection:s=>events.push(['merge',s.map(b=>b.id)]),navigate:t=>events.push(['navigate',t]),
  startDownload:(s,o)=>{events.push(['download',s.map(b=>b.id),o]);return start;},
  errorMessage:()=>'',recordPending:ids=>events.push(['pending',ids])
 })};
}
test('download selection delegates catalog, target navigation and pending only for eligible books',()=>{
 const {events,command}=make(),options={wifiOnly:true,allowMobile:false};
 assert.equal(command.confirm([a,b,c],options),true);
 assert.deepEqual(events,[['merge',['a','b','c']],['navigate',{type:'Cómics',path:['image'],crumbs:['Image']}],['download',['a','b'],options],['pending',['a','b']]]);
});
test('no pending record for rejected download, local-only selection, or empty selection',()=>{
 const {events,command}=make(false);
 assert.equal(command.confirm([],{}),false);
 assert.throws(()=>command.confirm([c],{}),/No hay libros nuevos/);
 assert.throws(()=>command.confirm([a],{}),/No se inició/);
 assert.equal(events.some(e=>e[0]==='pending'),false);
});
test('mixed collection selections do not navigate and only eligible books start',()=>{
 const {events,command}=make();
 const mixed={...b,path:[{id:'dc',title:'DC'}]};
 command.confirm([a,mixed],{wifiOnly:true});
 assert.equal(events.some(e=>e[0]==='navigate'),false);
});
