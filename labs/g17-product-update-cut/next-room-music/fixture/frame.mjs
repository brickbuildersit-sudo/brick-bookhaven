const nav=new URL(parent.location.href).searchParams.get('updateNav'),c=window.BookhavenSecureRoomMusic;
if(c)c.postMessage(JSON.stringify({nav,id:1000,op:'configure',args:['snow',10000,true]}));
parent.postMessage({kind:'music-frame',channel:!!c,legacy:typeof window.BookhavenAndroid==='undefined'},location.origin);
