import test from 'node:test';
import assert from 'node:assert/strict';
import {mountTextReaderGestures} from '../prototype/text-reader-gestures.mjs';
const wait=()=>new Promise(resolve=>setTimeout(resolve,190));
function rig(){
 const events=[],toggles=[],body=new EventTarget(),host=new EventTarget(),doc=new EventTarget();body.ownerDocument=doc;
 const block={dataset:{block:'b1',start:3}},foreign={dataset:{block:'outside',start:0}};body.contains=x=>x===block;
 const makeSelection=(a,b,text='word')=>({isCollapsed:false,anchorNode:{parentElement:{closest:()=>a}},focusNode:{parentElement:{closest:()=>b}},toString:()=>text,getRangeAt:()=>({startContainer:{},startOffset:0})});
 let selection=null;const emit=(target,type,fields={})=>target.dispatchEvent(Object.assign(new Event(type),fields));
 const clear=mountTextReaderGestures({body,host,page:{},getCurl:()=>null,startCurl:()=>null,turn:()=>{},magicAdvance:()=>{},toggleChrome:keyboard=>toggles.push(keyboard),dismissHint:()=>{},getSelection:()=>selection,createRange:()=>({selectNodeContents(){},setEnd(){},toString:()=>''}),onSelection:m=>events.push(m)});
 return {events,toggles,clear,block,foreign,key(key,mod={}){const e=Object.assign(new Event('keydown',{cancelable:true}),{key,...mod});body.dispatchEvent(e);return e.defaultPrevented;},select(a,b,text){selection=makeSelection(a,b,text);emit(doc,'selectionchange')},collapse(){selection=null;emit(doc,'selectionchange')},down(type){emit(body,'pointerdown',{clientX:1,clientY:1,pointerId:1,pointerType:type})},cancel(){emit(body,'pointercancel')},up(){emit(body,'pointerup',{clientX:1,clientY:1,pointerId:1})}};
}
test('late touch selection after native cancel: exact, deduplicated, outside/cross-block ignored, teardown cancels',async()=>{
 const r=rig();r.down('touch');r.cancel();r.select(r.block,r.block);await wait();assert.deepEqual(r.events,[{block:'b1',start:3,end:7}]);r.select(r.block,r.block);await wait();assert.equal(r.events.length,1);r.select(r.foreign,r.foreign);await wait();r.select(r.block,r.foreign);await wait();assert.equal(r.events.length,1);r.collapse();await wait();r.select(r.block,r.block,'new');r.clear();await wait();assert.equal(r.events.length,1);
});
test('no early mouse/active pointer callback; original pointerup handles selection once',async()=>{
 const r=rig();r.down('mouse');r.select(r.block,r.block);await wait();assert.equal(r.events.length,0);r.up();assert.equal(r.events.length,1);r.clear();
});

test('selection arrives before pointercancel, scheduler retries after cancel',async()=>{const r=rig();r.down('touch');r.select(r.block,r.block);await wait();assert.equal(r.events.length,0);r.cancel();await wait();assert.equal(r.events.length,1);r.clear();});
import {createReaderPanes} from '../prototype/reader-panes.mjs';
test('note panel actions use latest selection and preserve typed field',()=>{
 const make=(tag)=>({tag,children:[],append(...v){this.children.push(...v)},replaceChildren(...v){this.children=v},setAttribute(){}});
 const overlay=make('section'),actions=new Map(),saved=[];let selected={block:'b1',start:0,end:1};
 const panes=createReaderPanes({overlay,getPane:()=> 'note',getSelected:()=>selected,close:()=>{},el:make,ico:(_icon,label,fn)=>{actions.set(label,fn);return make('button')},commands:{saveNote:(range,text)=>saved.push({range,text}),playSelection:range=>saved.push({range,text:'PLAY'})}});
 panes.render();const field=overlay.children.find(n=>n.tag==='textarea');field.value='draft';const range={block:'b1',start:0,end:5};selected=range;actions.get('Guardar nota')();actions.get('Subrayar selección')();actions.get('Escuchar desde selección')();assert.deepEqual(saved,[{range,text:'draft'},{range,text:''},{range,text:'PLAY'}]);assert.equal(field.value,'draft');
});

