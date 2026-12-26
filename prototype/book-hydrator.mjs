// Only hydrate the selected book. Metadata remains in the shelf; no DB schema
// changes. Concurrent requests for the same object share one read.
export function createBookHydrator(load){
  const pending=new WeakMap();
  function hydrate(book){
    if(!book)return Promise.resolve(null);
    if(!book.textKey||book.pdfKey){
      if(typeof book.content!=='string')book.content='';
      return Promise.resolve(book);
    }
    if(typeof book.content==='string'&&book.content.length>0&&!book.textUnavailable)return Promise.resolve(book);
    if(!pending.has(book)){
      const job=Promise.resolve().then(()=>load([book])).then(()=>book).finally(()=>pending.delete(book));
      pending.set(book,job);
    }
    return pending.get(book);
  }
  return {hydrate};
}
