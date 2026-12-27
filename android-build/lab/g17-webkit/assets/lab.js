const params=new URL(location.href).searchParams,nav=params.get('nav'),phase=Number(params.get('phase'));
const bridge=window.BhSecureLab;
let serial=0,started=false;
function send(op,arg,token=nav){const o={id:'lab-'+(++serial),nav:token,op};if(arg!==undefined)o.arg=arg;bridge.postMessage(JSON.stringify(o));}
if(bridge){
 bridge.onmessage=e=>{
  const answer=JSON.parse(e.data);
  if(answer.value==='synthetic-ready'&&!started){started=true;document.getElementById('status').textContent='Synthetic handshake';run();}
 };
 const begin=()=>{if(started)return;send('snapshot');setTimeout(begin,100);};
 setTimeout(begin,150);
}
function run(){
 if(phase===2){
  send('snapshot',undefined,sessionStorage.getItem('previousLabNav'));
  send('report','PASS_PHASE2');document.getElementById('status').textContent='Phase2 complete';return;
 }
 sessionStorage.setItem('previousLabNav',nav);
 send('unknown');send('snapshot',undefined,'stale');bridge.postMessage('x'.repeat(9000));
 const frames=new Set();let advancing=false;
 addEventListener('message',e=>{
  if(!e.data?.fixture)return;
  if(e.origin==='https://appassets.androidplatform.net'&&e.data.present){frames.add('same');send('report','FRAME_ATTEMPTED');}
  if(e.origin==='https://synthetic.invalid'){frames.add('wrong');send('report',e.data.present?'WRONG_ORIGIN_EXPOSED':'WRONG_ORIGIN_ABSENT');}
  if(e.origin==='null'){frames.add('opaque');send('report',e.data.present?'OPAQUE_ORIGIN_EXPOSED':'OPAQUE_ORIGIN_ABSENT');}
  if(frames.size===3&&!advancing){advancing=true;send('hold');setTimeout(()=>send('navigate'),50);}
 });
 for(const origin of ['https://appassets.androidplatform.net','https://synthetic.invalid']){
  const iframe=document.createElement('iframe');iframe.src=origin+'/child.html?nav='+encodeURIComponent(nav);document.body.append(iframe);
 }
 const opaque=document.createElement('iframe');opaque.setAttribute('sandbox','allow-scripts');opaque.src='https://appassets.androidplatform.net/child.html?nav='+encodeURIComponent(nav);document.body.append(opaque);
}
