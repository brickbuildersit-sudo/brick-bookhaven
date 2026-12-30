// Build exactly the two synthetic migration stages; no network, official signer, or device actions.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const req=(v,m)=>{if(!v)throw Error(m)};
const readJson=p=>JSON.parse(fs.readFileSync(p));
const fileHash=p=>sha(fs.readFileSync(p));
const PKG='org.brick.bookhaven.refactorcandidate';
const perms=['ACCESS_NETWORK_STATE','FOREGROUND_SERVICE','FOREGROUND_SERVICE_MEDIA_PLAYBACK'].sort();
function run(exe,args,cwd){
 try{return execFileSync(exe,args,{cwd,windowsHide:true,maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']}).toString();}
 catch(e){throw Error(path.basename(exe)+' command failed:\n'+String(e.stdout||'')+String(e.stderr||''));}
}
function walk(dir){const out=[];for(const n of fs.readdirSync(dir)){const p=path.join(dir,n);const st=fs.lstatSync(p);req(!st.isSymbolicLink(),'unexpected symlink');out.push(...(st.isDirectory()?walk(p):[p]));}return out;}
function verifyStage(dir,arm){const p=readJson(path.join(dir,'STAGE-PINS.json'));req(p.arm===arm&&p.package===PKG&&p.versionCode===(arm==='base'?7001:7002),'stage identity mismatch');
 const entries={...p.source,...p.common};
 const actual=walk(dir).map(x=>path.relative(dir,x).split(path.sep).join('/')).filter(x=>x!=='STAGE-PINS.json').sort();
 req(JSON.stringify(actual)===JSON.stringify(Object.keys(entries).sort()),'stage inventory mismatch '+arm);
 for(const [n,rec] of Object.entries(entries)){const x=path.join(dir,...n.split('/'));req(fs.statSync(x).size===rec.bytes&&fileHash(x)===rec.sha256,'stage pin mismatch '+n);}
 return p;
}
function javaArg(s){return '"'+s.replaceAll('\\','/')+'"';}
function putArgs(p,args){fs.writeFileSync(p,args.map(javaArg).join('\n')+'\n',{flag:'wx'});}
function readMaven(deps,lock){const l=readJson(lock);req(l.schema===1&&Array.isArray(l.artifacts),'Maven lock mismatch');for(const d of l.artifacts){req(/^[\w.-]+$/.test(d.file),'bad dep path');const p=path.join(deps,d.file);req(fs.statSync(p).size===d.bytes&&fileHash(p)===d.sha256,'Maven pin mismatch '+d.file);}return l.artifacts;}
const ext=process.platform==='win32'?'.exe':'';
const JNIPINS={'arm64-v8a':{bytes:258336,sha256:'127a0361c81577de8362cb2439fb9d7a52f8ca6e0b1a61385b091226d1c19ae7',machine:183},'x86_64':{bytes:255720,sha256:'787030990303a483c95da7ad18bd55cc128fdaa0529a4fb13c42c433766d2ac7',machine:62}};
export function verifyJni(dir){
 req(!fs.lstatSync(dir).isSymbolicLink()&&fs.statSync(dir).isDirectory(),'JNI root must be an existing real directory');
 const result={};
 for(const [abi,pin] of Object.entries(JNIPINS)){
  const folder=path.join(dir,abi),file=path.join(folder,'libcbrfd.so');
  req(!fs.lstatSync(folder).isSymbolicLink()&&fs.statSync(folder).isDirectory(),'JNI ABI path invalid');
  const st=fs.lstatSync(file);req(st.isFile()&&!st.isSymbolicLink()&&st.size===pin.bytes,'JNI byte/regular-file pin mismatch '+abi);
  const bytes=fs.readFileSync(file);req(sha(bytes)===pin.sha256&&bytes.subarray(0,4).equals(Buffer.from([127,69,76,70]))&&bytes[4]===2&&bytes[5]===1&&bytes.readUInt16LE(18)===pin.machine,'JNI ELF/ABI/hash mismatch '+abi);
  result['lib/'+abi+'/libcbrfd.so']={file,bytes:pin.bytes,sha256:pin.sha256,machine:pin.machine};
 }
 return result;
}
export function build({stages,out,jdk,sdk,bt,maven,lock,jniDir}){
 const jni=jniDir?verifyJni(jniDir):null;
 stages=fs.realpathSync(stages);out=path.resolve(out);jdk=fs.realpathSync(jdk);sdk=fs.realpathSync(sdk);bt=fs.realpathSync(bt);maven=fs.realpathSync(maven);lock=fs.realpathSync(lock);
 req(path.dirname(out)===path.dirname(stages)&&!fs.existsSync(out),'fresh sibling output required');
 const stagePins=Object.fromEntries(['base','candidate'].map(a=>[a,verifyStage(path.join(stages,a),a)]));
 req(JSON.stringify(stagePins.base.common)===JSON.stringify(stagePins.candidate.common),'fixture/vendor inputs differ');
 req(stagePins.base.revision==='4d84849711d51963e719a6e50d749e483e4dec2f','base drift');
 const depRows=readMaven(maven,lock);
 const tool = n=>path.join(jdk,'bin',n+ext);
 const btTool=n=>path.join(bt,n+ext),java=tool('java'),javac=tool('javac'),jar=tool('jar'),keytool=tool('keytool'),aapt=btTool('aapt2'),align=btTool('zipalign');
 const d8jar=path.join(bt,'lib','d8.jar'),signjar=path.join(bt,'lib','apksigner.jar');
 for(const p of [java,javac,jar,keytool,aapt,align,d8jar,signjar,sdk])req(fs.statSync(p).isFile(),'tool missing '+p);
 fs.mkdirSync(out);
 const p12=path.join(out,'g12-migration-disposable.p12'),password='synthetic-g12-migration-only';
 req(!fs.existsSync(p12),'signer must be fresh synthetic');
 run(keytool,['-genkeypair','-storetype','PKCS12','-keystore',p12,'-alias','lab-only','-storepass',password,'-keypass',password,'-dname','CN=Disposable G12 migration synthetic','-keyalg','RSA','-keysize','2048','-validity','5'],out);
 const results={};
 for(const arm of ['base','candidate']){
  console.log('BUILD '+arm+' '+stagePins[arm].revision);
  const s=path.join(stages,arm),b=path.join(out,arm);fs.mkdirSync(b);
  for(const n of ['classes','gen','dex','deps'])fs.mkdirSync(path.join(b,n));
  const flats=[path.join(b,'res.zip')];
  run(aapt,['compile','--dir',path.join(s,'res'),'-o',flats[0]],b);
  const jars=[],runtime=[];
  // Baseline contains no AndroidX WebKit; candidate includes pinned compile/resource/runtime closure.
  if(arm==='candidate')for(const d of depRows){
    const p=path.join(maven,d.file);
    if(d.file.endsWith('.aar')){
      const dest=path.join(b,'deps',d.file.slice(0,-4));fs.mkdirSync(dest);
      run(jar,['xf',p],dest);const j=path.join(dest,'classes.jar');req(fs.existsSync(j),'AAR classes.jar missing');jars.push(j);if(d.runtime)runtime.push(j);
      const res=path.join(dest,'res');if(fs.existsSync(res)){const f=path.join(b,d.file+'.flat.zip');run(aapt,['compile','--dir',res,'-o',f],b);flats.push(f);}
    }else if(d.file.endsWith('.jar')){jars.push(p);if(d.runtime)runtime.push(p);}
  }
  const resApk=path.join(b,'resources.apk');
  run(aapt,['link','--manifest',path.join(s,'AndroidManifest.xml'),'-I',sdk,'--java',path.join(b,'gen'),...(arm==='candidate'?['--extra-packages','androidx.core','--auto-add-overlay']:[]),'-o',resApk,...flats],b);
  const src=[...walk(path.join(s,'src')),...walk(path.join(b,'gen'))].filter(x=>x.endsWith('.java')).sort();
  const args=path.join(b,'javac.args');putArgs(args,['-source','8','-target','8','-proc:none','-encoding','UTF-8','-classpath',[sdk,...jars].join(path.delimiter),'-d',path.join(b,'classes'),...src]);
  run(javac,['@'+args],b);
  const code=path.join(b,'code.jar');
  run(jar,['--create','--file',code,'--no-manifest','-C',path.join(b,'classes'),'.'],b);
  run(java,['-cp',d8jar,'com.android.tools.r8.D8','--min-api','26','--lib',sdk,'--output',path.join(b,'dex'),code,...runtime],b);
  const dex=fs.readdirSync(path.join(b,'dex')).filter(x=>/^classes\d*\.dex$/.test(x)).sort();
  req(dex.length>0,'no DEX');
  const unsigned=path.join(b,'unsigned.apk');fs.copyFileSync(resApk,unsigned,fs.constants.COPYFILE_EXCL);
  run(jar,['--update','--file',unsigned,'--no-manifest','--no-compress','-C',s,'assets',...dex.flatMap(x=>['-C',path.join(b,'dex'),x])],b);
  const selectedJni=arm==='candidate'?jni:null;
  if(selectedJni){
  const native=path.join(b,'native');fs.mkdirSync(native);
  for(const [name,pin] of Object.entries(selectedJni)){
   const dest=path.join(native,...name.split('/'));fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(pin.file,dest,fs.constants.COPYFILE_EXCL);req(fileHash(dest)===pin.sha256,'JNI copy mismatch');
  }
  run(jar,['--update','--file',unsigned,'--no-manifest','--no-compress','-C',native,'lib'],b);
  }
  const aligned=path.join(b,'aligned.apk'),apk=path.join(b,'G12-migration-'+arm+'.apk');
  const pageAlign=selectedJni?['-P','16']:['-p'];
  run(align,['-f',...pageAlign,'4',unsigned,aligned],b);run(align,['-c',...pageAlign,'4',aligned],b);
  run(java,['-jar',signjar,'sign','--v4-signing-enabled','false','--ks',p12,'--ks-key-alias','lab-only','--ks-pass','pass:'+password,'--out',apk,aligned],b);
  run(align,['-c',...pageAlign,'4',apk],b);
  const sig=run(java,['-jar',signjar,'verify','--verbose','--print-certs',apk],b);
  const signer=sig.match(/Signer #1 certificate SHA-256 digest: ([a-f0-9]{64})/)?.[1];
  req(signer&&sig.includes('Verified using v2 scheme (APK Signature Scheme v2): true')&&sig.includes('Verified using v3 scheme (APK Signature Scheme v3): true'),'synthetic signature missing');
  const badging=run(aapt,['dump','badging',apk],b);
  req(badging.includes("package: name='"+PKG+"' versionCode='"+stagePins[arm].versionCode+"'"),'package/code mismatch');
  const nativeCode=badging.split(/\r?\n/).find(line=>line.startsWith('native-code:'))||'';
  req(JSON.stringify([...nativeCode.matchAll(/'([^']+)'/g)].map(x=>x[1]).sort())===JSON.stringify(selectedJni?Object.keys(JNIPINS).sort():[]),'APK native ABI inventory differs');
  const listed=run(aapt,['dump','permissions',apk],b).trim().split(/\r?\n/).filter(x=>x.startsWith('uses-permission:')).map(x=>x.match(/android\.permission\.([^']+)'/)?.[1]).sort();
  req(JSON.stringify(listed)===JSON.stringify(perms),'unexpected manifest permission');
  const entries=run(jar,['tf',apk],b).split(/\r?\n/).filter(Boolean);req(entries.includes('assets/prototype/game.mjs')&&entries.includes('classes.dex')&&!entries.some(x=>x.startsWith('external-fixtures/')||/\.(p12|jks|keystore|apk|pdf|epub|cbz|cbr)$/i.test(x)),'unexpected embedded file');
  const libs=entries.filter(x=>x.startsWith('lib/')&&!x.endsWith('/')||x.endsWith('.so')).sort();req(JSON.stringify(libs)===JSON.stringify(Object.keys(selectedJni||{}).sort()),'APK native entry inventory differs');
  const assetEntries=entries.filter(x=>x.startsWith('assets/')&&!x.endsWith('/')).sort();
  const assetExpected=[...Object.keys(stagePins[arm].source),...Object.keys(stagePins[arm].common)].filter(x=>x.startsWith('assets/')).sort();
  req(JSON.stringify(assetEntries)===JSON.stringify(assetExpected),'APK assets inventory differs');
  const audit=path.join(b,'audit');fs.mkdirSync(audit);run(jar,['xf',apk],audit);
  for(const n of assetExpected){const rec=stagePins[arm].source[n]||stagePins[arm].common[n];req(fileHash(path.join(audit,...n.split('/')))===rec.sha256,'APK asset bytes differ '+n);}
  for(const [name,pin] of Object.entries(selectedJni||{})){const file=path.join(audit,...name.split('/'));req(fs.statSync(file).size===pin.bytes&&fileHash(file)===pin.sha256,'APK native library differs '+name);}
  results[arm]={jni:Object.fromEntries(Object.entries(selectedJni||{}).map(([name,{bytes,sha256,machine}])=>[name,{bytes,sha256,machine}])),revision:stagePins[arm].revision,package:PKG,versionCode:stagePins[arm].versionCode,signer,apk_sha256:fileHash(apk),bytes:fs.statSync(apk).size,permissions:listed,sources:src.length,dex,apk};
  console.log(JSON.stringify(results[arm]));
 }
 req(results.base.signer===results.candidate.signer,'different synthetic signer');
 const result={status:'PASS_LOCAL_BUILD',scope:'offline synthetic product pair; runtime NOT_RUN; diagnostic local toolchain not pinned Linux CI',tools:{java:run(java,['-version'],out)||'java executable',sdkSHA256:fileHash(sdk),aaptSHA256:fileHash(aapt),d8SHA256:fileHash(d8jar),apksignerSHA256:fileHash(signjar)},results};
 fs.writeFileSync(path.join(out,'G12-migration-build.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify(result,null,2));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [stages,out,jdk,sdk,bt,maven,lock,jniDir,...extra]=process.argv.slice(2);if(!lock||extra.length)throw Error('Usage: node build-migration-pair.mjs STAGES NEW_OUT JDK SDK_JAR BUILD_TOOLS MAVEN_CACHE LOCK');build({stages,out,jdk,sdk,bt,maven,lock,jniDir});
}
