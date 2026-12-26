import {validMutationRow,mutationUuid,mediaReferences} from './library-mutation-ledger.mjs';
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const books=snapshot=>snapshot.raw===null?[]:JSON.parse(snapshot.raw).books||[];
const durableBooks=items=>items.filter(book=>book.format||Object.keys(mediaReferences(book)).length).map(book=>({entryId:book.entryId,incarnation:book.incarnation,refs:mediaReferences(book)}));
const sameBooks=(a,b)=>equal(durableBooks(a),durableBooks(b));
const match=(book,target)=>book.entryId===target.entryId&&book.incarnation===target.incarnation;
function transition(row,before,after,target){
 const prior=books(before),next=books(after);
 const old=prior.filter(book=>match(book,target)),fresh=next.filter(book=>match(book,target));
 if(row.kind==='import')return old.length===0&&fresh.length===1&&!prior.some(book=>book.entryId===target.entryId)&&sameBooks(prior,next.filter(book=>!match(book,target)));
 if(old.length!==1||row.entryId!==target.entryId||row.incarnation!==target.incarnation)return false;
 if(row.kind==='remove')return fresh.length===0&&equal(mediaReferences(old[0]),row.cleanup)&&sameBooks(prior.filter(book=>!match(book,target)),next);
 return fresh.length===1&&coverTransition(row,old[0],fresh[0])&&sameBooks(prior.filter(book=>!match(book,target)),next.filter(book=>!match(book,target)));
}
function coverTransition(row,old,fresh){
 const fields=Object.keys(row.keys);
 if(fields.length!==1||!['coverFront','coverBack'].includes(fields[0]))return false;
 const field=fields[0],before=mediaReferences(old),after=mediaReferences(fresh);
 const expected=before[field]?{[field]:before[field]}:{};
 if(!equal(expected,row.cleanup))return false;
 return Object.keys({...before,...after}).every(key=>key===field||before[key]===after[key]);
}
function writtenMatches(row,next,target){
 if(row.kind==='remove')return true;
 const book=books(next).find(book=>match(book,target));
 const refs=mediaReferences(book);
 if(row.kind==='import')return equal(refs,row.written);
 const fields=Object.keys(row.keys);
 return fields.length===1&&fields.every(field=>refs[field]===row.keys[field]&&row.written[field]===row.keys[field]);
}
export function bindMutationReceipt(row,before,after,target){
 if(!validMutationRow(row)||row.phase!=='prepared'||!mutationUuid(target?.entryId)||!mutationUuid(target?.incarnation))throw Error('Operación sin identidad durable.');
 if(!transition(row,before,after,target)||!writtenMatches(row,after,target))throw Error('La transición de mutación no coincide con su medio.');
 const receipt={mutationId:row.id,kind:row.kind,entryId:target.entryId,incarnation:target.incarnation,beforeHash:before.hash,afterHash:after.hash};
 const pending=row.kind==='remove'||Object.keys(row.cleanup).length>0||target.retain===true;
 return {expected:row,next:{...row,entryId:target.entryId,incarnation:target.incarnation,phase:pending?'cleanupPending':'done',receipt},target};
}
export function verifyMutationReceipt(operation,before,after){
 if(!operation)return;
 const expected=bindMutationReceipt(operation.expected,before,after,operation.target);
 if(!equal(operation,expected))throw Error('Recibo de mutación contradictorio.');
}
