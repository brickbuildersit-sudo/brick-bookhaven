const assert=require("node:assert/strict"),fs=require("node:fs/promises");
async function generate(file){
 const handle=await fs.open(file,'wx'),offsets=[0],P=110,W=512,H=456;let pos=0;
 async function write(data){const b=Buffer.isBuffer(data)?data:Buffer.from(data,'ascii');const result=await handle.write(b,0,b.length,pos);assert.equal(result.bytesWritten,b.length);pos+=b.length;}
 async function object(n,text){offsets[n]=pos;await write(n+' 0 obj\n');await write(text);await write('\nendobj\n');}
 async function stream(n,dict,bytes){offsets[n]=pos;await write(n+' 0 obj\n<< '+dict+' /Length '+bytes.length+' >>\nstream\n');await write(bytes);await write('\nendstream\nendobj\n');}
 try{
  await write('%PDF-1.4\n');await object(1,'<< /Type /Catalog /Pages 2 0 R >>');await object(2,'<< /Type /Pages /Count '+P+' /Kids ['+Array.from({length:P},(_,i)=>(4+i*3)+' 0 R').join(' ')+'] >>');await object(3,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  for(let i=0;i<P;i++){
   const n=4+i*3,raw=Buffer.alloc(W*H*3);for(let j=0;j<raw.length;j+=3){raw[j]=(i*17)&255;raw[j+1]=(i*31)&255;raw[j+2]=(i*43)&255;}
   await object(n,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 512 520] /Resources << /Font << /F1 3 0 R >> /XObject << /Im '+(n+1)+' 0 R >> >> /Contents '+(n+2)+' 0 R >>');
   await stream(n+1,'/Type /XObject /Subtype /Image /Width '+W+' /Height '+H+' /ColorSpace /DeviceRGB /BitsPerComponent 8',raw);
   await stream(n+2,'',Buffer.from('q 512 0 0 456 0 0 cm /Im Do Q BT /F1 24 Tf 10 480 Td (Original synthetic page '+(i+1)+') Tj ET'));
  }
  const xref=pos;await write('xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 }finally{await handle.close();}
 return pos;
}
module.exports={generate};
if(require.main===module)generate(process.argv[2]).then(size=>console.log(JSON.stringify({size,pages:110}))).catch(error=>{console.error(error);process.exitCode=1;});
