import test from 'node:test';
import assert from 'node:assert/strict';
import {fullyCoveredLibrary} from './library-raster-coverage.mjs';
const base={panel:{left:0,right:480,top:0,bottom:800},canvas:{left:2,right:478,top:76,bottom:646},style:{borderRadius:'0px',opacity:'1',backgroundColor:'rgb(23, 16, 14)',filter:'none',backdropFilter:'none',clipPath:'none',maskImage:'none',mixBlendMode:'normal'},animating:false,ancestorsOpaque:true};
test('only settled fully opaque coverage qualifies',()=>assert.equal(fullyCoveredLibrary(base),true));
test('partial edges, animation, transparent/filter/mask/blend, unknown deny',()=>{
 for(const x of [{panel:{...base.panel,right:477}},{panel:{...base.panel,bottom:645}},{animating:true},{ancestorsOpaque:false},{canvas:{...base.canvas,left:NaN}}])assert.equal(fullyCoveredLibrary({...base,...x}),false);
 for(const [k,v] of Object.entries({borderRadius:'8px',opacity:'.99',backgroundColor:'rgba(23, 16, 14, 0.9)',filter:'brightness(.9)',backdropFilter:'blur(5px)',clipPath:'circle(50%)',maskImage:'url(x)',mixBlendMode:'multiply'}))assert.equal(fullyCoveredLibrary({...base,style:{...base.style,[k]:v}}),false);
});

test('exact neutral brightness from completed CSS allowed, active or other value not allowed',()=>{
 const neutral={...base,style:{...base.style,filter:'brightness(1)'}};assert.equal(fullyCoveredLibrary(neutral),true);assert.equal(fullyCoveredLibrary({...neutral,animating:true}),false);assert.equal(fullyCoveredLibrary({...neutral,style:{...neutral.style,filter:'brightness(1.001)'}}),false);
});
