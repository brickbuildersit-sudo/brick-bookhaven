/** Conservative cover-specific processing. Never change the imported PDF or
 * source document, never stretch artwork, and never synthesize a back cover. */
const HEX=n=>Math.round(Math.max(0,Math.min(255,n))).toString(16).padStart(2,'0');
const fallback='#202b36';
const rgb=(data,i)=>[data[i],data[i+1],data[i+2]];
function nearWhite(data,i){
  const r=data[i],g=data[i+1],b=data[i+2],a=data[i+3];
  return a<20||(Math.min(r,g,b)>=236&&Math.max(r,g,b)-Math.min(r,g,b)<=18);
}
const luminance=(r,g,b)=>(r*0.2126+g*0.7152+b*0.0722);
function cropEdges(data,width,height){
  const rowWhite=(y,left,right)=>{
    let white=0;for(let x=left;x<right;x++)if(nearWhite(data,(y*width+x)*4))white++;
    return white>=Math.ceil((right-left)*.985);
  };
  const colWhite=(x,top,bottom)=>{
    let white=0;for(let y=top;y<bottom;y++)if(nearWhite(data,(y*width+x)*4))white++;
    return white>=Math.ceil((bottom-top)*.985);
  };
  let left=0,right=width,top=0,bottom=height;
  // Stop at first meaningful ink. At most 28% from one edge, and refuse
  // over-cropping sparsely printed pages where the remaining area is tiny.
  while(top<Math.floor(height*.28)&&rowWhite(top,left,right))top++;
  while(bottom>Math.ceil(height*.72)&&rowWhite(bottom-1,left,right))bottom--;
  while(left<Math.floor(width*.28)&&colWhite(left,top,bottom))left++;
  while(right>Math.ceil(width*.72)&&colWhite(right-1,top,bottom))right--;
  const croppedArea=(right-left)*(bottom-top);
  if(croppedArea<width*height*.44||right-left<width*.55||bottom-top<height*.55){
    left=top=0;right=width;bottom=height;
  }
  return {left,right,top,bottom};
}
function sampleDarkSwatch(data,width,{left,right,top,bottom}){
  const values=[];let nonwhite=0,chroma=0,samples=0;
  const step=Math.max(1,Math.floor(Math.sqrt((right-left)*(bottom-top)/18000)));
  for(let y=top;y<bottom;y+=step)for(let x=left;x<right;x+=step){
    const i=(y*width+x)*4;samples++;if(nearWhite(data,i))continue;
    const [r,g,b]=rgb(data,i);nonwhite++;
    if(Math.max(r,g,b)-Math.min(r,g,b)>30)chroma++;
    if(data[i+3]>=128)values.push({r,g,b,l:luminance(r,g,b)});
  }
  let color=fallback;
  if(values.length){
    values.sort((a,b)=>a.l-b.l);
    const d=values[Math.floor((values.length-1)*.12)];color='#'+HEX(d.r)+HEX(d.g)+HEX(d.b);
  }
  return {color,nonwhite,chroma,samples};
}
export function inspectCoverPixels(data,width,height){
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||data?.length!==width*height*4)return {x:0,y:0,width,height,color:fallback,artRatio:0,chromaRatio:0};
  const {left,right,top,bottom}=cropEdges(data,width,height);
  // Robust dark art swatch: sample real pixels and select a dark non-white
  // quantile (12th percentile), not a single possibly noisy black pixel.
  const {color,nonwhite,chroma,samples}=sampleDarkSwatch(data,width,{left,right,top,bottom});
  return {x:left,y:top,width:right-left,height:bottom-top,color,artRatio:nonwhite/Math.max(1,samples),chromaRatio:chroma/Math.max(1,samples)};
}
const explicitBack=/^\s*(?:contraportada|cubierta posterior|back\s*cover|quatrième de couverture|rückseite)\b/i;
const interior=/\b(?:copyright|todos los derechos reservados|all rights reserved|derechos de autor|bibliograf[ií]a|bibliography|[íi]ndice alfab[ée]tico|index of|colof[óo]n|colophon|printed in|impreso en|publicaci[óo]n original)\b/i;
const isbn=/\b(?:ISBN(?:-1[03])?|EAN)\s*:?\s*[\d-]{9,}/i;
export function qualifiesAsFront({text='',label='',artRatio=0,chromaRatio=0}={}){
  const first=String(text).trim().split(/\r?\n/).slice(0,3).join(' ');
  if(/\b(?:portada|front cover|cubierta anterior)\b/i.test(label+' '+first))return true;
  return artRatio>=.30||chromaRatio>=.075;
}
export function qualifiesAsBack({pageCount,text='',label='',artRatio=0,chromaRatio=0}={}){
  if(!Number.isInteger(pageCount)||pageCount<=1)return false;
  // Explicit page label or title identifies a real cover; ordinary prose,
  // illustrations and copyright pages alone are not adequate evidence.
  const first=String(text).trim().split(/\r?\n/)[0]||'';
  if(explicitBack.test(label)||explicitBack.test(first))return true;
  if(interior.test(text))return false;
  // ISBN on a substantial designed page is a conservative second signal.
  // Artwork alone is insufficient: it can be an interior illustration.
  return isbn.test(text)&&artRatio>=.28&&chromaRatio>=.08;
}
export function normalizeCoverCanvas(source,{maxWidth=480,maxHeight=660}={}){
  const {width,height}=source;if(!width||!height)throw Error('Invalid cover image');
  const input=source.getContext('2d',{willReadFrequently:true});
  const art=inspectCoverPixels(input.getImageData(0,0,width,height).data,width,height);
  const ratio=Math.min(1,maxWidth/art.width,maxHeight/art.height);
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(art.width*ratio));canvas.height=Math.max(1,Math.round(art.height*ratio));
  const q=canvas.getContext('2d');q.fillStyle=art.color;q.fillRect(0,0,canvas.width,canvas.height);
  q.drawImage(source,art.x,art.y,art.width,art.height,0,0,canvas.width,canvas.height);
  return {canvas,...art};
}
export async function normalizeCoverBlob(blob,{maxWidth=480,maxHeight=660,quality=.84}={}){
  const bitmap=await createImageBitmap(blob);
  try{
    if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>25e6)throw Error('Imagen demasiado grande.');
    // Bound decoded sampling canvas (up to ~1.3M pixels). No ratio stretch.
    const k=Math.min(1,960/bitmap.width,1320/bitmap.height),source=document.createElement('canvas');
    source.width=Math.max(1,Math.round(bitmap.width*k));source.height=Math.max(1,Math.round(bitmap.height*k));
    source.getContext('2d').drawImage(bitmap,0,0,source.width,source.height);
    const {canvas,color}=normalizeCoverCanvas(source,{maxWidth,maxHeight});
    let out=await new Promise(ok=>canvas.toBlob(ok,'image/jpeg',quality));
    if(!out||out.size>350*1024)out=await new Promise(ok=>canvas.toBlob(ok,'image/jpeg',.68));
    if(!out||out.size>350*1024)throw Error('No se pudo compactar la cubierta.');
    return {blob:out,color};
  }finally{bitmap.close();}
}

export async function inspectCoverBlob(blob){
  const bitmap=await createImageBitmap(blob);
  try{const scale=Math.min(1,480/bitmap.width,660/bitmap.height),c=document.createElement('canvas');c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));const q=c.getContext('2d');q.drawImage(bitmap,0,0,c.width,c.height);return inspectCoverPixels(q.getImageData(0,0,c.width,c.height).data,c.width,c.height).color;}finally{bitmap.close();}
}
