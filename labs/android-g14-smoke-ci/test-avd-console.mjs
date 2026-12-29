import{test}from'node:test';import assert from'node:assert/strict';import{exactAvdConsole}from'./avd-console.mjs';
for(const name of ['BookHavenG14PDFCI','BookHavenG14TXTCI'])for(const eol of ['\n','\r\n'])for(const end of ['',eol])test('exact '+name+' '+JSON.stringify(eol)+' '+!!end,()=>assert.equal(exactAvdConsole(name+eol+'OK'+end,name),true));
const n='BookHavenG14PDFCI',bad=[n,n+'\n','OK\n',n+'\nNO',n+'\nOK\nextra',n+'\nOK\nOK',n+'\n'+n+'\nOK',n+'\nOK\n\n',' '+n+'\nOK',n+' \nOK',n+'\nOK ',n+'\r\nOK\n',n+'\nOK\r\n','BookHavenG14TXTCI\nOK','foreign\r\nOK','x'.repeat(129),null];
for(const [i,v] of bad.entries())test('deny malformed '+i,()=>assert.equal(exactAvdConsole(v,n),false));
test('unknown expected AVD denied even exact console',()=>assert.equal(exactAvdConsole('foreign\nOK','foreign'),false));
