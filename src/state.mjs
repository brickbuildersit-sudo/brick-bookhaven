export const THEMES=Object.freeze([
  {id:'arcana',name:'Torre de los magos',kind:'Fantasía',wall:0x263445,floor:0x422d25,wood:0x482c20,metal:0xba8448,accent:0xb54c33,glow:0xffa458,sky:0x173a5d,detail:'stone'},
  {id:'cozy',name:'Refugio ilustrado',kind:'Acogedor',wall:0x576e66,floor:0x83624c,wood:0x5a392b,metal:0xdab679,accent:0x49777a,glow:0xffcb8b,sky:0x799eb0,detail:'wood'},
  {id:'botica',name:'Botica imperial',kind:'Anime',wall:0x8c6554,floor:0x725143,wood:0x4d4432,metal:0xd0b975,accent:0x4e8964,glow:0xffbf60,sky:0x554c75,detail:'lattice'},
  {id:'orbital',name:'Observatorio orbital',kind:'Ciencia ficción',wall:0x182936,floor:0x3a4652,wood:0x2b3946,metal:0x9aafb5,accent:0x65cbe8,glow:0x73baf2,sky:0x050b1e,detail:'metal'},
  {id:'golden',name:'Santuario dorado',kind:'Épico',wall:0x9a8058,floor:0x75614d,wood:0x51423b,metal:0xe0ba52,accent:0xd1a23e,glow:0xffd591,sky:0x405d82,detail:'stone'},
  {id:'archive',name:'Archivo oculto',kind:'Novela gráfica',wall:0x252627,floor:0x332624,wood:0x3e3027,metal:0x7f735c,accent:0x9d3b2b,glow:0xff6d3f,sky:0x372a32,detail:'stone'},
  {id:'pixel',name:'Rincón pixel',kind:'Pixel',wall:0x535c79,floor:0x775544,wood:0x573a43,metal:0xd6aa6c,accent:0x687ea6,glow:0xfac875,sky:0x283868,detail:'wood'},
  {id:'ink',name:'Crónica medieval',kind:'Ilustración',wall:0x887a64,floor:0x605043,wood:0x513f2d,metal:0x9c854a,accent:0x8f3739,glow:0xffbf77,sky:0x4a6680,detail:'stone'},
  {id:'solar',name:'Invernadero solar',kind:'Sol y naturaleza',wall:0x536d61,floor:0x806c45,wood:0x6e5736,metal:0xd1c08a,accent:0x73934d,glow:0xffdc92,sky:0x8dab9e,detail:'lattice'}
]);
export const defaultBook = {id:'lantern',title:'La luz de la torre',author:'Relato original de prueba',pages:['La lluvia golpeaba los cristales de la torre. En el estante había un libro que nadie había abierto en muchos años. Una pequeña luz dorada iluminaba su lomo.','Al abrir el libro, apareció una llave de papel. La viajera la guardó junto a su lámpara, no para escapar, sino para recordar el camino de vuelta.','Cuando regresó a la biblioteca, colocó la lámpara en el rincón de lectura. La luz la llevó de nuevo a la página en la que había dejado su historia.']};
const KEY='bookhaven.app.v1';
export function initialState(){return {version:1,theme:'arcana',lamp:true,decor:'plant',books:[defaultBook],activeBook:'lantern',pages:{lantern:0},rewards:[],reduced:false}}
export function loadState(storage){try{const raw=JSON.parse(storage.getItem(KEY));if(raw?.version===1&&THEMES.some(t=>t.id===raw.theme)&&Array.isArray(raw.books)&&raw.books.length&&raw.pages&&Array.isArray(raw.rewards))return {...initialState(),...raw};}catch{}return initialState()}
export function saveState(storage,state){storage.setItem(KEY,JSON.stringify(state))}
export function reduce(s,a){
 switch(a.type){
 case 'theme': return THEMES.some(t=>t.id===a.id)?{...s,theme:a.id}:s;
 case 'lamp':return {...s,lamp:!s.lamp};
 case 'decor':return ['plant','globe','lantern'].includes(a.id)&&(a.id!=='lantern'||s.rewards.includes('luz'))?{...s,decor:a.id}:s;
 case 'reduced':return {...s,reduced:!!a.value};
 case 'open':return s.books.some(b=>b.id===a.id)?{...s,activeBook:a.id}:s;
 case 'page':{let b=s.books.find(b=>b.id===s.activeBook);if(!b)return s;let n=Math.max(0,Math.min(b.pages.length-1,(s.pages[b.id]??0)+a.delta));return {...s,pages:{...s.pages,[b.id]:n},rewards:n===b.pages.length-1&&b.id==='lantern'?[...new Set([...s.rewards,'luz'])]:s.rewards};}
 case 'import':{let b=a.book;if(!b?.id||!b.title||!Array.isArray(b.pages)||!b.pages.length||s.books.some(x=>x.id===b.id))return s;return {...s,books:[...s.books,b],activeBook:b.id,pages:{...s.pages,[b.id]:0}};}
 default:return s
 }
}
export function parseText(text,title,id){const clean=text.trim().replace(/\r\n/g,'\n');if(!clean||clean.length>500000)throw Error('El texto debe contener entre 1 y 500.000 caracteres.');const words=clean.split(/\s+/), pages=[];for(let i=0;i<words.length;i+=150)pages.push(words.slice(i,i+150).join(' '));return {id,title:title.replace(/\.txt$/i,'').slice(0,100)||'Libro',author:'Archivo local',pages}}
