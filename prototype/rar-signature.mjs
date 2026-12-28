// A RAR4 marker is seven bytes; RAR5 has an eighth required zero byte.
// Never admit a different archive by a four-byte prefix alone.
const RAR4=Object.freeze([0x52,0x61,0x72,0x21,0x1a,0x07,0x00]);
const RAR5=Object.freeze([0x52,0x61,0x72,0x21,0x1a,0x07,0x01,0x00]);
export function validRarSignature(bytes){
 return bytes instanceof Uint8Array&&(RAR4.every((v,i)=>bytes[i]===v)||RAR5.every((v,i)=>bytes[i]===v));
}
