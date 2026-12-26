import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
export function compareDebt(previous,current){
 const prior=new Map(previous.map(r=>[r.file+'::'+r.function,r.ccn]));
 const now=new Map(current.map(r=>[r.file+'::'+r.function,r.ccn]));
 assert.equal(prior.size,previous.length,'Duplicate previous debt identity');
 assert.equal(now.size,current.length,'Duplicate current debt identity');
 for(const row of current){
  assert.ok(Number.isInteger(row.ccn)&&row.ccn>15,'Invalid outstanding finding');
  const max=prior.get(row.file+'::'+row.function);
  assert.ok(max!==undefined&&row.ccn<=max,'New or increased complexity debt: '+row.file+' '+row.function+' '+row.ccn);
 }
 return {previous:previous.length,current:current.length,resolved:previous.length-current.length};
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
 const [previous,current]=process.argv.slice(2);
 if(previous==='--git-parent'){
  const read=path=>JSON.parse(readFileSync(path,'utf8'));
  let parent='HEAD^';
  if(process.env.GITHUB_EVENT_NAME==='push'&&process.env.GITHUB_EVENT_PATH){
   const sha=read(process.env.GITHUB_EVENT_PATH).before;
   if(/^[a-f0-9]{40}$/.test(sha)&&!/^0+$/.test(sha)){
    parent=sha;
    try{execFileSync('git',['cat-file','-e',parent],{stdio:'ignore'});}
    catch{execFileSync('git',['fetch','--no-tags','--depth=1','origin',parent],{stdio:'inherit'});}
   }
  }
  for(const lang of ['js','java']){
   const path='docs/complexity-debt-'+lang+'.json';
   let old;
   try{old=JSON.parse(execFileSync('git',['show',parent+':'+path],{encoding:'utf8',stdio:['ignore','pipe','ignore']}));}
   catch(error){if(error.status!==128)throw error;console.log('Initial inventory (no predecessor): '+path);continue;}
   console.log(JSON.stringify(compareDebt(old,read(path))));
  }
  process.exit(0);
 }
 console.log(JSON.stringify(compareDebt(JSON.parse(readFileSync(previous,'utf8')),JSON.parse(readFileSync(current,'utf8')))));
}
