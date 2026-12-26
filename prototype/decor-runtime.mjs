import {emitNarration} from './sound-mixer.mjs';
import {ARTIFACTS,DECOR_BY_ID,placementFor} from './decor-catalog.mjs';
const tau=Math.PI*2,clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),mix=(a,b,k)=>a+(b-a)*k;
const smooth=k=>k*k*(3-2*k);
/** Object-level effects, never warp actor meshes or replace the existing scene.
 * Sprite transforms correspond to physical action (floating/turning). Magic
 * lighting is a separate effect layer, with reduced-motion behavior. */
export function createDecorRuntime({config,art,context,save,notify,event,getTime,getActors,getReading,onLibrary,onWardrobe,onRead,sheet,isReduced}){
 let light=false,rewound=false,mapped=false,broomLift=false,lastPhrase=0,portraitMode='',portraitAway=false,effects={};let lastAction=null;
 const active=id=>Object.hasOwn(config.decorItems,id);
 const start=(id,kind,duration=2)=>{effects[id]={kind,start:getTime(),duration};lastAction={id,kind};event('decor:'+kind,{id});};
 const age=(id,t)=>{const e=effects[id];return e?clamp((t-e.start)/e.duration,0,1):1;};
 function clear(id){
  delete effects[id];if(id==='wand')light=false;if(id==='time-turner')rewound=false;
  if(id==='map')mapped=false;if(id==='broom')broomLift=false;if(id==='portrait'){portraitMode='';portraitAway=false;try{window.speechSynthesis?.cancel();emitNarration('ended');}catch{}}
 }
 function speak(line){try{if(window.speechSynthesis&&typeof SpeechSynthesisUtterance==='function'){window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(line);u.lang='es-ES';u.rate=.91;u.onstart=()=>emitNarration('playing');u.onend=u.onerror=()=>emitNarration('ended');window.speechSynthesis.speak(u);}}catch{}}
 const busy=id=>!!effects[id]&&age(id,getTime())<1;
 function stateAmount(id,on,t,onKind,offKind){if(isReduced()||!config.motion)return on?1:0;const e=effects[id],k=age(id,t);if(!e||k>=1)return on?1:0;return e.kind===onKind?smooth(k):e.kind===offKind?1-smooth(k):on?1:0;}
 const actions={
  'sorting-hat':()=>[
   {id:'sort',icon:'hat',label:'Consultar al Sombrero',run:()=>{start('sorting-hat','sort',3);const b=sheet('Sombrero Seleccionador');dialog(b,'sorting-hat','¿Qué cualidad te define?',[
    ['star','Valor','Gryffindor'],['read','Curiosidad','Ravenclaw'],['pet','Lealtad','Hufflepuff'],['wand','Ambición','Slytherin']
   ].map(([icon,label,house])=>({icon,label,run:()=>{b.replaceChildren();dialog(b,'sorting-hat','El Sombrero sugiere '+house+'. Tú decides tu atuendo.',[{icon:'wardrobe',label:'Ir a vestuario',run:onWardrobe}]);}})));}},
   {id:'hat-story',icon:'talk',label:'Escuchar al Sombrero',run:()=>{start('sorting-hat','hat-story',3);const line='No siempre es sencillo elegir, pero tus decisiones cuentan.';notify('Sombrero: «'+line+'»');speak(line);}}
  ],
  portrait:()=>[
   {id:'portrait-talk',icon:'talk',label:'Conversar con el retrato',enabled:!portraitAway&&!busy('portrait'),run:()=>{const lines=['Buenas noches, querida. ¿Qué estás leyendo?','Hasta los cuadros guardamos nuestras historias.','¡Veo que Mushu también vigila la biblioteca!'];portraitMode='talk';start('portrait','portrait-talk',3.5);const line=lines[lastPhrase++%lines.length];notify('Retrato: «'+line+'»');speak(line);}},
   {id:'portrait-wave',icon:'pet',label:'Saludar al retrato',enabled:!portraitAway&&!busy('portrait'),run:()=>{portraitMode='greet';start('portrait','portrait-wave',2.4);notify('El retrato sonríe y saluda.');}},
   {id:'portrait-leave',icon:'window-open',label:'Dejar salir a la señora',enabled:!portraitAway&&!busy('portrait'),run:()=>{portraitMode='leave';portraitAway=true;start('portrait','portrait-leave',2.6);notify('La señora se aleja hacia otro cuadro.');}},
   {id:'portrait-return',icon:'refresh',label:'Llamar de vuelta al retrato',enabled:portraitAway&&!busy('portrait'),run:()=>{portraitMode='return';portraitAway=false;start('portrait','portrait-return',2.6);notify('La señora regresa a su retrato.');}}
  ],
  'time-turner':()=>[
   {id:'turn-time',icon:'clock',label:'Retroceder la hora de la sala',enabled:!rewound,run:()=>{rewound=true;start('time-turner','turn-time',2.4);notify('El Giratiempo trae las últimas luces del atardecer. Tu lectura permanece intacta.');}},
   {id:'restore-time',icon:'refresh',label:'Restaurar la noche',enabled:rewound,run:()=>{rewound=false;start('time-turner','restore-time',2.4);notify('El cielo vuelve a su hora original.');}}
  ],
  wand:()=>[
   {id:'lumos',icon:'star',label:'Lumos',enabled:!light,run:()=>{light=true;start('wand','lumos',1.4);notify('¡Lumos! La sala se ilumina.');}},
   {id:'nox',icon:'extinguish',label:'Nox',enabled:light,run:()=>{light=false;start('wand','nox',1.1);notify('Nox. La luz mágica se apaga.');}},
   {id:'accio',icon:'read',label:'Accio libro',run:()=>{start('wand','accio',2.0);notify('¡Accio! Un libro sale del librero.');setTimeout(()=>{if(active('wand')&&document.querySelector('#sheet')?.hidden&&!document.querySelector('.app')?.classList.contains('is-decorating'))onLibrary();},isReduced()?0:1960);}}
  ],
  broom:()=>[
   {id:'broom-float',icon:'broom',label:'Elevar la escoba',enabled:!broomLift&&!busy('broom'),run:()=>{broomLift=true;start('broom','broom-float',1.3);notify('La escoba levita junto a su soporte.');}},
   {id:'broom-land',icon:'anchor',label:'Devolver la escoba al soporte',enabled:broomLift&&!busy('broom'),run:()=>{broomLift=false;start('broom','broom-land',1.3);notify('La escoba descansa de nuevo.');}}
  ],
  map:()=>[
   {id:'map-reveal',icon:'map',label:'Juro solemnemente que mis intenciones no son buenas',enabled:!mapped&&!busy('map'),run:()=>{mapped=true;start('map','map-reveal',1.3);notify('El mapa revela la posición de Massiel y Mushu.');}},
   {id:'map-hide',icon:'close',label:'Travesura realizada',enabled:mapped&&!busy('map'),run:()=>{mapped=false;start('map','map-hide',.8);notify('El Mapa del Merodeador oculta sus huellas.');}}
  ],
  pensieve:()=>[
   {id:'memory-swirl',icon:'memory',label:'Agitar los recuerdos',run:()=>{start('pensieve','memory-swirl',3.6);notify('Los recuerdos giran en la luz plateada.');}},
   {id:'memory-view',icon:'read',label:'Recordar mi última lectura',run:()=>{start('pensieve','memory-view',2.5);const r=getReading(),b=sheet('Pensadero');dialog(b,'pensieve',r.title+' · '+r.position,[{icon:'read',label:'Retomar lectura',run:onRead}]);}}
  ]
 };
 function dialog(b,id,txt,opts){
  const box=document.createElement('div');box.className='artifact-dialog';
  const img=document.createElement('img');img.src='../assets/'+DECOR_BY_ID[id].asset+'.png';img.alt='';const p=document.createElement('p');p.textContent=txt;box.append(img,p);
  const options=document.createElement('div');options.className='artifact-dialog-options';for(const o of opts){const btn=document.createElement('button');btn.type='button';btn.setAttribute('aria-label',o.label);btn.title=o.label;const icon=new Image();icon.src='../assets/ui/'+(o.icon==='wardrobe'?'wardrobe':o.icon==='read'?'read':'check')+'.png';icon.alt='';const label=document.createElement('small');label.textContent=o.label;btn.append(icon,label);btn.onclick=o.run;options.append(btn);}box.append(options);b.append(box);
 }
 function spec(id){const i=DECOR_BY_ID[id],a=placementFor(id,config.decorItems);if(!a||!actions[id])return null;const yy=id==='sorting-hat'?a.y-a.height*.83:id==='broom'?a.y-a.height*.4-(broomLift?20:0):a.y-a.height*.69;return {id,title:i.name,x:a.x,y:yy,icon:i.icon,preferred:id==='broom'||id==='wand'?180:90,actions:actions[id]()};}
 const fit=(key,w,h)=>{const obj=art[key];if(!obj)return null;const [sx,sy,sw,sh]=obj.box;const k=Math.min(w/sw,h/sh);return {obj,sx,sy,sw,sh,w:sw*k,h:sh*k};};
 function sprite(c,key,x,y,w,h,{alpha=1,rot=0,shadow=false,stretch=false}={}){
  const f=fit(key,w,h);if(!f)return null;
  const ww=stretch?w:f.w,hh=stretch?h:f.h;c.save();c.translate(x,y-hh/2);c.rotate(rot);c.globalAlpha*=alpha;
  if(shadow){c.shadowColor='#000b';c.shadowBlur=4;c.shadowOffsetX=2;c.shadowOffsetY=3;}
  c.drawImage(f.obj.im,f.sx,f.sy,f.sw,f.sh,-ww/2,-hh/2,ww,hh);c.restore();return {x,y,w:ww,h:hh};
 }
 function ground(c,x,y,w,h=8){c.save();c.translate(x,y-1);c.scale(1,h/w);const g=c.createRadialGradient(0,0,1,0,0,w*.65);g.addColorStop(0,'#000b');g.addColorStop(1,'#0000');c.fillStyle=g;c.fillRect(-w,-w,w*2,w*2);c.restore();}
 function portraitPose(t,e,k,alive,motion,staticPose){
  let offset=staticPose?0:portraitAway?1:0,turn=0,gest=0;
  if(alive&&portraitMode==='leave'){offset=smooth(clamp((k-.15)/.65,0,1));turn=smooth(clamp(k/.22,0,1));}
  if(alive&&portraitMode==='return'){offset=1-smooth(clamp(k/.72,0,1));turn=1-smooth(clamp((k-.60)/.4,0,1));}
  if(alive&&['talk','greet'].includes(portraitMode)){gest=motion?(portraitMode==='greet'?Math.sin(k*Math.PI)**2:(.5+.5*Math.sin((t-e.start)*9))*.9):.75;}
  if(!motion&&!staticPose){offset=portraitAway?1:0;turn=0;}
  return {offset,turn,gest};
 }
 function portrait(c,a,t,{ghost=false,staticPose=false}={}){
  const e=effects.portrait,k=age('portrait',t),alive=!staticPose&&e&&k<1, motion=config.motion&&!isReduced();
  const frame=sprite(c,'decor32/portrait-frame',a.x,a.y,a.maxWidth,a.height,{shadow:true});if(!frame)return;
  const w=frame.w,h=frame.h,l=a.x-w/2,top=a.y-h;
  // Aperture follows the painted frame's projected angle. Never move the frame.
  c.save();c.beginPath();[[.235,.155],[.855,.215],[.855,.823],[.235,.852]].forEach(([u,v],i)=>i?c.lineTo(l+u*w,top+v*h):c.moveTo(l+u*w,top+v*h));c.closePath();c.clip();
  const {offset,turn,gest}=portraitPose(t,e,k,alive,motion,staticPose);
  if(offset<.999){const cx=l+.56*w+offset*w*1.12,yy=top+.86*h;
   // Actual separately authored character cels, softly blended in aperture.
   sprite(c,'decor32/witch-idle',cx,yy,w*.91,h*.68,{alpha:1-Math.max(turn,gest)});
   if(gest>0)sprite(c,'decor32/witch-talk',cx,yy,w*.91,h*.68,{alpha:gest*(1-turn)});
   if(turn>0)sprite(c,'decor32/witch-turn',cx,yy,w*.91,h*.68,{alpha:turn});
   }
  c.restore();
 }
 function drawHat(c,{w,h,x,y,e,alive,motion,t}){
    const pillarH=h*.70,hatH=h*.34;
    const pillar=sprite(c,'decor32/hat-pillar',x,y,w*.89,pillarH);
    const topY=y-(pillar?.h||pillarH)+(pillar?.h||pillarH)*.085;
    const pose=sprite(c,'decor32/hat-idle',x,topY,w,hatH);
    if(pose&&alive&&motion){const amt=.5+.5*Math.sin((t-e.start)*13);c.save();c.beginPath();c.ellipse(x,topY-pose.h*.29,pose.w*.44,pose.h*.23,0,0,tau);c.clip();sprite(c,'decor32/hat-talk',x,topY,w,hatH,{alpha:smooth(amt)});c.restore();}

 }
 function drawTimeTurner(c,{w,x,y,e,k,alive,motion,t}){
    const shelf=sprite(c,'decor32/time-shelf',x,y,w,21,{shadow:true});
    const pendantY=y-(shelf?.h||21)*.80; // pendant rests into velvet, never floats with support
    sprite(c,'decor32/time-pendant',x,pendantY,15,17);
    if(alive&&motion){const rot=Math.sin(k*Math.PI)*Math.PI*(e.kind==='turn-time'?-1:1);sprite(c,'decor32/time-ring',x,pendantY,15.4,16.5,{rot,alpha:.9});
     c.save();c.fillStyle='#edc474';for(let n=0;n<4;n++){const f=((t-e.start)*1.9+n/4)%1;c.globalAlpha=.8*(1-f);c.fillRect(x-.5,pendantY-9+5*f,.6,.8);}c.restore();}

 }
 function drawWand(c,{w,x,y,k,alive,motion,staticPose,t}){
    sprite(c,'decor32/wand-mount',x,y,w,11,{shadow:true});
    sprite(c,'decor32/wand-body',x,y-7,w*.94,9);
    if(!staticPose&&(light||alive)){const q=stateAmount('wand',light,t,'lumos','nox');glow(c,x+w*.43,y-15,17,q*.85,'255,218,135');if(alive)magic(c,x+w*.43,y-15,12,k,t,'#ffe5a0',motion);}

 }
 function drawBroom(c,{w,h,x,y,e,k,alive,motion,staticPose,t}){
    // Two independent wall hooks remain attached to the new cabinet side panel.
    sprite(c,'decor32/broom-hook',x+1,y-h*.61,8,12,{shadow:true});
    sprite(c,'decor32/broom-hook',x+1,y-h*.37,8,12,{shadow:true});
    let lift=staticPose?0:broomLift?1:0;if(alive&&motion)lift=e.kind==='broom-float'?smooth(k):1-smooth(k);
    const yy=y-lift*22-(motion&&lift>.99?Math.sin(t*2.4)*2:0),xx=x-lift*4;
    sprite(c,'decor32/broom-upright',xx,yy,w,h,{rot:.045+lift*.02,shadow:lift<.08});

 }
 function drawMap(c,{w,h,x,y,e,k,alive,motion,staticPose}){
    const stand=sprite(c,'decor32/lectern',x,y,w,h);
    let open=staticPose?1:mapped?1:0;if(alive&&motion)open=e.kind==='map-reveal'?smooth(k):1-smooth(k);
    const surfaceH=stand?.h||h,surfaceW=stand?.w||w,mapY=y-surfaceH*.64,drawMap=(key,alpha)=>sprite(c,'decor32/'+key,x+surfaceW*.04,mapY,surfaceW*.87,surfaceH*.35,{alpha});
    // Three actually drawn fold states, fixed reading surface and continuous crossfades.
    if(open<.5){const p=open*2;drawMap('map-folded',1-p);drawMap('map-half',p);}
    else{const p=(open-.5)*2;drawMap('map-half',1-p);drawMap('map-open',p);}
    if(!staticPose&&open>.90&&mapped){const actors=getActors();const dot=(p,color,label)=>{const sx=x-w*.33+clamp(p.x/480,0,1)*w*.66,sy=mapY-surfaceH*.25+clamp(p.y/570,0,1)*surfaceH*.17;c.fillStyle=color;c.beginPath();c.arc(sx,sy,1.7,0,tau);c.fill();c.font='5px Georgia';c.fillText(label,sx+2,sy-1);};dot(actors.massiel,'#9c2343','M');dot(actors.mushu,'#8e4d21','m');}

 }
 function drawPensieve(c,{w,h,x,y,alive,motion,staticPose,t}){
    const bowl=sprite(c,'decor32/pensieve-base',x,y,w,h);if(bowl){
     const cy=y-bowl.h*.91,ww=bowl.w*.88,hh=bowl.h*.108;
     sprite(c,'decor32/pensieve-water',x,cy+hh/2,ww,hh,{stretch:true});
     if(!staticPose){const q=alive?1:.19;glow(c,x,cy,ww*.58,.32*q,'137,197,255');
      if(motion){c.save();c.beginPath();c.ellipse(x,cy,ww*.48,hh*.48,0,0,tau);c.clip();for(let n=0;n<3;n++){const f=((t*(alive?.9:.23)+n/3)%1);c.strokeStyle='rgba(205,237,255,'+((1-f)*q*.65)+')';c.lineWidth=.65;c.beginPath();c.ellipse(x,cy,Math.max(.1,ww*.5*f),Math.max(.1,hh*.5*f),0,0,tau);c.stroke();}c.restore();
       if(alive){for(let n=0;n<5;n++){const f=((t*.55+n*.19)%1);glow(c,x+Math.sin(f*6+n)*ww*.17,cy-2-f*19,5+f*4,.16*(1-f),'188,223,255');}}}}
    }
 }
 function artifactFrame(id,a,t,staticPose){
  const w=a.maxWidth,h=a.height,x=a.x,y=a.y,e=effects[id],k=age(id,t),alive=!staticPose&&!!e&&k<1,motion=config.motion&&!isReduced();
  return {w,h,x,y,e,k,alive,motion,staticPose,t};
 }
 function baseDraw(c,id,a,t,{ghost=false,staticPose=false}={}){
  const scene=artifactFrame(id,a,t,staticPose);
  const {w,x,y}=scene;
  c.save();if(ghost)c.globalAlpha=.77;
  if(a.surface==='rear-floor')ground(c,x,y,w);
  if(id==='portrait'){portrait(c,a,t,{ghost,staticPose});}
  else{
   switch(id){
    case 'sorting-hat':drawHat(c,scene);break;
    case 'time-turner':drawTimeTurner(c,scene);break;
    case 'wand':drawWand(c,scene);break;
    case 'broom':drawBroom(c,scene);break;
    case 'map':drawMap(c,scene);break;
    case 'pensieve':drawPensieve(c,scene);break;
   }
  }
  c.restore();
 }
 const thumbCache=new Map();
 function thumbnail(id){
  if(!ARTIFACTS.some(i=>i.id===id))return null;if(thumbCache.has(id))return thumbCache.get(id);
  const a=DECOR_BY_ID[id].anchors[0],can=document.createElement('canvas');can.width=156;can.height=166;
  const q=can.getContext('2d'),s=Math.min(132/a.maxWidth,147/a.height);q.translate(78-a.x*s,156-a.y*s);q.scale(s,s);baseDraw(q,id,a,0,{staticPose:true});
  const url=can.toDataURL('image/png');thumbCache.set(id,url);return url;
 }
 function magic(c,x,y,r,k,t,color,motion){
  if(k>=1)return;c.save();c.globalAlpha=motion?Math.sin(k*Math.PI)*.85:.55;c.strokeStyle=color;c.lineWidth=.9;c.beginPath();c.arc(x,y,r*(.8+k*.6),0,tau);c.stroke();if(motion){for(let j=0;j<12;j++){const a=j*tau/12+t*1.6,rr=r*(.8+k*.8);c.fillStyle=color;c.beginPath();c.arc(x+Math.cos(a)*rr,y+Math.sin(a)*rr,1.0+Math.sin(j)*.4,0,tau);c.fill();}}c.restore();
 }
 function glow(c,x,y,r,a,rgb){if(a<=0)return;c.save();const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'rgba('+rgb+','+Math.min(a,1)+')');g.addColorStop(1,'rgba('+rgb+',0)');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);c.restore();}
 function backdrop(c,w,h,t){
  // Change the exterior lighting only when Time Turner active; no reading state touched.
  const tint=stateAmount('time-turner',rewound,t,'turn-time','restore-time');if(tint>0){c.save();c.globalAlpha=tint;c.beginPath();const xs=[[760,820],[836,865],[897,945],[958,994],[1026,1073],[1085,1114],[1144,1173],[1185,1229]],ys=[[123,186],[195,255],[263,324],[332,395],[403,491]];for(const [x1,x2] of xs)for(const [y1,y2] of ys)c.rect(x1/1448*480,y1/1448*232,(x2-x1)/1448*480,(y2-y1)/1448*232);c.clip();const g=c.createLinearGradient(0,39,0,167);g.addColorStop(0,'rgba(107,85,159,.06)');g.addColorStop(1,'rgba(255,137,60,.42)');c.globalCompositeOperation='screen';c.fillStyle=g;c.fillRect(250,38,163,130);c.restore();}
  const illumination=stateAmount('wand',light,t,'lumos','nox');if(illumination>0){const a=placementFor('wand',config.decorItems);if(a)glow(c,a.x,a.y-25,160,.2*illumination,'255,208,126');}
 }
 function draw(c,t,preview){
   for(const i of ARTIFACTS){const a=placementFor(i.id,config.decorItems);if(a&&!(preview?.id===i.id&&preview.anchor.id!==a.id))baseDraw(c,i.id,a,t);}
   if(preview&&ARTIFACTS.some(i=>i.id===preview.id)&&(!preview.installed||placementFor(preview.id,config.decorItems)?.id!==preview.anchor.id))baseDraw(c,preview.id,preview.anchor,t,{ghost:true});
 }
 function hit(x,y){for(const i of [...ARTIFACTS].reverse()){const a=placementFor(i.id,config.decorItems);if(!a)continue;const yy=a.y-(i.id==='broom'&&broomLift?22:0);if(Math.abs(x-a.x)<=a.maxWidth/2+3&&y>yy-a.height-3&&y<yy+4)return i.id;}return null;}
 function drawForeground(c,t){
   const e=effects.wand;if(!e||e.kind!=='accio'||age('wand',t)>=1||isReduced())return;
   const a=age('wand',t),k=smooth(a),x=mix(431,234,k),y=mix(156,328,k)-Math.sin(k*Math.PI)*31;
   glow(c,x,y-9,18,.38,'255,211,133');sprite(c,'props/book_closed',x,y,24,30,{rot:Math.sin(k*Math.PI)*-.22,shadow:true});
 }
 return {spec,draw,drawForeground,hit,clear,backdrop,thumbnail,snapshot:()=>({light,rewound,mapped,broomLift,portraitAway,portraitMode,placed:{...config.decorItems},lastAction})};
}
