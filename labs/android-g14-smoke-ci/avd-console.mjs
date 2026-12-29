// Exact ADB emulator-console identity response. No broad whitespace/fallback.
const known=new Set(['BookHavenG14PDFCI','BookHavenG14TXTCI']);
export function exactAvdConsole(raw,expected){
 if(typeof raw!=='string'||!known.has(expected)||raw.length>128)return false;
 return ['\n','\r\n'].some(eol=>raw===expected+eol+'OK'||raw===expected+eol+'OK'+eol);
}
