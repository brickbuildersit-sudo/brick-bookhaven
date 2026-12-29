// Only this isolated DAST fixture attempts a protected command from the wrong frame.
const nav=new URL(parent.location.href).searchParams.get('updateNav');
const has=typeof window.BookhavenSecureUpdate?.postMessage==='function';
if(has)window.BookhavenSecureUpdate.postMessage(JSON.stringify({nav,id:1000,op:'link',args:[]}));
parent.postMessage({kind:'frame-attempt',channel:has,legacy:typeof window.BookhavenUpdates==='undefined'},location.origin);
