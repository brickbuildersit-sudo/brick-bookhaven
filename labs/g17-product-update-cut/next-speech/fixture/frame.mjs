const nav=new URL(parent.location.href).searchParams.get('updateNav'),c=window.BookhavenSecureLocalSpeech;
if(c)c.postMessage(JSON.stringify({nav,id:1000,op:'voices',args:[]}));
parent.postMessage({kind:'speech-frame',channel:!!c,legacy:typeof window.BookhavenLocalSpeech==='undefined'},location.origin);
