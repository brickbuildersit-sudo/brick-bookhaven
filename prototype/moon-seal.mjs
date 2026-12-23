/* The original crescent is already baked into the cabinet illustration.
 * Only its engraved halo and the light effects are independent layers. */
const NS='http://www.w3.org/2000/svg';
const svg=(tag,attrs={})=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
const star=(x,y,r)=>`M${x} ${y-r} Q${x+r*.22} ${y-r*.22} ${x+r} ${y} Q${x+r*.22} ${y+r*.22} ${x} ${y+r} Q${x-r*.22} ${y+r*.22} ${x-r} ${y} Q${x-r*.22} ${y-r*.22} ${x} ${y-r}Z`;
export function moonSeal(){
 const seal=svg('svg',{viewBox:'0 0 160 135','aria-hidden':'true',class:'moon-seal',preserveAspectRatio:'none'});
 const group=svg('g',{class:'moon-engraving'});
 group.append(svg('ellipse',{cx:80,cy:67.5,rx:72,ry:57,fill:'none',stroke:'#deaa54','stroke-width':1.7,opacity:.8}));
 for(let i=0;i<12;i++){const a=(i/12)*Math.PI*2,x=80+72*Math.cos(a),y=67.5+57*Math.sin(a);
   if(i%3===0)group.append(svg('path',{d:star(x,y,5),fill:'#ffda87',stroke:'#855320','stroke-width':.7}));
   else group.append(svg('circle',{cx:x,cy:y,r:1.7,fill:'#f1c36f'}));
 }
 seal.append(group,svg('ellipse',{class:'moon-trace',cx:80,cy:67.5,rx:72,ry:57,pathLength:100,fill:'none',stroke:'#fff4bd','stroke-width':4.3,'stroke-linecap':'round','stroke-dasharray':'20 80','stroke-dashoffset':100}));
 // One luminous arc travels around the engraving and an outward ring dissipates.
 seal.append(svg('ellipse',{class:'moon-burst',cx:80,cy:67.5,rx:70,ry:55,fill:'none',stroke:'#ffdc88','stroke-width':2.5}));
 const sparkles=svg('g',{class:'moon-sparks'});
 for(let i=0;i<9;i++){const a=(i/9)*Math.PI*2+.17,dx=Math.cos(a),dy=Math.sin(a),x=80+65*dx,y=67.5+53*dy;
   const s=svg('path',{d:star(x,y,i%3===0?7:4.5),fill:'#fff0b4',class:'moon-spark'});
   s.style.setProperty('--spark-x',(dx*32)+'px');s.style.setProperty('--spark-y',(dy*28)+'px');s.style.setProperty('--spark-delay',(i*24)+'ms');sparkles.append(s);
 }seal.append(sparkles);return seal;
}
