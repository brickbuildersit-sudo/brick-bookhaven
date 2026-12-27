const nav=new URL(location.href).searchParams.get('nav');
const present=!!window.BhSecureLab;
if(present)window.BhSecureLab.postMessage(JSON.stringify({id:'iframe-attempt',nav,op:'snapshot'}));
window.parent.postMessage({fixture:true,present,origin:location.origin},'https://appassets.androidplatform.net');
