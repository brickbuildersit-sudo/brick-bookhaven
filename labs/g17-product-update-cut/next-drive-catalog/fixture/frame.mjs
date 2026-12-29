const nav=new URL(parent.location.href).searchParams.get('updateNav'),c=window.BookhavenSecureDriveCatalog;
if(c)c.postMessage(JSON.stringify({nav,id:1000,op:'connect',args:[]}));
parent.postMessage({kind:'drive-frame',channel:!!c,oldAuth:typeof window.BookhavenAndroid?.connectOriginalLibraryV2==='undefined'},location.origin);
