import test from 'node:test';
import assert from 'node:assert/strict';
import {createGraphicReaderSurface} from '../prototype/graphic-reader-surface.mjs';
function element(tag){
 const children=[];
 return {tagName:tag.toUpperCase(),dataset:{},style:{setProperty(){}},append(n){children.push(n);n.parentElement=this;},setAttribute(){},remove(){},replaceChildren(...n){children.splice(0,children.length,...n);},querySelector(){return children.find(n=>['IMG','CANVAS'].includes(n.tagName));},getContext(){return {};}};
}
test('late PDF render cannot update panel or status after surface generation invalidated',async()=>{
 const previous=globalThis.document;globalThis.document={createElement:element};
 try{
  const stage=element('div'),stageBody=element('div'),status={textContent:'initial'};
  let release,cleaned=0,panelUpdates=0;const rendering=new Promise(resolve=>release=resolve);
  const source={getViewport:({scale})=>({width:200*scale,height:300*scale}),render:()=>({promise:rendering}),cleanup(){cleaned++;}};
  const readerSession={view:{index:0,panel:0,mode:'ltr',zoom:1},indicesAt:()=>[0],setPanel(){panelUpdates++;}};
  const surface=createGraphicReaderSurface({stage,stageBody,status,direction:{},spread:{},guide:{},scrub:{},readerSession,max:()=>1,getDocument:()=>({getPage:async()=>source}),getPages:()=>[],getChrome:()=>true,isDead:()=>false,isPreparing:()=>false,canRender:()=>true,beforeRender(){},onScrollAdjustment(){}});
  const drawing=surface.draw(0,stageBody,surface.token());await Promise.resolve();surface.invalidate();release();
  assert.equal(await drawing,false);assert.equal(cleaned,1);assert.equal(panelUpdates,0);assert.equal(status.textContent,'initial');
 }finally{globalThis.document=previous;}
});
