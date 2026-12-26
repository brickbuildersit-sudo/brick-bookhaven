import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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
 console.log(JSON.stringify(compareDebt(JSON.parse(readFileSync(previous,'utf8')),JSON.parse(readFileSync(current,'utf8')))));
}
