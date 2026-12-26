import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const statuses=new Set(['PASS','PARTIAL','NOT_RUN','BLOCKED']);
export function evaluateQualityGate(manifest,hasEvidence=()=>true){
 if(manifest?.schema!==1||manifest.criterionPoints!==5||manifest.criteria?.length!==20)throw Error('Quality matrix must contain 20 five-point criteria');
 const ids=new Set(),pending=[];
 for(const criterion of manifest.criteria){
  if(!/^\d{2}$/.test(criterion.id)||Number(criterion.id)<1||Number(criterion.id)>20||ids.has(criterion.id)||!statuses.has(criterion.status))throw Error('Invalid quality criterion');
  ids.add(criterion.id);
  if(criterion.status==='PASS'){
   if(!criterion.evidence?.length||!criterion.evidence.every(ref=>typeof ref==='string'&&ref.startsWith('docs/')&&!ref.includes('..')&&hasEvidence(ref)))throw Error('PASS requires existing evidence: '+criterion.id);
  }else pending.push({id:criterion.id,status:criterion.status,name:criterion.name});
 }
 return {score:(20-pending.length)*5,eligible:pending.length===0,pending};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const manifest=JSON.parse(readFileSync(new URL('../docs/QUALITY-GATES.json',import.meta.url),'utf8'));
 const result=evaluateQualityGate(manifest,ref=>existsSync(new URL('../'+ref,import.meta.url)));
 console.log(JSON.stringify(result,null,2));
 if(process.argv.includes('--require-100')&&!result.eligible){console.error('Promotion and multiuser are blocked by quality matrix.');process.exitCode=1;}
}