test('keyboard Enter/Space reveals controls without swallowing modifiers, repeat, selected text or teardown',()=>{
 const r=rig();assert.equal(r.key('Enter'),true);assert.equal(r.key(' '),true);
 assert.deepEqual(r.toggles,[true,true]);
 for(const [key,mod] of [['Enter',{repeat:true}],['Enter',{ctrlKey:true}],[' ',{shiftKey:true}],['Escape',{}]])assert.equal(r.key(key,mod),false);
 r.select(r.block,r.block);assert.equal(r.key(' '),false);r.collapse();assert.equal(r.key('Enter'),true);
 assert.deepEqual(r.toggles,[true,true,true]);r.clear();assert.equal(r.key('Enter'),false);assert.equal(r.toggles.length,3);
});
test('note pane leaves draft open until ACK, denies without repaint or duplicate submit, ignores late close',async()=>{
 const make=tag=>({tag,children:[],append(...v){this.children.push(...v)},replaceChildren(...v){this.children=v},setAttribute(){}});
 const overlay=make('section'),actions=new Map();let selected={block:'b1',start:0,end:1},pane='note',active=true,calls=0,closed=0,confirmed=0,failed=0,resolve;
 const panes=createReaderPanes({overlay,getPane:()=>pane,getSelected:()=>selected,close:()=>closed++,isActive:()=>active,onAnnotationConfirmed:()=>confirmed++,onAnnotationFailure:()=>failed++,el:make,ico:(_icon,label,fn)=>{actions.set(label,fn);return make('button')},commands:{saveNote:()=>{calls++;return new Promise(r=>resolve=r);},playSelection(){}}});
 panes.render();const field=overlay.children.find(n=>n.tag==='textarea');field.value='draft';
 const denied=actions.get('Guardar nota')();assert.equal(field.disabled,true);assert.equal(actions.get('Subrayar selecci\u00f3n')(),false);assert.equal(calls,1);assert.equal(closed,0);
 resolve(false);assert.equal(await denied,false);assert.equal(closed,0);assert.equal(confirmed,0);assert.equal(failed,1);assert.equal(field.value,'draft');assert.equal(field.disabled,false);
 const accepted=actions.get('Guardar nota')();resolve(true);assert.equal(await accepted,true);assert.equal(confirmed,1);assert.equal(closed,1);
 const late=actions.get('Guardar nota')();active=false;resolve(true);assert.equal(await late,false);assert.equal(closed,1);assert.equal(confirmed,1);
});

test('marks pane never paints unacknowledged marks; ACK repaints exactly once',async()=>{
 const make=(tag,_cls,text)=>({tag,text,children:[],append(...v){this.children.push(...v)},replaceChildren(...v){this.children=v},setAttribute(){}});
 const overlay=make('section'),actions=new Map(),doc={blocks:[{id:'b0',text:'first'}]};
 let resolve,marks=[],confirmed=0;
 const record={get marks(){return marks;},get notes(){return [];}};
 const panes=createReaderPanes({overlay,doc,record,getPane:()=> 'marks',close(){},go(){},el:make,ico:(_icon,label,fn)=>{actions.set(label,fn);return make('button')},item:label=>make('item',null,label),commands:{addMark:()=>new Promise(r=>resolve=r)},onAnnotationConfirmed:()=>confirmed++});
 panes.render();const count=()=>overlay.children.filter(x=>x.tag==='item').length;
 const denied=actions.get('Guardar marcador aqu\u00ed')();assert.equal(count(),0);resolve(false);assert.equal(await denied,false);assert.equal(count(),0);assert.equal(confirmed,0);
 const ack=actions.get('Guardar marcador aqu\u00ed')();assert.equal(count(),0);marks=[{block:'b0',offset:0}];resolve(true);assert.equal(await ack,true);assert.equal(count(),1);assert.equal(confirmed,1);
});
