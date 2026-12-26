// Explicit strict write durability where available, otherwise fail closed.
export function storageTransaction(db,stores,mode){
 if(mode!=='readwrite')return db.transaction(stores,mode);
 const tx=db.transaction(stores,mode,{durability:'strict'});
 if(tx.durability!=='strict'){try{tx.abort();}catch{}throw Error('Durabilidad estricta no disponible.');}
 return tx;
}
