import {ESLint} from 'eslint';
import * as espree from 'espree';
import {KEYS} from 'eslint-visitor-keys';
import {readFileSync} from 'node:fs';
import {resolve,relative} from 'node:path';
import assert from 'node:assert/strict';

const root=resolve(process.argv[2]||'.');
const compareFile=process.argv[3];
const eslint=new ESLint({cwd:root,allowInlineConfig:false,overrideConfigFile:true,overrideConfig:[
 {ignores:['**/vendor/**','**/qa/**','**/tests/**','**/node_modules/**']},
 {files:['prototype/**/*.mjs','christmas/*.mjs','backend/*.mjs'],languageOptions:{ecmaVersion:'latest',sourceType:'module'},rules:{complexity:['warn',15]}}
]});
const sourceRoots=['prototype','christmas','backend'];
const rows=[];
function keyFor(n,parent){
 if(n.id?.name)return n.id.name;
 if(parent?.type==='VariableDeclarator')return parent.id.name||'destructured';
 if(parent?.type==='Property'||parent?.type==='MethodDefinition'||parent?.type==='PropertyDefinition')return parent.key.name??parent.key.value??'computed';
 if(parent?.type==='AssignmentExpression')return parent.left.name??parent.left.property?.name??'assignment';
 if(parent?.type==='CallExpression')return (parent.callee.name??parent.callee.property?.name??'call')+' callback';
 return 'anonymous';
}
function positionLE(a,b){return a.line<b.line||(a.line===b.line&&a.column<=b.column);}
function functions(ast){
 const list=[];
 function walk(n,parent,owners){
  if(!n?.type)return;
  let next=owners;
  if(/^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type)){
   next=[...owners,keyFor(n,parent)];
   list.push({node:n,owner:next.join(' > '),start:parent?.method||parent?.type==='MethodDefinition'?parent.loc.start:n.loc.start});
  }
  for(const field of KEYS[n.type]||[]){const child=n[field];if(Array.isArray(child))child.forEach(c=>walk(c,n,next));else walk(child,n,next);}
 }
 walk(ast,null,[]);return list;
}
for(const result of await eslint.lintFiles(sourceRoots)){
 const file=relative(root,result.filePath).replaceAll('\\','/');
 const violations=result.messages.filter(m=>m.ruleId==='complexity');
 assert.equal(result.messages.filter(m=>m.fatal).length,0,'Parse failure: '+file);
 if(!violations.length)continue;
 const ast=espree.parse(readFileSync(result.filePath,'utf8'),{ecmaVersion:'latest',sourceType:'module',loc:true});
 const nodes=functions(ast),counts=new Map();
 // Enumerate all functions (not merely violating ones) to preserve stable owner IDs.
 for(const entry of nodes){const i=(counts.get(entry.owner)||0)+1;counts.set(entry.owner,i);entry.id=entry.owner+' #'+i;}
 for(const m of violations){
  const at={line:m.line,column:m.column-1};
  const matches=nodes.filter(({node:n,start})=>positionLE(start,at)&&positionLE(at,n.body.loc.start));
  const chosen=matches.at(-1);
  assert.ok(chosen,'Unmapped complexity finding '+file+':'+m.line+' '+m.message);
  const ccn=Number(m.message.match(/complexity of (\d+)/)[1]);
  rows.push({file,function:chosen.id,line:chosen.start.line,loc:chosen.node.loc.end.line-chosen.start.line+1,ccn});
 }
}
rows.sort((a,b)=>a.file.localeCompare(b.file,'en')||a.line-b.line||a.function.localeCompare(b.function,'en'));
if(!compareFile){console.log(JSON.stringify(rows,null,2));}
else{
 const prior=JSON.parse(readFileSync(compareFile,'utf8'));const limits=new Map(prior.map(r=>[r.file+'::'+r.function,r.ccn]));
 assert.equal(limits.size,prior.length,'Duplicate legacy complexity IDs');
 const current=new Map(rows.map(r=>[r.file+'::'+r.function,r.ccn]));
 assert.equal(current.size,rows.length,'Duplicate current complexity IDs');
 const regressions=rows.filter(r=>!limits.has(r.file+'::'+r.function)||r.ccn>limits.get(r.file+'::'+r.function));
 assert.equal(regressions.length,0,'New/increased >15 CCN: '+JSON.stringify(regressions));
 assert.equal(rows.length,prior.length,'Legacy debt inventory must remove resolved entries');
 for(const r of rows)assert.equal(r.ccn,limits.get(r.file+'::'+r.function),'Update inventory for reduced CCN: '+r.file+' '+r.function);
 console.log('JavaScript: '+rows.length+' outstanding functions >15; no new or worse findings. Promotion criterion remains blocked while these exist.');
}
