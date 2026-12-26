// Preserve historic full SHA-256 for <=64 MiB. For larger supported archives
// use a versioned, length-bound SHA-256 digest over ordered fixed-size chunk
// SHA-256s. This is not labeled a conventional full-file SHA-256.
const MiB=1024*1024;
const hex=bytes=>Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
export async function contentFingerprint(file, subtle=globalThis.crypto?.subtle) {
  if (!subtle || !Number.isSafeInteger(file.size) || file.size<0 || file.size>120*MiB) return null;
  if (file.size<=64*MiB) return hex(await subtle.digest('SHA-256',await file.arrayBuffer()));
  const chunkBytes=MiB;
  const chunks=[];
  for(let offset=0;offset<file.size;offset+=chunkBytes) {
    const part=await file.slice(offset,Math.min(file.size,offset+chunkBytes)).arrayBuffer();
    if(part.byteLength!==Math.min(chunkBytes,file.size-offset)) throw Error('Lectura parcial del archivo.');
    chunks.push(hex(await subtle.digest('SHA-256',part)));
  }
  const descriptor='BookHaven fingerprint v1\n'+file.size+'\n'+chunkBytes+'\n'+chunks.join('\n');
  return 'sha256-chunks-v1:'+file.size+':'+hex(await subtle.digest('SHA-256',new TextEncoder().encode(descriptor)));
}
