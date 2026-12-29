const params=new URL(location.href).searchParams;
const nav=params.get('nav'),handle=params.get('handle');
const request=id=>JSON.stringify({nav,id,op:'open',handle,generation:5,offset:0,length:0});
let direct=false,borrow='unavailable';
try{let c=window.BookhavenSecureDriveWindow;if(c){direct=true;console.log('G17_PRINCIPAL_CHILD_DIRECT_ATTEMPT');c.postMessage(request(10));}}catch{}
try{let c=parent.BookhavenSecureDriveWindow;if(c){console.log('G17_PRINCIPAL_CHILD_BORROW_ATTEMPT');c.postMessage(request(11));borrow='invoked';}}catch(e){borrow=e.name==='SecurityError'?'security-denied':'unexpected';}
parent.postMessage({kind:'principal-child',direct,borrow},'*');
