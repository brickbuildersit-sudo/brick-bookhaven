// Native authority only after an exact durable ACTIVE receipt. Browser witnesses
// may be lost on process death; explicitly conflicting nonnull values still deny.
const HASH=/^[0-9a-f]{64}$/,KEY='bh-native-game-activation-receipt-v1';
const require=(v,m)=>{if(!v)throw Error(m);};
const int=n=>Number.isSafeInteger(n)&&n>=0;
export function recoverNativeActivation(boot,storage,intentKey){
 const receipt=boot?.activationReceipt;require(boot?.mode==='ACTIVE'&&receipt&&Object.keys(receipt).length===6&&receipt.version===1&&receipt.mode==='ACTIVE'&&HASH.test(boot.digest)&&receipt.digest===boot.digest&&int(boot.revision)&&receipt.revision===boot.revision&&int(receipt.activatedRevision)&&receipt.activatedRevision>0&&receipt.activatedRevision<=receipt.revision&&receipt.initialManifestVerified===(receipt.activatedRevision===receipt.revision),'Invalid native activation receipt');
 const prior=storage.getItem(KEY);if(prior!==null){const old=JSON.parse(prior);require(old?.version===1&&old.digest===receipt.digest&&old.activatedRevision===receipt.activatedRevision,'Conflicting native activation cache');}
 const intent=storage.getItem(intentKey);let state='absent';if(intent!==null){const journal=JSON.parse(intent);require(journal?.version===1,'Malformed legacy migration intent');if(journal.digest!==null&&journal.digest!==undefined){require(journal.digest===receipt.digest,'Conflicting legacy migration digest');state='matching';}else state='uncertain';}
 // Never update/remove original shelf, media, intent, or legacy witness.
 storage.setItem(KEY,JSON.stringify({version:1,digest:receipt.digest,activatedRevision:receipt.activatedRevision}));return state;
}
// A malformed/retired native bootstrap must never cause a synthetic reseed.
export function validateMigrationBoot(boot){
 require(boot&&['EMPTY','SHADOW','ACTIVE'].includes(boot.mode)&&int(boot.revision)&&int(boot.pending)&&Array.isArray(boot.books),'Invalid native migration state');
 if(boot.mode==='EMPTY')require(boot.revision===0&&boot.pending===0&&boot.books.length===0&&boot.digest===null,'Nonempty native migration state');
 else require(HASH.test(boot.digest),'Invalid native migration digest');
 return boot;
}
export function requireLegacyShelf(shelf){
 require(shelf&&!shelf.damaged&&Array.isArray(shelf.initial?.books),'Missing or malformed legacy shelf; recovery required');
 return shelf;
}
