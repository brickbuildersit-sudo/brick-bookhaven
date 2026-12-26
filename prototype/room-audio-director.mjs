// @ts-check
/** @typedef {{amount:number,flightPoint?:{x:number,y:number}|null,transit:number,flight:string,clock:number}} WindowState */
/** @param {{setScene:(state:any)=>void,cue:(name:string,detail?:any)=>void}} audio */
export function createRoomAudioDirector(audio){
 let nextSync=0,lastTick=-1,lastAt=-Infinity;
 /** @param {number} t @param {WindowState} ws @param {{fire:boolean,window:boolean}} config @param {boolean} roomVisible */
 function update(t,ws,config,roomVisible){
  if(t>=nextSync){
   nextSync=t+.10;
   audio.setScene({fire:config.fire,window:config.window,windowAmount:Math.round(ws.amount*20)/20,
    snitchVisible:!!ws.flightPoint,snitchTransit:ws.transit,snitchX:ws.flightPoint?.x||240});
  }
  if(config.window&&ws.flightPoint&&ws.transit>.06&&roomVisible){
   const speed=ws.flight==='inside'?4.2:5.5,tick=Math.floor((ws.clock*speed+.25)/4);
   if(tick!==lastTick&&t-lastAt>.69){
    lastTick=tick;lastAt=t;
    audio.cue('snitch:flap',{transit:ws.transit,x:ws.flightPoint.x,y:ws.flightPoint.y,variant:tick%2,durationMs:740});
   }
  }else if(lastTick!==-1){
   lastTick=-1;lastAt=-Infinity;audio.cue('snitch:stop');
  }
 }
 return {update};
}
