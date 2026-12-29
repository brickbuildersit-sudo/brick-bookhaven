const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function exactPendingOperation(status){
 if(status?.mode!=='ACTIVE'||!Number.isSafeInteger(status.revision)||status.revision<0||status.pending!==1||!Array.isArray(status.pendingOperations)||status.pendingOperations.length!==1||!UUID.test(status.pendingOperations[0]))throw Error('Recuperación de biblioteca no confirmada.');
 return status.pendingOperations[0];
}
export async function completeProductRecovery(port,status,action){
 const op=exactPendingOperation(status),before=await port.call('catalogStatus');
 if(exactPendingOperation(before)!==op||before.revision!==status.revision)throw Error('La biblioteca cambió.');
 const command=action==='complete'?'catalogRecoverComplete':action==='abandon'?'catalogAbandonIncomplete':null;
 if(!command)throw Error('Recuperación no autorizada.');
 await port.call(command,status.revision,op);
 const after=await port.call('catalogStatus');
 if(after?.mode!=='ACTIVE'||after.pending!==0||after.revision<=status.revision)throw Error('Recuperación no confirmada.');
 return after;
}
export function productChoice(container,{title,detail,choices}){
 if(!container)throw Error('Interfaz de biblioteca no disponible.');
 const doc=container.ownerDocument,prior=[...container.children].map(node=>[node,node.inert]);
 const panel=doc.createElement('section');panel.className='r495-prompt-veil';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');
 const card=doc.createElement('div');card.className='r495-prompt';const heading=doc.createElement('h2');heading.textContent=title;
 const notice=doc.createElement('p');notice.setAttribute('role','status');notice.textContent=detail;card.append(heading,notice);panel.append(card);container.append(panel);
 for(const [node] of prior)node.inert=true;
 return new Promise((resolve,reject)=>{
  const buttons=[];let busy=false;
  function close(){panel.remove();for(const [node,inert] of prior)node.inert=inert;}
  async function run(choice){if(busy)return;busy=true;buttons.forEach(b=>b.disabled=true);try{const result=await choice.run();close();resolve(result);}catch(error){if(choice.cancel){close();reject(error);return;}notice.textContent=error?.message||'No se confirmó la operación; tus datos se conservan.';busy=false;buttons.forEach(b=>b.disabled=false);}}
  for(const choice of choices){const b=doc.createElement('button');b.textContent=choice.label;b.onclick=()=>run(choice);buttons.push(b);card.append(b);}
  buttons[0]?.focus();
 });
}
export function showProductRecovery(container,port,status){
 exactPendingOperation(status);
 return productChoice(container,{title:'Recuperar biblioteca',detail:'Hay una importación interrumpida. Puedes recuperar los datos completos o conservar la biblioteca retirando solo la importación incompleta.',choices:[
  {label:'Recuperar importación',run:()=>completeProductRecovery(port,status,'complete')},
  {label:'Retirar importación incompleta',run:()=>{if(!container.ownerDocument.defaultView.confirm('¿Retirar únicamente la importación incompleta?'))throw Error('Recuperación cancelada.');return completeProductRecovery(port,status,'abandon');}},
  {label:'Cancelar',cancel:true,run:()=>{throw Error('Recuperación pendiente; tus datos se conservan.');}}
 ]});
}
