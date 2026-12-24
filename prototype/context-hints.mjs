// Local-only contextual guidance, independent of books and preferences.
const key='bookhaven.context-hints.v1',session=new Set();
function stored(){try{const values=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(values)?values:[];}catch{return [];}}
export function hintSeen(id){return session.has(id)||stored().includes(id);}
export function markHintSeen(id){session.add(id);try{localStorage.setItem(key,JSON.stringify([...new Set([...stored(),id])]));}catch{}}
export function makeHint(id,message){
 const node=document.createElement('aside');node.className='bh-hint';node.dataset.hint=id;node.hidden=hintSeen(id);node.setAttribute('role','status');
 const text=document.createElement('span');text.textContent=message;
 const button=document.createElement('button');button.type='button';button.title='Ocultar consejo';button.setAttribute('aria-label','Ocultar consejo: '+message);button.textContent='×';node.append(text,button);
 const dismiss=()=>{markHintSeen(id);node.hidden=true;};
 button.onclick=dismiss;return {node,dismiss};
}