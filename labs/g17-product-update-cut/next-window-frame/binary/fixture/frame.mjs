const params=new URL(parent.location.href).searchParams,nav=params.get('updateNav'),handle=params.get('handle'),ch=window.BookhavenSecureDriveWindow;
if(ch)ch.postMessage(JSON.stringify({nav,id:1000,op:'open',handle,generation:5,offset:0,length:0}));
let status=0;try{status=(await fetch('/__native_drive/'+handle,{cache:'no-store'})).status;}catch{}
parent.postMessage({kind:'window-frame',channel:!!ch,status},location.origin);
