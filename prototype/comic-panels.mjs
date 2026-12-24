// Conservative gutter detector; never rewrites the source art. Coordinates are
// normalized. On uncertain/inset/overlapping layouts, prefer manual quadrants.
export function detectGutterPanels(data,width,height,{rtl=false}={}){
 const pix=(x,y)=>{const i=(y*width+x)*4;return .2126*data[i]+.7152*data[i+1]+.0722*data[i+2];};
 function scan(box,axis){
  const [x,y,w,h]=box,major=axis==='y'?h:w,minor=axis==='y'?w:h;
  const candidates=[];let start=-1;
  for(let i=Math.ceil(major*.12);i<major*.88;i++){
   let bright=0,dark=0,n=0;
   for(let j=Math.ceil(minor*.08);j<minor*.92;j++){const p=axis==='y'?pix(x+j,y+i):pix(x+i,y+j);bright+=p>236;dark+=p<20;n++;}
   const gutter=n>0&&Math.max(bright,dark)/n>.985;
   if(gutter&&start<0)start=i;if(!gutter&&start>=0){if(i-start>=2&&i-start<major*.15)candidates.push([start,i]);start=-1;}
  }
  return candidates.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0]||null;
 }
 function split(box,depth=0){
  const [x,y,w,h]=box;if(depth>3||w<35||h<35)return[box];
  const horizontal=scan(box,'y'),vertical=scan(box,'x');
  if(horizontal){const [a,b]=horizontal;return [...split([x,y,w,a],depth+1),...split([x,y+b,w,h-b],depth+1)];}
  if(vertical){const [a,b]=vertical,l=split([x,y,a,h],depth+1),r=split([x+b,y,w-b,h],depth+1);return rtl?[...r,...l]:[...l,...r];}
  return[box];
 }
 const boxes=split([0,0,width,height]);if(boxes.length<2||boxes.length>12)return [];
 return boxes.map(([x,y,w,h])=>({x:x/width,y:y/height,w:w/width,h:h/height}));
}
export function panelsForImage(image,rtl=false){
 try{const canvas=document.createElement('canvas');canvas.width=120;canvas.height=160;const c=canvas.getContext('2d',{willReadFrequently:true});c.drawImage(image,0,0,120,160);return detectGutterPanels(c.getImageData(0,0,120,160).data,120,160,{rtl});}catch{return[];}
}
